---
title: Dashboard e Direzione
aliases:
  - Dashboard
  - Direzione
  - Cruscotto
tags:
  - area/dashboard
verificato_al_commit: 0d4858c
created: 2026-11-25
---

# Dashboard e Direzione

Tre viste diverse, spesso confuse tra loro:

| Vista | Route | Chi | Cosa mostra |
| --- | --- | --- | --- |
| Dashboard operativa | `/` | tutti | ticket in arrivo e miei, calendario, task, email |
| Direzione | `/direzione` | solo admin | squadra, presenze, SLA, carichi, trend |
| Cruscotto | `/admin/dashboard` | solo admin | KPI di periodo, trend, qualità triage, consumo AI |

`/operatore` è un redirect permanente a `/` (vecchio percorso).

## Dashboard operativa

- Pagina `app/page.tsx`; sintesi da `GET /api/dashboard`, liste da
  `GET /api/tickets`.
- Layout: **strip compatta**, **barra filtri condivisa**, poi due colonne in
  alto: sinistra (4/12) **Ticket in arrivo**, destra (8/12) **Ticket urgenti**
  (chiusi) sopra **I miei ticket**. Sotto, a tutta larghezza, **Calendario** e
  **Le mie task** affiancati (6/12 + 6/12).
- **Ticket urgenti non ancora lavorati** (`components/dashboard/TicketUrgentiBanner.tsx`):
  riquadro **chiuso di default** sopra `I miei ticket`: al clic si apre un
  **pop-up** con l'elenco dei ticket `priorita = 'ALTA'`, stato
  `NUOVO`/`IN_CORSO`, assegnati all'operatore loggato oppure non ancora presi in
  carico. Ogni riga mostra numero, cliente, sommario, badge `Mio`/`Non
  assegnato` ed è cliccabile verso il ticket. Lo stesso riquadro-pop-up è
  disponibile nella pagina `/notifiche` (sopra Menzioni/Ticket). Query
  condivisa in `lib/ticket-urgenti.ts` (inclusa nel `batchRead` della
  dashboard).
- **Ticket in arrivo** ha un toggle **In arrivo / Del team**: `In arrivo` mostra
  i ticket non assegnati (`operatore=__UNASSIGNED__`), `Del team` mostra i
  ticket già presi in carico da qualsiasi operatore (`operatore=__ASSEGNATI__`,
  `TRIM(COALESCE(operatore,'')) <> ''`). Così anche gli altri operatori possono
  aprire un ticket assegnato e partecipare senza essere invitati dal primo
  assegnatario.
