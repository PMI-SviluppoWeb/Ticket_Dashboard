---
title: Arca - Rapportini
aliases:
  - Integrazione Arca
  - API Arca
  - dbo_DOTes
  - Rapportino V05
tags:
  - integrazione
  - area/rapportini
verificato_al_commit: 210b8b2
created: 2026-11-25
---

# Arca - Rapportini

Come l'app crea in automatico il **rapportino di chiusura** in Arca usando la
**API pubblica** (`X-Api-Key`) e le entità `dbo_DOTes` / `dbo_DORig`
(documento **V05 – Esecuzione Lavoro**).

> [!info] Fonte
> Verificato il 2026-12-01 sullo swagger `Arca public API` e con un test reale
> su `PMISOFTWARE`: testa creata con numero/esercizio/tipo assegnati da Arca,
> riga inserita e `DOTotali` calcolato dai trigger; documento di test poi
> cancellato. Il vecchio percorso CreateDocEng (Basic + sessione) è legacy.

## Contratto API pubblica

Tutte le chiamate usano:

```http
X-Api-Key: <ARCA_API_KEY>
Content-Type: application/json
```

Base: `ARCA_API_BASE_URL`, con `/api` finale (es.
`http://srv2022/PMISOFTWARE/api`).

### 1. Default della testa

```http
GET {base}/dbo_DOTes_Defaults(Cd_Do='V05',Cd_CF='C001750',DataDoc=2026-11-30T00:00:00Z)
```

- `DataDoc` richiede il suffisso `Z`.
- Risposta: `{ "value": [ { ...default } ] }`.

### 2. Testa documento

```http
POST {base}/dbo_DOTes
```

Body: tutti i default restituiti al punto 1 (esclusi i campi `@odata.*`) con
override:

```json
{
  "cd_do": "V05",
  "cd_cf": "C001750",
  "datadoc": "2026-11-30T00:00:00",
  "notepiede": "RAP-953986 · Ticket TICK-953986 — …"
}
```

