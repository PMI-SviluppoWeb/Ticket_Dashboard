---
title: Dashboard e Direzione
aliases:
  - Dashboard
  - Direzione
  - Cruscotto
tags:
  - area/dashboard
verificato_al_commit: 8f45d96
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
  `GET /api/tickets`, progetti in lavorazione da `GET /api/progetti`, eventi da
  `GET /api/calendario`, email da `GET /api/inbox`.
- Layout: niente `AppHeader` nero sulla dashboard (resta sulle altre pagine);
  in cima c'è il `DashboardCockpit` con ricerca, filtri, data piccola, refresh
  e campanella compatti, e i KPI (`DashboardKpiStrip` embedded) con **Ticket in
  arrivo**, **In scadenza**, **Progetti attivi**, **Task da lavorare**, **Email
  da verificare** e orario di aggiornamento. Il timer globale dell'header non è
  duplicato: basta il widget **Gestione dei tempi**. Sotto, tre colonne
  (`xl:grid-cols-3`):
  - sinistra: **Ticket in arrivo** (con `+ Nuovo ticket` nell'header del
    pannello) + **Progetti in lavorazione**
    (`ProgettiLavorazioneCard`, prime 3 card con avanzamento);
  - centro: **I miei ticket** + **Task da lavorare** (`TaskLavorareCard`);
  - destra: **Gestione dei tempi** (`TimerDashboardCard`), **Richieste di
    contatto** (`RichiesteContattoCard`, visibile quando ce ne sono da gestire),
    **Email da verificare** (`EmailDaVerificareCard`) ed **Eventi della
    settimana** (`EventiSettimanaCard`).
- **Ticket in arrivo** ha il toggle **Da prendere / Assegnati ad altri**
  (`__UNASSIGNED__` / `__ASSEGNATI_ALTRI__:<nome>`): la seconda vista mostra
  solo i ticket presi in carico da altri operatori, esclusi i miei (che restano
  in **I miei ticket**). Il titolo del pannello cambia di conseguenza. Su tutte
  le righe `mini` sono visibili stato e chip assegnatario (**Non assegnato**,
  **Tu**, **Tu +N** o nome degli altri); gli stessi nomi sono nel tooltip. Sui
  ticket `IN_CORSO` assegnati ad altri c'è l'azione **Collabora**: aggiunge
  l'operatore corrente come co-assegnatario senza togliere gli altri
  (`PATCH /api/tickets/[id]` con `stato: "IN_CORSO"`), poi il ticket passa in
  **I miei ticket**. Le righe non ancora assegnate hanno anche **Assegna**: apre
  `AssegnaTicketModal` e assegna direttamente il ticket a uno o più operatori
  senza doverlo prendere prima in carico (portandolo in `IN_CORSO`). Sui ticket
  già assegnati ad altri l'azione dalla dashboard è solo **Collabora**.
  **I miei ticket** ha il filtro locale **Aperti / Chiusi /
  Tutti** (`?includi_chiusi=1` per Tutti). Le liste usano `PannelloListaTicket` e
  `TicketTable` con varianti `mini` (sinistra) e `compatto` (centro), con
  paginazione separata. Per mostrare più ticket insieme i due pannelli hanno
  altezza massima `max-h-[75vh] xl:max-h-[58vh]` (**Ticket in arrivo**) e
  `max-h-[75vh] xl:max-h-[60vh]` (**I miei ticket**); le pagine caricano 20
  righe in arrivo e 16 nei miei ticket. Le righe `mini`/`compatto` sono state
  compattate (padding, gap e tipografia ridotti) per mostrarne di più a parità
  di altezza.
- **Priorità a colpo d'occhio**: le righe ticket della dashboard e le card di
  **Progetti in lavorazione** usano come sfondo i token tenui della priorità
  (`PRIORITY_SURFACE_STYLES`: rosso/urgenza per `ALTA`, ambra/attesa per
  `MEDIA`, verde/ok per `BASSA`); il badge **Risposta cliente** resta leggibile
  con un ring lime.
- **Data di arrivo**: le righe dashboard mostrano `gg/mm HH:mm` (da
  `data_creazione` o `creato_il`, con anno nel tooltip), non più solo l'orario.
- **Ordinamento memorizzato**: la scelta di `OrdinaPill` viene salvata con
  `lib/preferenze-client.ts` (`localStorage` più cookie di fallback, chiave
  `ticket-dashboard:ordina`) e ripristinata al caricamento e dopo il riavvio;
  valori non validi ricadono su `attivita`. **Azzera** riporta l'ordinamento
  al default.
- **Controlli filtri**: select, `OrdinaPill` e **Azzera** usano la tinta
  azzurra semantica `stato-info` (fondo, bordo e testo), così non risultano
  bianchi su bianco; la stessa tinta è usata dai comandi rapidi del ticket
  (`TicketHeader`, `TicketCommandBar` e controlli secondari del composer).
- **Risposta del cliente**: le righe con una risposta in ingresso non ancora
  letta mostrano il badge **Risposta cliente** (con data/ora nel tooltip) e
  sfondo lime, al posto del pallino generico; l'API espone
  `ha_risposta_cliente` e `ultima_risposta_cliente_il` per ogni riga e
  `risposte_cliente_non_lette` nel risultato. Il chip **Risposte cliente N**
  nell'header dei due pannelli (dove N è il conteggio della lista) attiva il
  filtro condiviso `?risposta_cliente=1` che mostra solo i ticket con una
  risposta cliente non letta. Il pallino lime resta per gli altri aggiornamenti
  non letti.
