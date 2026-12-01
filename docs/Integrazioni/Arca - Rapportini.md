---
title: Arca - Rapportini
aliases:
  - Integrazione Arca
  - CreateDocEng
  - Rapportino V05
tags:
  - integrazione
  - area/rapportini
verificato_al_commit: c2cd2e7
created: 2026-11-25
---

# Arca - Rapportini

Come l'app crea in automatico il **rapportino di chiusura** in Arca usando il
BIZ **CreateDocEng** (documento **V05 – Esecuzione Lavoro**).

> [!info] Fonte
> Nota Obsidian `Arca Web/Rapportino - Creazione via API.md`, verificata in sola
> lettura su `SRV2022\SQLEXPRESS` / `ADB_PMISOFTWARE` e sul codice ArcaWeb
> 1.19.41. Questa nota riporta solo ciò che serve all'app.

## Contratto Arca

```http
POST {ARCA_WEB_BASE_URL}{ARCA_WEB_CREATE_DOC_PATH}
Authorization: Basic base64(ARCA_WEB_USER:ARCA_WEB_PASSWORD)
Content-Type: application/json
```

Payload:

```json
{
  "newdocs": [{
    "cd_do": "V05",
    "cd_cf": "C001579",
    "datadoc": "2026-11-24T00:00:00",
    "notepiede": "RAP-953983 · Ticket TICK-953983 — ...",
    "set_dorig": [
      { "cd_ar": "INT", "qta": 1.5, "noteriga": "Intervento - Mirko Pandolfi" }
    ]
  }]
}
```

Risposta:

```json
[{ "id_dotesnew": 24710, "errorCount": 0, "errorList": [],
   "data": { "numerodoc": "    52    ", "esanno": "2026" } }]
```

- Non si passano numerazione, totali, esercizio o flag: li calcola Arca.
- `id_dotesnew` e `numerodoc` vanno salvati: servono per il mapping e per la
  riconciliazione.
- `errorCount > 0` significa documento **non** creato: leggere `errorList`.
- `401` = credenziali/licenza, non ritentare. `5xx`/timeout = ritentare.
- La rotta corretta è **`/factory/api_internal/dotes/CreateDocuments`**
  (maiuscole iniziali: il sorgente ArcaWeb `factory/api_internal/DOTes.js`
  registra `router.post('/CreateDocuments', …)`; lo swagger nel commento del
  file riporta per errore la forma minuscola).

> [!important] Autenticazione a due passi (cookie di sessione)
> Con Basic, la prima chiamata **non** esegue il BIZ: risponde `200
> Authorized.` (text/plain) e imposta il cookie `ArcadyaSessionId`. Solo la
> chiamata successiva, con **Basic + Cookie**, esegue la creazione e restituisce
> il JSON. Il client dell'app (`lib/arca-rapportini-client.ts`) gestisce
> l'handshake da solo: se riceve `Authorized.` ripete la richiesta col cookie.
> Se resta `Authorized.` anche col cookie, il problema è il percorso API o la
> sessione/utente.

## Mapping nell'app

| Dato Arca | Origine app |
| --- | --- |
| `cd_cf` | `clienti.arca_cd_cf`, popolato dalla sync da `dbo_CF.cd_cf` |
| `datadoc` | data di chiusura del ticket (`rapportino.data_chiusura`) |
| `notepiede` | numero rapportino + ticket + attività/note |
| `set_dorig` | una riga per operatore (`voci`), ore = minuti/60 |
| `cd_ar` | `ARCA_RAPPORTINO_ARTICOLO`, default `INT` |
| `prezzounitariov` | `ARCA_RAPPORTINO_PREZZO`; se assente, listino Arca |

Il legame ticket ↔ documento Arca vive **solo** nell'app:
`rapportini.ticket_id`, `arca_id_dotes`, `arca_numero_doc`, `arca_cd_cf`.
CreateDocEng non espone i campi helpdesk (`xRDTicket.NumRapportino`,
`DORig.xId_RDTicket`).

