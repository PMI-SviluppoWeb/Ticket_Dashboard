---
title: Calendario
aliases:
  - Calendario
  - Agenda
tags:
  - area/calendario
verificato_al_commit: 365731e
created: 2026-11-25
---

# Calendario

Calendario condiviso di eventi e task: attività di progetto, eventi con cliente,
eventi generici. Viste giorno/settimana/mese/agenda, drag&resize e sync
**una direzione** verso Google Calendar.

In più, dai calendari esterni collegati (commerciale, operatori) arrivano eventi
via feed ICS o Google: si vedono insieme alle attività e sono **in sola lettura**
tranne quelli di una sorgente Google **bidirezionale**, modificabili dall'app
con write-back su Google. Vedi [[Flussi/Import calendari|Import calendari]].

## Pagine e componenti

| Cosa | Dove |
| --- | --- |
| Pagina calendario | `app/calendario/page.tsx` |
| Pannello laterale e filtri | `components/calendario/PannelloCalendario.tsx`, `FiltriAvanzati.tsx` |
| Sorgenti esterne | `components/calendario/PannelloSorgenti.tsx` (modale) |
| Modali (config Google, calendari) | `components/ui/Modal.tsx` |
| Vista settimana/giorno | `VistaSettimanaOraria.tsx`, `VistaGiorno.tsx`, `ColonnaGiorno.tsx` |
| Editor evento | `PopoverEvento.tsx`, `EventoGriglia.tsx` |
| Editor eventi esterni | `components/calendario/EditorEventoEsterno.tsx` |
| Drag/resize | `components/calendario/useTrascinamentoEvento.ts` |

## Layout

- Nessun `AppHeader` né grande titolo "Calendario condiviso": in cima c'è una
  toolbar chiara compatta con titolo **Calendario**, legenda delle origini e
  azioni **Etichette**, **Calendari** (admin), **Google** e **Nuovo evento**.
- Sidebar sinistra (`PannelloCalendario`): mini-mese, agende, **etichette come
  chip colorati** con conteggio e toggle, team e filtri avanzati.
- Sorgenti esterne e configurazione Google si aprono in modale; la barra del
  periodo/vista resta nella `SectionBar` sopra la griglia.

## API

| Route | Metodi |
| --- | --- |
| `/api/calendario` | GET eventi per `dal`/`al`, filtri progetto/cliente/stato/etichetta |
| `/api/attivita` | GET eventi senza progetto, POST |
| `/api/attivita/[id]` | PATCH, DELETE |
| `/api/etichette` + `[id]` | CRUD etichette |
| `/api/google/stato`, `/config`, `/calendari`, `/verifica`, `/sync` | stato e gestione Google |
| `/api/calendari-sorgente` + `[id]` + `[id]/sync` | CRUD sorgenti esterne (admin) e import manuale |
| `/api/calendari-sorgente/[id]/oauth/start` + `/oauth/callback` | consenso Google per sorgenti OAuth |
| `/api/eventi-esterni/[id]` | PATCH/DELETE con write-back su Google (sorgenti bidirezionali) |

## Dati e logica

- `lib/calendario.ts` — funzioni pure: viste, range, settimana da lunedì,
  griglia mese da 42 celle, raggruppamento per giorno.
- `lib/calendario-griglia.ts` — matematica oraria: clipping per giorno, packing
  sovrapposizioni, drag/resize, limiti.
- `lib/calendario-form.ts` — ponte evento ↔ form completo ↔ popover compatto.
- `lib/google-evento.ts` — payload Google, inizio/fine, id evento derivato.
- `lib/google-calendar.ts` — client service account, token cache, retry.
- `lib/google-sync.ts` — orchestrazione, tombstone, riconciliazione.
- `lib/etichette.ts` — CRUD etichette e pivot `attivita_etichette`.
- `lib/ics.ts` — parser ICS/iCal puro (fusi, ricorrenze, all-day).
- `lib/google-calendar-import.ts` — client Google worker-safe (service account,
  OAuth, `events.list` full/delta).
- `lib/calendar-oauth.ts` — consenso Google (PKCE) e scambio codice.
- `lib/import-calendario.ts` — dispatch ICS/Google, snapshot/delta e riconciliazione.
- `lib/calendario-worker.ts` — import periodico (`CALENDARIO_POLL_INTERVAL_MS`).
- `lib/calendari-sorgente.ts`, `lib/eventi-esterni.ts` — CRUD sorgenti, lettura e
  aggiornamento locale dopo il write-back.
- `components/calendario/EditorEventoEsterno.tsx` — editor degli eventi esterni
  modificabili.
