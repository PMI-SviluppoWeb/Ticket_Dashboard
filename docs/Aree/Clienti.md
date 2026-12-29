---
title: Clienti
aliases:
  - Clienti
  - Scheda 360
tags:
  - area/clienti
verificato_al_commit: e2a08cf
created: 2026-11-25
---

# Clienti

Anagrafica sincronizzata da Arca (sola lettura locale) con scheda 360, dati
commerciali, questionari e inventario IT.

## Pagine e componenti

| Cosa | Dove |
| --- | --- |
| Elenco clienti (admin) | `app/clienti/page.tsx` |
| Scheda cliente | `app/clienti/[id]/page.tsx` |
| Form commerciale | `components/clienti/CommercialeForm.tsx` |
| Questionari | `components/clienti/QuestionariPanel.tsx` |
| Inventario IT | `components/clienti/InventarioPanel.tsx` |
| Ticket e ore | `components/clienti/TicketReportPanel.tsx` |
| Form pubblico questionario | `app/questionario/page.tsx` |

Tab della scheda: **Panoramica**, **Questionari** (admin), **Inventario**
(admin), **Ticket e ore**, **Progetti e rapportini**, **Contatti**.

L'**elenco clienti** è paginato (25 righe di default, selezionabile 25/50/100).
La ricerca e il filtro stato sono **server-side su tutte le anagrafiche
attive** — ragione sociale, referente, città, email, telefono, P.IVA e codice
Arca — non solo sulle righe della pagina visibile. La risposta include
`totale` e `daInviare` (clienti attivi senza codice Arca).

## API

| Route | Metodi | Accesso |
| --- | --- | --- |
| `/api/clienti` | GET | autenticato (cache 120 s senza `q`) |
| `/api/clienti/[id]` | GET | autenticato |
| `/api/clienti/panoramica` | GET | admin — paginata (`q`, `stato`, `pagina`, `paginaSize`) |
| `/api/clienti/sync` | POST | admin — allineamento manuale da Arca (solo clienti) |
| `/api/clienti/[id]/arca` | POST | admin — crea/aggiorna il cliente locale in Arca |
| `/api/clienti/[id]/scheda` | GET | autenticato |
| `/api/clienti/[id]/commerciale` | GET, PATCH | admin |
| `/api/clienti/collegamento` | GET | autenticato — risolve cliente Arca da `cliente_id`/`email` |
| `/api/clienti/[id]/contatti` | GET, POST | autenticato — corrispondenze email → anagrafica |
| `/api/clienti/[id]/contatti/[contattoId]` | DELETE | autenticato |
| `/api/clienti/[id]/questionari` | GET, POST | admin |
| `/api/clienti/[id]/questionari/[questionarioId]` | DELETE | admin |
| `/api/questionario` | GET, POST | pubblico con token |

## Dati e logica

- `lib/clienti.ts` — letture anagrafica; id `TEXT` opachi.
- `lib/clienti-commerciale.ts` — dati commerciali locali e panoramica con
  metriche.
- `lib/sync/config.ts` — sorgente `api` o `sql-server`, mappa campi Arca.
- `lib/sync/filtri.ts` — distingue clienti e fornitori dai flag di `dbo_CF`.
- `lib/arca-clienti.ts` — scrittura su Arca: crea (codice libero) o aggiorna un
  cliente e il suo contatto.
- `lib/sync/sync-clienti.ts` — upsert idempotente, riconciliazione e
  disattivazione fornitori.
- `lib/sync/sources/api-source.ts` — API Arca `dbo_CF` + `dbo_CFContatto`
  (filtro server-side `cliente eq true`, paginazione OData).
- `lib/sync/sources/sql-server-source.ts` — alternativa SQL Server.
- `lib/sync-worker.ts` / `scripts/sync-clienti.ts` — sync periodica o manuale.
- `lib/clienti-contatti.ts` — corrispondenze locali `clienti_contatti` e
  risoluzione mittente → anagrafica (contatto esatto, email anagrafica,
  dominio univoco).
- Tabelle: `clienti`, `clienti_commerciale`, `clienti_contatti`,
  `questionari`, `questionari_risposte`, oltre a ticket/progetti/rapportini in
  lettura.

## Flussi

### Sync da Arca

Import **solo clienti**: `fetchClientiFromApi` chiede all'API
`dbo_CF?$filter=cliente eq true` (paginato con `$top`/`$skip`), merge dei
contatti per `cd_cf`, `mapCliente`, INSERT/UPDATE su `clienti`. I fornitori puri
(`fornitore=true` e `cliente=false`) non vengono importati; se erano già
presenti vengono messi `attivo=0` (soft-delete). Dettagli in
[[Flussi/Sync clienti|Sync clienti]].

Trigger:
- worker/script automatico (`SYNC_CLIENTI_INTERVAL_MS`, default 6 h);
- pulsante admin **Sincronizza Arca** in `/clienti` → `POST /api/clienti/sync`.

### Invio dei clienti locali ad Arca

L'elenco clienti mostra **tutte** le anagrafiche locali attive, anche quelle
non ancora presenti in Arca. La colonna **Arca** dice:

- **Sincronizzato** + codice `cd_cf`: il cliente è collegato; **Aggiorna**
  invia le modifiche locali con `PATCH /dbo_CF('cd_cf')`;
- **Da inviare**: il cliente esiste solo nel DB locale; **Invia** crea il
  record in Arca.

Il pulsante **Invia ad Arca (N)** in testata invia in blocco tutti i clienti
senza codice. Per la creazione:

- `GET /dbo_UnusedCodes_CFCli()` fornisce un codice `Cxxxxxx` libero;
- `POST /dbo_CF` crea l'anagrafica (descrizione, indirizzo, CAP, provincia,
  P.IVA, note);