- **Trascina per prendere in carico**: le righe `mini` non assegnate sono
  trascinabili verso **I miei ticket**; al drop parte
  `aggiornaStatoTicket(id, "IN_CORSO")` → `PATCH /api/tickets/[id]`. Il pulsante
  `Prendi in carico` resta per mobile e tastiera.
- **Task e ticket → timer**: le task aperte di `TaskLavorareCard` sono
  trascinabili; rilasciandole nella card **Gestione dei tempi** parte
  `avvia({ attivita_id })`. Anche i ticket aperti (non `CHIUSO`) sono
  trascinabili da **Ticket in arrivo** e **I miei ticket** nella stessa card:
  al rilascio parte `avvia({ ticket_id })`. La sessione attiva mostra bersaglio
  e cronometro live; il pulsante **Pausa** ferma e salva la voce. Il bersaglio
  viene da `voci_tempo`/`TempiContext`, quindi continua cambiando pagina.
- **Email da verificare**: la card carica `/api/inbox?stato=da_verificare` e il
  pulsante **Verifica** apre `InboxDettaglio` (crea ticket / aggancia / ignora),
  lo stesso modale della pagina Notifiche e della Posta in arrivo.
- **Richieste di contatto**: la card carica `/api/richieste-contatto?stato=da_gestire`
  e mostra le chiamate generiche senza richiesta specifica (numero cliccabile,
  **Segna gestita**, link a `/richieste-contatto`). Sono fuori dai ticket:
  dettagli in [[Aree/Richieste di contatto|Richieste di contatto]].
- **Eventi della settimana**: carica `/api/calendario` sulla settimana corrente
  (`rangeVista("settimana")`), raggruppa per giorno (`raggruppaPerGiorno`) e
  mostra i primi giorni con eventi; link a `/calendario`.
- **Ticket urgenti non ancora lavorati** (`components/dashboard/TicketUrgentiBanner.tsx`):
  riquadro chiuso di default con pop-up dei ticket `ALTA` in `NUOVO`/`IN_CORSO`
  assegnati all'operatore o non presi in carico; query condivisa in
  `lib/ticket-urgenti.ts`.
- **Filtri** (`components/dashboard/FiltriDashboard.tsx`): ricerca, stato,
  priorità e ordinamento (default **Ultima attività**) condivisi dalle due liste.
  L'operatore non è un filtro: è lo scope del pannello. L'ordinamento è
  persistente tra le sessioni, mentre ricerca/stato/priorità ripartono dai
  default.
- L'ordinamento dei ticket resta **Ultima attività**: una nuova email/nota fa
  risalire il ticket; il pallino lime indica un aggiornamento non letto
  (`ha_aggiornamento`), mentre **Risposta cliente** evidenzia le risposte del
  cliente non ancora lette (`ha_risposta_cliente`). Vedi
  [[Flussi/Notifiche e comunicazioni|Notifiche e comunicazioni]].
- **Pallino nuovi ticket**: l'icona Dashboard della sidebar (e della barra
  mobile) mostra un badge rosso con il conteggio dei ticket `NUOVO` non
  assegnati, stessa definizione della KPI **Ticket in arrivo**. Il dato arriva
  da `GET /api/dashboard/badge`, interrogato da `NotificheProvider` insieme al
  polling delle notifiche (30 s), così il pallino è visibile da ogni pagina.
- Aggiornamento periodico con `usePolling` (dashboard, liste, progetti).
- Dati in `lib/dashboard.ts`: un solo `db.batchRead`, confini giorno/settimana
  calcolati in **Europe/Rome**.
- KPI: ticket miei/tutti (con conteggio `critici`), task in scadenza/ritardo,
  progetti attivi, minuti oggi/settimana, email da verificare.
- La lista team è separata e admin-only.

## Direzione

- Pagina `app/direzione/page.tsx`, API `GET /api/direzione`, polling 30 s.
- Layout: toolbar compatta in cima (titolo, azioni rapide Nuovo ticket /
  Inbox / Andamento / Report ore, refresh e orario) senza grande `PageHeader`;
  poi KPI, **Squadra ora**, **Ticket aperti in evidenza**, **I miei impegni** e
  **Trend 7 giorni** a tutta larghezza.
- Presenza **inferita**, non dichiarata (`lib/direzione.ts`):
  - voce tempo aperta → `al_lavoro`;
  - ultima azione nel registro < 30 min → `attivo`;
  - altrimenti `non_attivo`.
- **Dettaglio operatore**: ogni card della Squadra è cliccabile e apre
  `DettaglioOperatoreModal` con:
  - ticket non chiusi **assegnati** all'operatore (`ticket_assegnatari` o
    fallback storico `tickets.operatore`), con priorità, stato, SLA e scadenza;
  - progetti attivi in cui l'operatore è responsabile, nel team (`persone`) o
    ha attività aperte assegnate, con stato, priorità e data fine;
  - il lavoro in corso (timer aperto) evidenziato, ma i ticket/progetti sono
    mostrati anche se nessun timer è attivo.
- `db.batchRead` con operatori, voci aperte, minuti oggi/settimana, ticket per
  operatore, task in ritardo, ultimo registro, ticket aperti, inbox da
  verificare, trend 7 giorni, ticket assegnati per operatore e progetti
  assegnati per operatore.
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