- **Strip** (`components/dashboard/HeroSintesi.tsx`): niente saluto/data (sono
  nell'`AppHeader`); chip I miei ticket, Da prendere, Task in ritardo, chip
  **Critici** con popover, bottoni email. Il conteggio email viene da
  `DashboardData.inbox_da_verificare`, calcolato con lo stesso filtro caselle di
  `/api/inbox` (admin: tutte).
- **Liste ticket** (`components/dashboard/PannelloListaTicket.tsx`): `TicketTable`
  con variante `mini` a sinistra e `compatto` a destra; paginazione separata.
  Prendi in carico a sinistra, rilascia/elimina a destra.
- **Trascina per prendere in carico**: le righe `mini` non assegnate sono
  trascinabili (`draggable`, maniglia `GripVerticalIcon`) verso il pannello
  **I miei ticket**. Durante il trascinamento il pannello mostra l'area di
  rilascio; al drop parte lo stesso flusso del pulsante Prendi in carico
  (`aggiornaStatoTicket(id, "IN_CORSO")` → `PATCH /api/tickets/[id]`), che
  assegna il ticket all'operatore loggato. Il pulsante resta disponibile per
  mobile e tastiera.
- La riga superiore occupa tutta l'altezza rimanente della viewport su desktop
  (`lg:h-[calc(100dvh-17rem)]`, minimo 420px): **Ticket in arrivo** e **I miei
  ticket** riempiono le rispettive colonne (`PannelloListaTicket` con `riempi`),
  senza spazio vuoto sotto. Le righe `mini` sono compatte (due righe: numero,
  cliente, data e ora di arrivo; sommario, priorità/stato, azioni) e la pagina
  carica **20** ticket per volta, così il primo schermo è già pieno.
- **Calendario** e **Le mie task** stanno nella riga inferiore, affiancati a
  pari larghezza (`lg:col-span-6`, altezza `lg:h-[50vh]`, minimo 430px); su
  mobile si impilano. Nel pannello Calendario il mini-mese usa la variante
  `compatto` e lascia sempre spazio sotto per **Eventi · giorno selezionato**
  (lista scorrevole), così i pallini sui giorni corrispondono a eventi
  effettivamente visibili.
- **Filtri** (`components/dashboard/FiltriDashboard.tsx`): ricerca, stato,
  priorità e ordinamento (default **Ultima attività**) condivisi dalle due liste.
  L'operatore non è un filtro: è lo scope del pannello.
- **Critici**: il vecchio pannello è sostituito dal chip nella strip, con
  popover dei ticket in scadenza/oltre SLA.
- **Email**: `components/dashboard/EmailAzioni.tsx` → `/inbox` e
  `/inbox?stato=da_verificare`. La pagina inbox legge `?stato=` e apre la tab.
- L'ordinamento dei ticket resta **Ultima attività**: una nuova email/nota fa
  risalire il ticket; il pallino lime indica un aggiornamento non letto
  (`ha_aggiornamento`). Vedi [[Flussi/Notifiche e comunicazioni|Notifiche e comunicazioni]].
- Aggiornamento periodico con `usePolling`.
- Dati in `lib/dashboard.ts`: un solo `db.batchRead`, confini giorno/settimana
  calcolati in **Europe/Rome**.
- KPI: ticket miei/tutti (con conteggio `critici`), task in scadenza/ritardo,
  progetti attivi, minuti oggi/settimana, email da verificare.
- La lista team è separata e admin-only.

## Direzione

- Pagina `app/direzione/page.tsx`, API `GET /api/direzione`, polling 30 s.
- Presenza **inferita**, non dichiarata (`lib/direzione.ts`):
  - voce tempo aperta → `al_lavoro`;
  - ultima azione nel registro < 30 min → `attivo`;
  - altrimenti `non_attivo`.
- `db.batchRead` con operatori, voci aperte, minuti oggi/settimana, ticket per
  operatore, task in ritardo, ultimo registro, ticket aperti, inbox da
  verificare, trend 7 giorni.
- SLA calcolato con `valutaSla` (`lib/sla.ts`), ordinamento per SLA/priorità/età.
- KPI squadra: ticket, SLA, tempo, inbox, progetti; i "miei" riusano
  `caricaDashboard`.

## Cruscotto admin

- Pagina `app/admin/dashboard/page.tsx`; API `GET /api/admin/dashboard?da&a`.
- Periodo default mese corrente, preset 30/90 giorni.
- KPI: ticket creati/chiusi, backlog, anzianità media, presa media, risoluzione
  media, % SLA presa/risoluzione, riaperture.
- Trend aperti/chiusi (SVG), barre per modulo e canale, ore per operatore,
  qualità del triage email, consumo token AI.
- L'API fa un `batchRead` con ~10 query e calcola SLA/triage/AI.

> [!info] Confini giornalieri e fusi orari
> Tutte le schermate server (dashboard, direzione, cruscotto admin, report ore,
> SLA) usano esplicitamente **Europe/Rome** tramite `lib/tempo.ts`: i confini
> giorno/settimana/mese e i trend sono calcolati sull'ora di Roma, non sul fuso
> del processo (in Docker: UTC). Anche l'orario d'ufficio SLA è valutato a Roma.
> Le stringhe storiche `dd/mm/yyyy, HH:mm` vengono scritte e interpretate come
> ora di Roma; i timestamp ISO restano UTC.

## Tabelle e file

| Tabelle | File chiave |
| --- | --- |
| `tickets`, `voci_tempo`, `attivita`, `progetti`, `notifications`, `registro_attivita`, `email_inbox` | `lib/dashboard.ts`, `lib/direzione.ts`, `app/api/dashboard/route.ts`, `app/api/direzione/route.ts`, `app/api/admin/dashboard/route.ts` |

## Collegamenti

- [[Aree/Ticket|Ticket]] · [[Aree/Report ore|Report ore]] · [[Aree/Email e Inbox|Email e Inbox]]
- [[Flussi/Escalation ticket prioritari|Escalation ticket prioritari]]
- [[Architettura/Autenticazione e ruoli|Autenticazione e ruoli]]