Risposta (array con l'entità creata):

```json
[{
  "id_dotes": 28717,
  "numerodoc": "    53    ",
  "esanno": "2026",
  "cd_mgesercizio": "2026",
  "tipodocumento": "D",
  "esecutivo": true
}]
```

Arca assegna **numero, esercizio, tipo documento** e crea la riga `DOTotali`.

### 3. Default della riga

```http
GET {base}/dbo_dorig_defaults?Cd_DO=V05&Cd_CF=C001750&DataDoc=2026-11-30T00:00:00Z
    &Cd_LS_1=LVEND&Cd_LS_2=LIST1&Cd_VL=EUR&Cambio=1&Cd_AR=INT&Qta=1
```

Risposta: `cd_aliquota` (es. `"22 "`), `cd_cgconto` (es. `"07010101004 "`),
`cd_armisura`, `id_lsarticolo`, `prezzo`, `descrizione`, `decimali`,
`decimaliprzun`, ecc.

> [!important] `Qta` nella GET defaults è un intero
> Nello swagger Arca il parametro `Qta` di `dbo_dorig_defaults` è `int32`:
> passare `0.17` fa rispondere `400 — The value '0.17' is not valid for Qta`.
> L'app passa `Math.max(1, Math.round(qta))` alla GET dei default; la quantità
> frazionaria reale viene invece scritta nel campo `qta` di `dbo_DORig`
> (decimal 18,8). Per l'articolo `INT` (UM `HR`, `decimali=2`) le ore sono
> decimali: 10 minuti → `0.17` ore.

### 4. Riga documento

```http
POST {base}/dbo_DORig
```

Campi usati dall'app:

```json
{
  "id_dotes": 28717,
  "cd_do": "V05",
  "cd_cf": "C001750",
  "datadoc": "2026-11-30T00:00:00",
  "cd_ar": "INT",
  "qta": 1,
  "cd_armisura": "HR",
  "fattoretoum1": 1,
  "cd_cgconto": "07010101004",
  "cd_aliquota": "22",
  "cd_ls_1": "LVEND",
  "cd_ls_2": "LIST1",
  "cd_vl": "EUR",
  "cambio": 1,
  "id_lsarticolo": 1894,
  "decimali": 2,
  "decimaliprzun": 3,
  "prezzounitariov": 80,
  "prezzoaddizionalev": 0,
  "scontoriga": "",
  "scontoaddizionale": "",
  "provvigioneriga_1": "",
  "provvigioneriga_2": "",
  "tipopc": "",
  "tiporigarif": "",
  "noteriga": "Intervento",
  "descrizione": "Intervento Tecnico",
  "contabile": true,
  "esecutivo": true,
  "importiivati": false,
  "omaggio": 1,
  "riga": 1
}
```

Risposta `201` con l'entità creata (`id_dorig`). I trigger aggiornano
`DOTotali`.

> [!important] Regole verificate
> - `omaggio` deve essere **1**: il vincolo `CK_DORig_Omaggio` rifiuta 0.
> - `cd_aliquota` e `cd_cgconto` sono **obbligatori** quando il prezzo totale
>   non è 0 (trigger `DORig_atrg_brd`): vanno presi da `dbo_dorig_defaults`.
> - `DOTotali` è **solo lettura**: lo calcolano i trigger; non va scritto.
> - La numerazione si consuma anche se poi il documento viene cancellato: un
>   buco nei numeri è normale e non eliminabile via API.

### Ripulire un documento creato per errore

```http
DELETE {base}/dbo_DORig({id_dorig})
DELETE {base}/dbo_DOTes/({id_dotes})
```

Attenzione: nel DELETE della testa le parentesi fanno parte del percorso
(`/dbo_DOTes/(28717)`). Cancellare prima le righe, poi la testa. Il client lo fa
automaticamente se un inserimento riga fallisce.

## Mapping nell'app

| Dato Arca | Origine app |
| --- | --- |
| `cd_cf` | `clienti.arca_cd_cf`, popolato dalla sync da `dbo_CF.cd_cf` |
| `datadoc` | data di chiusura del ticket (`rapportino.data_chiusura`) |
| `notepiede` | numero rapportino + ticket + attività/note |
| `set_dorig` | una riga per operatore (`voci`), ore = minuti/60 arrotondate a 2 decimali e poi ai `decimali` restituiti dai default (2 per `HR`); 10 min → `0.17` |
| `cd_ar` | `ARCA_RAPPORTINO_ARTICOLO`, default `INT` |
| `prezzounitariov` | `ARCA_RAPPORTINO_PREZZO`; se assente, `prezzo` dei default |

Il legame ticket ↔ documento Arca vive **solo** nell'app:
`rapportini.ticket_id`, `arca_id_dotes`, `arca_numero_doc`, `arca_cd_cf`.

## Flusso

1. Chiusura ticket → `generaRapportinoDaTicket` crea il rapportino in `bozza`.
2. La sync clienti popola `arca_cd_cf` (se manca, l'invio si ferma con un
   errore chiaro).
3. L'operatore rivede ore/note e clicca **Conferma e invia ad Arca**.
4. Il rapportino passa a `confermato`; parte la creazione via API.
5. Successo: `arca_stato=inviato`, salva `id_dotes`/`numero_doc`/`esercizio`,
   il rapportino passa a **`esportato`** (bloccato).
6. Errore: il client cancella quanto creato, il rapportino resta `confermato`,
   `arca_stato=errore`, messaggio in UI e pulsante **Riprova invio**.

Stati `arca_stato`: `da_configurare`, `da_inviare`, `in_corso`, `inviato`,
`errore`.

- Claim atomico su `in_corso`: due click non creano due documenti.
- `in_corso` bloccato; dopo 10 minuti un retry manuale è ammesso.
- Audit in `registro_attivita` (`rapportino.arca_inviato` /
  `rapportino.arca_errore`).

## Configurazione

```env
ARCA_API_BASE_URL=http://srv2022/PMISOFTWARE/api
ARCA_API_KEY=••••••••
ARCA_RAPPORTINI_AUTO=confirm          # confirm | off
ARCA_RAPPORTINO_CD_DO=V05
ARCA_RAPPORTINO_ARTICOLO=INT
# ARCA_RAPPORTINO_PREZZO=80
ARCA_WEB_TIMEOUT_MS=30000
```

- `ARCA_API_BASE_URL` deve includere `/api`.
- In Docker `localhost` è il container: usare l'host/IP raggiungibile.
- `ARCA_RAPPORTINI_AUTO=off` disabilita l'invio alla conferma; resta il
  pulsante manuale.
- Le vecchie `ARCA_WEB_*` (utente web/password/CreateDocEng) non servono più.

## Prerequisiti

- API key con permessi di **scrittura** su `dbo_DOTes`/`dbo_DORig` e lettura su
  `dbo_DOTes_Defaults`/`dbo_dorig_defaults` (permessi per entità in ArcaWeb).
- Cliente con `cd_cf` sincronizzato.
- Dopo il deploy eseguire `npm run sync-clienti` per popolare `arca_cd_cf` sui
  clienti esistenti.
- `ARCA_RAPPORTINO_PREZZO` è opzionale: se assente si usa il prezzo di listino
  restituito da `dbo_dorig_defaults`.

## Test

- `npm test` copre l'intero flusso con un server HTTP mock: default testa,
  creazione testa, default riga, creazione riga, rollback su errore.
- Verifica manuale del payload su un rapportino reale: `scripts/arca-rapportino-dry-run.ts`.
- Prova reale su Dev/demo consigliata prima della produzione; un documento di
  test va cancellato con le DELETE sopra (o da Arca).

## Errori tipici

| Messaggio | Causa / rimedio |
| --- | --- |
| `Arca non configurata` | mancano `ARCA_API_BASE_URL`/`ARCA_API_KEY` |
| `API Key non autorizzata` (401) | chiave errata/revocata |
| `Accesso non consentito all'API dbo_…` (403) | permesso per entità mancante |
| `Database constraint violation` su `CK_DORig_Omaggio` | `omaggio` diverso da 1 |
| `The value '0.17' is not valid for Qta` | `Qta` della GET `dbo_dorig_defaults` è intero: passare un intero nella query e il decimale solo in `dbo_DORig` |
| `codice iva e un conto merce` (trigger) | `cd_aliquota`/`cd_cgconto` mancanti: usare `dbo_dorig_defaults` |
| `Cliente senza codice Arca (cd_cf)` | cliente non sincronizzato: `npm run sync-clienti` |
| `Il rapportino non ha ore` | `minuti_totali = 0`: correggere il rapportino |
| `Arca non ha risposto entro … ms` | latenza/timeout: alzare `ARCA_WEB_TIMEOUT_MS` (max 60000) |
| Risposta `[]` o senza `id_dotes` | default non restituiti o permessi API |

## Vecchio percorso CreateDocEng (legacy)

Non usato dai rapportini. Per riferimento: `POST
/factory/api_internal/dotes/CreateDocuments` richiede HTTP Basic con utente web
abilitato a `LicF_Web_Documenti` e un **handshake a due passi** (prima chiamata
`200 Authorized.` + cookie `ArcadyaSessionId`, seconda con cookie che esegue il
BIZ). Soffre inoltre del pool SQL esaurito lato ArcaWeb (timeout ~30 s),
risolvibile riciclando l'application pool.

## Collegamenti

- [[Aree/Rapportini|Rapportini]] · [[Flussi/Chiusura e rapportino|Chiusura e rapportino]]
- [[Aree/Clienti|Clienti]] · [[Operatività/Troubleshooting|Troubleshooting]]
- [[Riferimenti/Variabili ambiente|Variabili ambiente]]
