---
title: Import calendari
aliases:
  - Import calendari esterni
  - Calendari ICS
  - Feed ICS
  - Google Calendar import
tags:
  - flusso
  - calendario
verificato_al_commit: e9a865b
created: 2026-12-01
---

# Import calendari

Import **in sola lettura** degli eventi dai calendari esterni collegati. Gli
eventi importati si vedono nel calendario insieme alle attività interne, ma non
sono modificabili dall'app.

> [!info] Fasi
> - **Fase 1 (fatta)**: feed **ICS/iCal**, qualsiasi provider.
> - **Fase 2 (fatta)**: **Google Calendar API** con service account (condivisione
>   o domain-wide delegation), **OAuth per-operatore** per gli account personali,
>   e **sync incrementale** con `syncToken`.
> - **Fase 3 (fatta)**: **two-way** per le sorgenti Google impostate
>   *bidirezionali*: modifica/eliminazione dall'app scrivono su Google, con
>   concorrenza ottimistica (`If-Match`/etag).

## Tipi di sorgente

| Tipo | Come legge | Credenziali |
| --- | --- | --- |
| `ics` | scarica e parsa l'URL iCal segreto | URL cifrato con `ENCRYPTION_KEY` |
| `google_service_account` | `events.list` con il service account | `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY` |
| `google_oauth` | `events.list` con il refresh token dell'operatore | consenso Google, refresh token cifrato |

### Google: tre modalità

- **Calendario condiviso col service account**: basta l'ID del calendario
  (`calendar_id`), `subject_email` vuoto.
- **Workspace con domain-wide delegation**: `subject_email` = email
  dell'operatore, `calendar_id` (es. `primary`).
- **Account personale (OAuth)**: si crea la sorgente `google_oauth`, poi nel
  pannello si preme **Collega Google** e l'operatore autorizza il proprio
  account (scope `calendar.events`, lettura + scrittura). Il refresh token viene
  salvato cifrato.

### Scrittura (bidirezionale)

Una sorgente Google è sempre **leggibile**. Per poter modificare dall'app gli
eventi importati, il pannello **Calendari** espone un selettore di direzione:

- **Solo import** (default): eventi esterni read-only;
- **Bidirezionale**: click su un evento esterno → editor dedicato; salvataggio ed
  eliminazione vengono **propagati a Google**.

Gli eventi ICS restano sempre read-only (nessuna scrittura su feed iCal).

## Cosa serve

1. Per ICS: l'**URL segreto iCal**.
2. Per Google service account: credenziali in `.env` e calendario condiviso o
   delega configurata.
3. Per Google OAuth: `GOOGLE_GMAIL_CLIENT_ID` / `GOOGLE_GMAIL_CLIENT_SECRET` e il
   redirect URI `APP_BASE_URL/api/calendari-sorgente/oauth/callback` registrato
   sul client OAuth.
4. `ENCRYPTION_KEY` (URL ICS e refresh token OAuth).
5. Il worker attivo (`npm run worker` o container Docker).

## Configurazione

In `/calendario`, con un utente **admin**, pulsante **Calendari** → si aggiunge
una sorgente scegliendo il tipo (ICS, Google service account, Google OAuth),
nome, proprietario, colore e i campi specifici. Per OAuth la riga mostra
**Collega Google** finché il consenso non è stato dato.

## Sequenza

1. `scripts/start-worker.ts` avvia `startCalendarioWorker`
   (`lib/calendario-worker.ts`) allo scadere di `CALENDARIO_POLL_INTERVAL_MS`.
2. Per ogni sorgente abilitata legge da `calendari_sorgente` e raccoglie gli
   eventi (`lib/import-calendario.ts`):
   - **ICS**: `parseIcs` (`lib/ics.ts`) espande le ricorrenze e normalizza le
     date in naive Europe/Rome;
   - **Google**: `scaricaEventiGoogle` (`lib/google-calendar-import.ts`) chiama
     `events.list`. Se c'è `sync_token` fa il giro **incrementale** (solo
     modifiche e cancellazioni); altrimenti lo **snapshot** completo con
     `singleEvents=true` e `timeMin/timeMax`.
3. **Snapshot**: upsert di tutti gli eventi con `sync_batch` del giro, poi
   elimina quelli della sorgente non visti. **Delta**: upsert dei cambiati
   dentro la finestra, delete dei cancellati o usciti dalla finestra.