- Tabelle: `attivita`, `progetti`, `clienti`, `etichette`,
  `attivita_etichette`, `attivita_google`, `impostazioni`,
  `calendari_sorgente`, `eventi_esterni`.

## Flussi

### Caricamento

La pagina calcola il range della vista → `GET /api/calendario?dal&al` →
`listEventiCalendario` legge le `attivita` con `data_scadenza` nell'intervallo,
join progetto/cliente, etichette in una seconda query.

### Creazione e modifica

Form o popover → `POST /api/attivita` o `PATCH /api/attivita/[id]` →
`insertAttivita`/`updateAttivita` → sync Google in background.

### Drag e resize

UI ottimistica, **un solo PATCH** al rilascio del puntatore; rollback su errore.
Da tastiera `Alt+frecce` con debounce 400 ms e un solo PATCH.

### Etichette

CRUD `/api/etichette`; assegnazione alla task tramite il payload attività;
pivot aggiornata da `setEtichetteAttivita`. Le etichette restano locali: Google
non le riceve.

### Google Calendar

Admin configura mappatura e finestra → "Sincronizza ora" → `riconcilia` →
per ogni attività `sincronizzaAttivita` decide insert/update/delete/spostamento.
Gli errori diventano righe `attivita_google` in `ERRORE` con tentativi e ultimo
errore; la UI permette "Riprova gli errori".

### Calendari esterni (import)

Admin apre **Calendari** → aggiunge una sorgente **ICS** (URL segreto),
**Google service account** (condivisione o domain-wide delegation) oppure
**Google OAuth** (l'operatore collega il proprio account) → il worker la importa
a intervalli regolari, oppure subito con «Sincronizza». Gli eventi finiscono in
`eventi_esterni` e `GET /api/calendario` li unisce alle attività. Se la sorgente
Google è impostata **bidirezionale**, gli eventi esterni si possono modificare
o eliminare dall'app (scrittura su Google). Gli ICS restano in sola lettura.
Dettagli in [[Flussi/Import calendari|Import calendari]].

## Permessi

- Calendario, attività ed etichette: qualsiasi operatore autenticato.
- Lettura stato/config Google: tutti; **scrittura config, verifica e sync: solo
  admin** (la UI è dentro il calendario, non in `/admin`).
- Configurazione dei calendari esterni (API e pannello "Calendari"): **solo
  admin**; gli eventi importati sono visibili a tutti.

## Punti d'attenzione

> [!warning] Cose da sapere
> - **I ticket non sono una sorgente del calendario**: gli eventi derivano solo
>   da `attivita`. Anche la `data_fine` del progetto non è un evento.
> - Le date sono stringhe naive `YYYY-MM-DDTHH:mm` (ora di parete), mai UTC.
> - Se `data_inizio` manca o è successiva alla scadenza, l'evento è mostrato
>   come blocco di 1 ora che termina alla scadenza.
> - La vista mese ha sempre 42 celle, settimana da lunedì.
> - Nel form progetto e cliente sono mutuamente esclusivi: vince il progetto.
> - Il popover compatto comprime i multi-giorno; oltre 24h apre il modal completo.
> - Progetto/cliente/stato filtrano lato server; origine/etichetta/persona lato
>   client (un cambio non rifà la fetch).
> - Google usa un id evento derivato dall'id attività: insert idempotente,
>   `409 → PATCH`, `404/410` su update → ricreazione.
> - La cancellazione di un progetto con più di 25 attività lascia tombstone
>   `DA_CANCELLARE` e la riconciliazione le smaltisce.
> - `sincronizzaAttivita` non lancia mai al chiamante: un errore Google non fa
>   fallire il salvataggio.
> - Gli eventi esterni (`tipo: "esterno"`) sono **read-only** di default; sono
>   modificabili solo se la sorgente Google è **bidirezionale** (editor dedicato
>   con scrittura su Google via `If-Match`). Gli ICS restano sempre read-only.
>   Non entrano mai nella sync Google in uscita (nessun loop).
> - Le ricorrenze esterne sono materializzate nella finestra `[-60, +400]` giorni:
>   fuori da lì non compaiono finché non rientrano nella finestra.
> - Google usa il **sync incrementale** (`sync_token`): un token scaduto (410) o
>   un master ricorrente modificato fanno rifare lo snapshot completo.

## Collegamenti

- [[Flussi/Google Calendar|Google Calendar]] · [[Flussi/Import calendari|Import calendari]]
- [[Integrazioni/Calendari esterni (ICS)|Calendari esterni (ICS)]]
- [[Aree/Progetti|Progetti]] · [[Aree/Admin|Admin]]
- [[Riferimenti/Variabili ambiente|Variabili ambiente]]