## Flusso

1. Chiusura ticket → `generaRapportinoDaTicket` crea il rapportino in `bozza`.
2. La sync clienti popola `arca_cd_cf` (se manca, l'invio si ferma con un
   errore chiaro).
3. L'operatore rivede ore/note e clicca **Conferma e invia ad Arca**.
4. Il rapportino passa a `confermato`; parte il POST.
5. Successo: `arca_stato=inviato`, salva `id_dotes`/`numero_doc`/`esercizio`,
   il rapportino passa a **`esportato`** (bloccato).
6. Errore: resta `confermato`, `arca_stato=errore`, messaggio in UI e pulsante
   **Riprova invio**.

Stati `arca_stato`: `da_configurare`, `da_inviare`, `in_corso`, `inviato`,
`errore`.

- Claim atomico su `in_corso`: due click non creano due documenti.
- `in_corso` bloccato; dopo 10 minuti un retry manuale è ammesso.
- Retry automatico solo su rete/`5xx`/`429` (max 2). `401/403` e `errorCount>0`
  non si ritentano.
- Audit in `registro_attivita` (`rapportino.arca_inviato` /
  `rapportino.arca_errore`).

## Configurazione

```env
ARCA_WEB_BASE_URL=http://srv2022/PMISOFTWARE
ARCA_WEB_USER=utente-web
ARCA_WEB_PASSWORD=••••••••
ARCA_WEB_CREATE_DOC_PATH=/factory/api_internal/dotes/CreateDocuments
ARCA_RAPPORTINI_AUTO=confirm          # confirm | off
ARCA_RAPPORTINO_CD_DO=V05
ARCA_RAPPORTINO_ARTICOLO=INT
# ARCA_RAPPORTINO_PREZZO=80
ARCA_WEB_TIMEOUT_MS=30000   # ArcaWeb può impiegare >12s; max 60000
ARCA_WEB_RETRIES=2
```

- Se `ARCA_WEB_BASE_URL` manca, si ricava da `ARCA_API_BASE_URL` togliendo
  `/api` (es. `http://srv2022/PMISOFTWARE/api` → `http://srv2022/PMISOFTWARE`).
- In Docker `localhost` è il container: usare l'host/IP raggiungibile
  (es. `host.docker.internal` o `srv2022`).
- `ARCA_RAPPORTINI_AUTO=off` disabilita l'invio alla conferma; resta il
  pulsante manuale.

## Prerequisiti

- ArcaWeb raggiungibile dall'app.
- Utente web con **`LicF_Web_Documenti`**. La nota segnala 3 posti tutti
  assegnati: usare un utente esistente o liberare un posto; le sessioni
  concorrenti dello stesso utente possono interferire.
- `ARCA_API_KEY` (OData, sync clienti) è **diversa** da `ARCA_WEB_USER/PASSWORD`
  (CreateDocEng). Non confonderle.
- Dopo il deploy eseguire `npm run sync-clienti` per popolare `arca_cd_cf`
  sui clienti esistenti.

## Test

- `npm test` copre payload, date e parsing risposta (senza rete).
- Verifica manuale del payload su un rapportino reale: `docs`/script dry-run.
- Prova reale su un alias ArcaWeb di **Dev/demo**, con un cliente di prova:
  1. creare/chiudere un ticket di test;
  2. confermare il rapportino;
  3. verificare `DOTes`/`DORig` con `Id_DOTes` restituito;
  4. pulire il documento da Arca con la procedura prevista (`asp_DO_Del`).

## Errori tipici