- se non ci sono contatti, viene creato un `dbo_CFContatto` di tipo
  "Persona Fisica" con email/telefono locali;
- il codice restituito viene salvato in `clienti.arca_cd_cf`.

Alla sync successiva il cliente viene riconosciuto **prima** per
`arca_cd_cf` (poi per `id`, P.IVA o ragione sociale), quindi non viene
duplicato con l'`id_cf` numerico di Arca.

### Corrispondenze contatti → anagrafica Arca

I ticket da email di operatori/referenti non presenti nell'anagrafica Arca
possono essere collegati a un'anagrafica esistente senza scrivere su Arca:

- La scheda `/clienti/[id]` ha il tab **Contatti** (`ContattiPanel`): mostra
  l'email anagrafica Arca in sola lettura e permette di aggiungere/rimuovere
  corrispondenze locali (email esatta, nome, note). Un'email può appartenere a
  una sola anagrafica; in caso di conflitto si può spostare esplicitamente.
- La corrispondenza vive in `clienti_contatti` (`cliente_id`, `email`, `nome`,
  `note`); l'anagrafica di destinazione deve essere attiva e avere
  `arca_cd_cf`. Nessuna scrittura sul database o sull'API Arca.
- Il pannello **Cliente** del ticket (e il badge nell'header) mostra
  `Collegato ad Arca: <ragione sociale> (<cd_cf>)` oppure, in colore diverso,
  `Non collegato ad un'anagrafica Arca` / `Cliente locale`. Da lì si apre
  **Collega ad anagrafica Arca** per cercare e collegare il ticket, con opzione
  **Ricorda questo mittente per i prossimi ticket**.
- `POST /api/tickets/[id]/collega-anagrafica` aggiorna `cliente_id` e
  `cliente = ragione_sociale Arca` del ticket, crea/aggiorna la corrispondenza
  e registra `ticket.collegato_anagrafica`.
- Nel webhook email `trovaClienteDaEmail` usa le corrispondenze locali prima
  del match su `clienti.email` e del dominio univoco: i nuovi ticket da un
  mittente collegato ricevono automaticamente l'anagrafica Arca.
- La ricerca `/clienti` include anche le email in `clienti_contatti`.
- Anche i numeri di telefono possono essere collegati localmente a
  un'anagrafica (`clienti_telefoni`, chiave sulle ultime 9 cifre): il
  collegamento si fa dal popup di una richiesta di contatto e viene usato per
  riconoscere le chiamate successive. Dettagli in
  [[Aree/Richieste di contatto|Richieste di contatto]].

### Scheda 360

`GET /api/clienti/[id]/scheda` esegue un `db.batchRead`: ticket, ore ticket,
moduli ricorrenti, contatti, progetti, rapportini.

### Dati commerciali

Form → `PATCH /api/clienti/[id]/commerciale` → upsert in
`clienti_commerciale` con registro.

### Questionari

L'admin crea il questionario, il cliente compila dal link pubblico, la risposta
alimenta anche l'inventario IT. Vedi [[Aree/Questionario pubblico|Questionario pubblico]].

## Permessi

- Elenco clienti e panoramica: **solo admin**.
- Scheda `/clienti/[id]` e API scheda: qualsiasi operatore (serve dai ticket).
- Dati commerciali e questionari: **solo admin**.
- API esterna `clienti:read`: chiave API (bot WhatsApp).

## Punti d'attenzione

> [!warning] Limiti noti
> - La sync automatica è **Arca → app**. La creazione/modifica su Arca è
>   manuale (**Invia ad Arca**) e non elimina i clienti scomparsi dalla
>   sorgente.
> - La sync importa **solo le anagrafiche cliente**. Un record che è insieme
>   cliente e fornitore resta cliente; un fornitore puro non entra e, se c'era
>   già, viene disattivato (`attivo=0`), non cancellato.
> - I clienti **solo locali** restano visibili: non vengono cancellati dalla
>   sync. Per portarli in Arca serve l'azione esplicita **Invia ad Arca**
>   (nessun invio automatico).
> - La creazione in Arca consuma un codice `Cxxxxxx` reale: l'invio va fatto
>   solo per clienti che devono davvero esistere nell'ERP.
> - Il join anagrafica/contatti usa `cd_cf`, non `id_cf`.
> - `clienti.id` è `id_cf`; il codice **`cd_cf`** usato da CreateDocEng è
>   conservato in `clienti.arca_cd_cf` e popolato dalla sync. Se manca, i
>   rapportini non possono essere inviati ad Arca: rieseguire
>   `npm run sync-clienti`.
> - I clienti nuovi compaiono nelle select entro ~2 minuti per la cache HTTP.
> - La scheda associa i ticket con doppia logica: `cliente_id` **oppure**
>   `cliente = ragione_sociale`. Una rinomina può rompere il fallback per nome.
> - Le "Ore" del cliente sono solo voci `voci_tempo` agganciate a ticket: **non**
>   includono tempo su task di progetto o tempo generico.
> - Il link del questionario è mostrato una sola volta (nel DB c'è solo l'hash).
> - Lo stato `scaduto` è calcolato in lettura, non scritto.
> - L'inventario dipende dai questionari compilati: senza questionari è vuoto.

## Collegamenti

- [[Flussi/Sync clienti|Sync clienti]] · [[Aree/Questionario pubblico|Questionario pubblico]]
- [[Aree/Ticket|Ticket]] · [[Aree/Progetti|Progetti]] · [[Aree/Rapportini|Rapportini]]
- [[Integrazioni/Arca - Rapportini|Arca - Rapportini]]
