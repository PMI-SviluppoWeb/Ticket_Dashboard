---
title: Google Calendar API (import)
aliases:
  - Google Calendar import
  - Service account calendario
  - Domain-wide delegation calendario
tags:
  - integrazione
  - calendario
verificato_al_commit: 7bf03a3
created: 2026-12-01
---

# Google Calendar API (import)

Import dei calendari Google tramite lo stesso service account già usato per
l'export: la lettura è sempre attiva, la scrittura è opzionale per sorgente. Due
modalità di lettura, scelte per singola sorgente:

1. **Condivisione** — il calendario è condiviso con l'email del service account
   con permesso di lettura. Si indica solo `calendar_id` (es. l'ID del calendario
   commerciale).
2. **Domain-wide delegation (Workspace)** — il service account impersona un
   utente (`subject_email`) e legge il suo calendario (es. `primary`).

> [!info] Import + (opzionale) scrittura
> L'import è sempre attivo. La **scrittura** (Fase 3) si abilita per singola
> sorgente impostando `direzione = bidirezionale`: da lì l'editor degli eventi
> esterni propaga modifiche ed eliminazioni a Google. Per i provider non-Google
> resta valido il feed ICS: [[Integrazioni/Calendari esterni (ICS)|Calendari esterni (ICS)]].

## Credenziali

Le stesse dell'export, in `.env`:

- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_PRIVATE_KEY` (PEM su una riga, con `\n`)

Scope usati da `lib/google-calendar-import.ts`:
`calendar.events` e `calendar.calendarlist.readonly`. Per la delegation, l'admin
Workspace li deve autorizzare per il **client ID** del service account. Per la
scrittura serve il permesso "Apporta modifiche" sul calendario condiviso.

Per OAuth lo scope richiesto al consenso è `calendar.events` (lettura e
scrittura). Le sorgenti collegate prima della Fase 3 con il solo
`calendar.readonly` vanno ricollegate per poter scrivere.

## Modalità condivisione (nessuna delega)

1. In Google Calendar, condividi il calendario con l'email del service account
   (permesso "Visualizza tutti i dettagli eventi" o superiore).
2. In `/calendario` → **Calendari** → Tipo *Google Calendar (service account)*,
   inserisci l'ID del calendario e lascia vuoto "Impersona utente".

## Modalità delega (Workspace)

1. In Google Cloud Console, service account → **abilitare la delega a livello di
   dominio** (non basta creare l'account).
2. Recupera il **client ID** del service account.
3. In Google Workspace Admin → Sicurezza → Controllo API → *Delega a livello di
   dominio*: aggiungi il client ID con gli scope `calendar.events` e
   `calendar.calendarlist.readonly`.
4. In `/calendario` → **Calendari** → Tipo *Google Calendar*, `calendar_id` =
   `primary` (o l'email del calendario), `subject_email` = email dell'operatore.

## Modalità OAuth (account personali)

Per le caselle Gmail personali, non raggiungibili dal service account:

1. Registra il redirect URI
   `APP_BASE_URL/api/calendari-sorgente/oauth/callback` sul client OAuth
   (`GOOGLE_GMAIL_CLIENT_ID`), come per `/api/gmail/callback`.
2. In `/calendario` → **Calendari** → crea una sorgente **Google OAuth** con
   `calendar_id` = `primary` (o l'id del calendario) e proprietario.
3. Nella riga premi **Collega Google** e autorizza l'account; il refresh token
   viene salvato cifrato e la riga passa a "Collegato".

Lo scope richiesto è `calendar.readonly` (sola lettura). Per la Fase 3 andrà
portato a `calendar.events`, con ri-autorizzazione.

## Scrittura (Fase 3)

Con `direzione = bidirezionale`, gli eventi esterni sono modificabili
dall'app:

- `PATCH /api/eventi-esterni/[id]` → `PATCH` dell'evento su Google;
- `DELETE /api/eventi-esterni/[id]` → `DELETE` su Google;
- entrambi usano `If-Match: <etag>` dell'ultimo import. Google risponde `412` se
  l'evento è cambiato nel frattempo → l'API risponde `409`.
- Eventi tutto il giorno: si inviano `start.date`/`end.date` (end **esclusiva**);
  eventi a orario: `dateTime` + `timeZone` della sorgente.
- Le sorgenti ICS non sono scrivibili.

## Note tecniche

- Client dedicato `lib/google-calendar-import.ts` (senza `server-only`) perché
  gira anche nel worker; riusa gli stessi env dell'export ma ha una cache token
  **per soggetto** (i token impersonati non sono intercambiabili).
- `events.list` usa `singleEvents=true`, `timeMin`/`timeMax` (finestra
  `[-60, +400]` giorni) e paginazione per lo **snapshot**. Ogni istanza ha un
  `id` stabile usato come `external_event_id`; le serie conservano
  `recurringEventId` in `serie_id`.
- **Delta incrementale**: se `calendari_sorgente.sync_token` è valorizzato si
  chiama `events.list` con `syncToken` + `showDeleted=true` e si applicano solo
  le modifiche. HTTP 410 → token azzerato e snapshot. Se nel delta arriva un
  master ricorrente modificato (`recurrence`) si rifà lo snapshot, perché il
  delta non espande le serie.
- Il client OAuth (`lib/google-calendar-import.ts`) scambia il refresh token con
  `GOOGLE_GMAIL_CLIENT_ID/SECRET`; access token in cache per processo.

## Collegamenti

- [[Flussi/Import calendari|Import calendari]]
- [[Aree/Calendario|Calendario]]
- [[Integrazioni/Calendari esterni (ICS)|Calendari esterni (ICS)]]
- [[Riferimenti/Variabili ambiente|Variabili ambiente]]