| Messaggio | Causa / rimedio |
| --- | --- |
| `Arca non configurata` | mancano `ARCA_WEB_*` nel `.env` |
| `Cliente senza codice Arca (cd_cf)` | cliente non sincronizzato o `cd_cf` assente: `npm run sync-clienti` |
| `Il rapportino non ha ore` | `minuti_totali = 0`: correggere il rapportino |
| HTTP 401/403 | credenziali o `LicF_Web_Documenti` |
| `errorCount > 0` | leggere `errorList`: `cd_do`, `cd_cf`, riga senza articolo, ecc. |
| HTTP 404 sul path | percorso diverso nella versione ArcaWeb: verificare `/swagger` e `ARCA_WEB_CREATE_DOC_PATH` |
| `Arca non ha risposto entro … ms` | ArcaWeb lento o sotto carico: misurare la latenza dall'host dell'app, alzare `ARCA_WEB_TIMEOUT_MS` (fino a 60000) e ricreare il container |
| `Arca HTTP 500` dopo ~30 s | pool di connessioni SQL di ArcaWeb esaurito: vedi sotto, riciclare l'application pool |
| `Risposta Arca non JSON (HTTP 200): Authorized.` | handshake di sessione non completato: il client deve ripetere la richiesta col cookie `ArcadyaSessionId`; se persiste, percorso API errato (`CreateDocuments` con le maiuscole) |
| Risposta JSON vuota `[]` | `LicF_Web_Documenti` non attivo per l'utente |

## 500 dopo ~30 s: pool SQL ArcaWeb esaurito

Sintomo: invio del rapportino fallito con `Arca HTTP 500` (ProblemDetails con
`Id`) dopo circa 30 s; le chiamate leggere (es. POST con `newdocs` vuoto)
rispondono invece subito. Sul Dev, dove il dettaglio è esposto, l'eccezione è:

```text
System.InvalidOperationException: Timeout scaduto. Il tempo disponibile è
scaduto prima di aver ottenuto la connessione dal pool... tutte le connessioni
dal pool erano in uso ed era già stata raggiunta la dimensione massima del pool.
   at Arca.Services.BLS.BLSService.Check()
   at Arca.Services.Middleware.ArcaMiddleware.Invoke(...)
```

Non è un problema di payload, credenziali o rete: ArcaWeb non ha connessioni SQL
liberamente disponibili (leak o `Max Pool Size` troppo basso).

Rimedio immediato, su `SRV2022`:

1. IIS Manager → **Application Pools** → pool di `PMISOFTWARE` → **Recycle**.
2. In alternativa, da PowerShell **amministratore**:
   ```powershell
   & "$env:windir\System32\inetsrv\appcmd.exe" list apppool
   & "$env:windir\System32\inetsrv\appcmd.exe" recycle apppool "<nome-pool>"
   ```
   Evitare `iisreset` se basta il recycle del singolo pool.
3. Riprovare **una** volta l'invio del rapportino.

Se il problema si ripete:

- tenere `ARCA_WEB_RETRIES=0` finché non è stabile (ogni tentativo fallito può
  peggiorare l'esaurimento);
- aumentare `Max Pool Size` nella connection string di `appsettings.json` di
  ArcaWeb (es. `Max Pool Size=200`) e riciclare il pool;
- segnalare a Wolters Kluwer: possibile mancato rilascio delle connessioni in
  `BLSService.Check` / `SqlConnectionFactory`.

## Limiti noti

> [!warning] CreateDocEng non aggiorna e non cancella
> - Un documento creato per errore va gestito da Arca.
> - Se un ticket viene riaperto dopo l'invio, le nuove ore non finiscono nel
>   documento già creato: serve una decisione di processo (nuovo documento di
>   integrazione).
> - Se Arca ha creato il documento ma la risposta si perde (timeout), un retry
>   può duplicarlo. `notepiede` contiene `RAP-…`/ticket per riconciliare.
> - L'eliminazione del ticket è bloccata quando esiste un documento Arca
>   inviato, per non perdere il mapping.

## Collegamenti

- [[Aree/Rapportini|Rapportini]] · [[Flussi/Chiusura e rapportino|Chiusura e rapportino]]
- [[Aree/Clienti|Clienti]] · [[Operatività/Troubleshooting|Troubleshooting]]
- [[Riferimenti/Variabili ambiente|Variabili ambiente]]
