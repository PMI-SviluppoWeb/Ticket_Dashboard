---
title: Sync clienti
aliases:
  - Sincronizzazione clienti
  - Arca sync
tags:
  - flusso
verificato_al_commit: e2a08cf
created: 2026-11-25
---

# Sync clienti

L'anagrafica clienti è **importata** da Arca nel database dell'app. La
direzione è una sola: Arca → app. L'import considera **solo i clienti**: nella
tabella Arca `CF` convivono clienti e fornitori, e i fornitori non devono
entrare in anagrafica.

## Sorgenti

| Sorgente | Config | File |
| --- | --- | --- |
| API Arca | `ARCA_API_BASE_URL`, `ARCA_API_KEY`, `source: "api"` (default) | `lib/sync/sources/api-source.ts` |
| SQL Server | `SQL_SERVER`, `SQL_DATABASE`, `SQL_USER`, `SQL_PASS`, auth Windows opzionale | `lib/sync/sources/sql-server-source.ts` |

La scelta è in `lib/sync/config.ts`; la mappa campi Arca è lì.

## Solo clienti, mai fornitori

`dbo_CF` espone due flag booleani indipendenti: `cliente` e `fornitore`.
La regola è in `lib/sync/filtri.ts`:

| Record | Esito |
| --- | --- |
| `cliente=true` | importato (anche se è pure fornitore) |
| `fornitore=true`, `cliente=false` | escluso e disattivato se già presente |
| entrambi false | escluso |

L'API supporta OData, quindi il filtro è **server-side**:

```text
/dbo_CF?$filter=cliente eq true
/dbo_CF?$filter=fornitore eq true and cliente eq false&$select=id_cf
```

Se un'installazione non supportasse `$filter`, il codice scarica tutto e filtra
comunque in locale (`isClienteCf`): il risultato non cambia.

## Sequenza

1. `syncClienti()` legge la sorgente.
2. Per l'API:
   - GET paginato di `dbo_CF` con `$filter=cliente eq true`
     (`$top=500`, `$skip`, `$count=true` fino all'ultima pagina);
   - GET paginato dei soli fornitori (`id_cf,cd_cf`) per sapere chi disattivare;
   - GET paginato di `dbo_CFContatto` (nome, cellulare, cellulare2, email).
3. I contatti sono uniti per **`cd_cf`** (non `id_cf`), con priorità al
   contatto che ha un cellulare.
4. `mapCliente` normalizza i campi; la riga esistente si cerca in quest'ordine:
   `arca_cd_cf`, `id` (id_cf), partita IVA, ragione sociale. Il primo match
   viene aggiornato, altrimenti INSERT.
5. `disattivaFornitori` mette `attivo=0` ai fornitori già presenti in
   `clienti` (soft-delete: ticket e progetti che li citano continuano a
   funzionare, ma spariscono dagli elenchi).
6. `updateCliente` non azzera i campi assenti (null) e riattiva `attivo=1` se
   il record torna tra i clienti.

Report finale: clienti letti, inseriti, aggiornati, fornitori esclusi e
fornitori disattivati.

## Quando gira

| Modalità | Comando / processo | Intervallo |
| --- | --- | --- |
| Worker | `npm run worker` (sync-worker) | `SYNC_CLIENTI_INTERVAL_MS`, default 6 h |
| Pulsante admin | `/clienti` → **Sincronizza Arca** → `POST /api/clienti/sync` | su richiesta |
| Manuale server | `docker exec ticket-dashboard tsx scripts/sync-clienti.ts` | su richiesta |

## Invio dei clienti locali ad Arca

La sync automatica è **Arca → app**. Il verso opposto è esplicito, dal pulsante
admin **Invia ad Arca** in `/clienti` (singolo cliente) o **Invia ad Arca (N)**
(in blocco). Endpoint: `POST /api/clienti/[id]/arca` → `lib/arca-clienti.ts`.

- Cliente senza `arca_cd_cf`: `GET /dbo_UnusedCodes_CFCli()` per un codice
  `Cxxxxxx` libero, poi `POST /dbo_CF` con descrizione, indirizzo, CAP,
  provincia, P.IVA e note.
- Cliente con `arca_cd_cf`: `PATCH /dbo_CF('cd_cf')` con i dati locali.
- Contatto: se il cliente non ne ha già uno, `POST /dbo_CFContatto`
  (tipo "Persona Fisica") con nome, email e telefono locali.
- Il codice restituito viene salvato in `clienti.arca_cd_cf`.

Alla sync successiva il record viene trovato per `arca_cd_cf` e aggiornato
**in place**: il cliente creato dall'app non viene duplicato con l'`id_cf`
numerico di Arca. La riconciliazione per partita IVA/ragione sociale collega
anche eventuali righe locali preesistenti alla stessa anagrafica Arca.

## Corrispondenze contatti locali

Accanto all'email anagrafica importata da Arca (`clienti.email`) l'app può
salvare corrispondenze locali in `clienti_contatti` (email esatta → `clienti.id`
con `arca_cd_cf`). Servono per riconoscere ticket da referenti non presenti in
Arca. La risoluzione del mittente nel webhook usa prima `clienti_contatti`, poi
`clienti.email` esatto e infine il dominio univoco. Queste corrispondenze sono
gestibili da **Admin → Clienti → scheda cliente → Contatti** oppure dal pannello
Cliente del ticket e **non scrivono mai su Arca**. Vedi [[Aree/Clienti|Clienti]].

## Cosa NON fa

> [!warning] Solo import automatico
> - L'invio ad Arca **non è automatico**: richiede l'azione esplicita
>   dell'admin (consuma un codice cliente reale).
> - Non elimina i clienti scomparsi dalla sorgente.
> - Non tocca dati commerciali (`clienti_commerciale`) né questionari.
> - Non cancella i fornitori già importati: li disattiva (`attivo=0`), così i
>   riferimenti storici (ticket/progetti) restano validi.

## Effetti collaterali

- `/api/clienti` è in cache HTTP per 120 s: un cliente nuovo può comparire nelle
  select dopo circa 2 minuti.
- Ticket e progetti puntano al cliente con `cliente_id`; la scheda usa anche un
  fallback per `ragione_sociale`. Una rinomina può rompere il fallback.
- `clienti.id` è `id_cf`; il codice **`cd_cf`** usato da CreateDocEng sta in
  `clienti.arca_cd_cf`. Se manca, i rapportini non possono essere inviati ad
  Arca: rieseguire la sync.

## Dove guardare

- [[Aree/Clienti|Clienti]]
- `lib/sync/sync-clienti.ts`, `lib/sync/config.ts`, `lib/sync/filtri.ts`
- `lib/sync/sources/api-source.ts`, `lib/sync-worker.ts`
- `app/api/clienti/sync/route.ts`, `scripts/sync-clienti.ts`
- `docs/MIGRAZIONE-API-ARCA.md` per il passaggio da SQL Server alle API