4. `calendari_sorgente.ultimo_sync` / `ultimo_errore` registrano l'esito;
   `sync_token` viene aggiornato a ogni giro Google.
5. `GET /api/calendario` unisce attività interne ed eventi esterni; la UI li
   marca `tipo: "esterno"`.
6. **Modifica (Fase 3)**: per una sorgente bidirezionale il click apre
   `EditorEventoEsterno` → `PATCH/DELETE /api/eventi-esterni/[id]` → scrittura
   su Google (`PATCH`/`DELETE` con `If-Match`) → aggiornamento della riga locale.
   Un `412` di Google diventa `409` "modificato alla fonte, ricarica".

## Punti d'attenzione

> [!warning] Da sapere
> - Gli eventi esterni sono **read-only** tranne quelli di una sorgente Google
>   **bidirezionale**: per quelli si può modificare/eliminare dall'editor.
> - **Non** entrano nella sync Google in uscita: due tabelle separate. Il
>   write-back parte **solo** da un'azione utente, quindi non c'è loop.
> - **Conflitti**: la scrittura usa l'`etag` dell'ultimo import (`If-Match`). Se
>   l'evento è cambiato su Google nel frattempo, il salvataggio risponde `409` e
>   invita a ricaricare invece di sovrascrivere.
> - L'editor non fa drag/resize: si modificano titolo, date, luogo e descrizione
>   dal form. Gli eventi "tutto il giorno" contano solo per data.
> - Gli eventi ICS non sono mai modificabili.
> - La finestra è `[-60, +400]` giorni; fuori da lì gli eventi non compaiono.
> - **Delta Google**: un `syncToken` scaduto (HTTP 410) fa rifare lo snapshot.
>   Se nel delta compare un **master ricorrente modificato** si rifà lo snapshot
>   (il delta non espande le serie) per non lasciare istanze stantie.
> - **Google tutto il giorno**: `end.date` è *esclusiva*, quindi la scadenza
>   salvata è il giorno precedente alle 23:59.
> - La deduplica è per `(sorgente_id, external_event_id)`: lo stesso evento in
>   due calendari diversi resta due volte.
> - Il filtro `sorgente_id` di `/api/calendario` seleziona gli esterni; gli altri
>   filtri valgono solo per le attività interne.
> - URL feed e token OAuth non escono mai dalle API.

## Limiti

- ICS RRULE: DAILY/WEEKLY/MONTHLY/YEARLY con INTERVAL/COUNT/UNTIL/BYDAY/
  BYMONTHDAY, EXDATE e override RECURRENCE-ID. Non gestiti: BYSETPOS, BYMONTH,
  BYWEEKNO.
- La modifica è per singolo evento: la creazione dall'app resta un'attività
  interna; la modifica di una **serie** ricorrente dall'app non è supportata
  (il delta che rileva un master ricorrente rifà lo snapshot).
- Le sorgenti OAuth collegate **prima** della Fase 3 hanno scope di sola
  lettura: vanno ricollegate per abilitare la scrittura.
- Per il service account, il calendario deve avere permesso "Apporta modifiche".

## Dove guardare

- `lib/ics.ts` — parser ICS puro
- `lib/google-calendar-import.ts` — client Google worker-safe (service account,
  OAuth, `events.list` full/delta)
- `lib/import-calendario.ts` — dispatch ICS/Google, snapshot/delta e cleanup
  (usa `turso-client`, non `db`)
- `lib/calendar-oauth.ts` — URL di consenso e scambio codice (PKCE)
- `app/api/calendari-sorgente/[id]/oauth/start` e `.../oauth/callback`
- `lib/calendario-worker.ts`, `scripts/start-worker*.ts`
- `lib/calendari-sorgente.ts`, `lib/eventi-esterni.ts`
- `components/calendario/PannelloSorgenti.tsx`

## Collegamenti

- [[Aree/Calendario|Calendario]]
- [[Integrazioni/Calendari esterni (ICS)|Calendari esterni (ICS)]]
- [[Integrazioni/Google Calendar API (import)|Google Calendar API (import)]]
- [[Flussi/Google Calendar|Google Calendar]] (export, direzione opposta)
- [[Architettura/Runtime e processi|Runtime e processi]]
- [[Modello dati/Tabelle|Tabelle]]
