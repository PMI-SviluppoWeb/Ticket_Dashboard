---
title: Runtime e processi
aliases:
  - Worker
  - Deploy runtime
tags:
  - architettura
  - runtime
verificato_al_commit: c6b092c
created: 2026-11-25
---

# Runtime e processi

L'app ha **due processi da tenere vivi**: il server Next (web) e il worker che
legge le email, sincronizza i clienti, importa i calendari esterni e controlla
le escalation dei ticket prioritari.

In produzione sono **due container separati** (`ticket-dashboard` e
`ticket-worker`) costruiti dalla stessa immagine. Prima erano nello stesso
container: se il worker moriva, il container restava "up" e le email smettevano
di entrare senza che nessuno se ne accorgesse.

## In locale

```powershell
npm install
npm run dev      # terminale 1: Next su http://localhost:3001
npm run worker   # terminale 2: IMAP + Gmail + sync clienti + calendari
```

`npm run worker` = `tsx scripts/start-worker.ts`; carica `.env.local` e `.env`,
stampa una diagnostica delle integrazioni e avvia in parallelo:

| Worker | Cosa fa | Intervallo |
| --- | --- | --- |
| IMAP | legge le caselle `tipo=imap`, manda al webhook | Admin → Email (default 5 min; env fallback) |
| Gmail | legge le caselle `tipo=gmail` via API OAuth | Admin → Email (default 5 min; env fallback) |
| Sync clienti | aggiorna l'anagrafica da Arca | Admin → Email (default 6 h; env fallback) |
| Calendari | importa i calendari esterni (feed ICS e Google API) | Admin → Email (default 15 min; env fallback) |
| Escalation | notifica l'operatore per i ticket `IN_CORSO` prioritari vicini/oltre SLA | Admin → Email (default 15 min; env fallback) |

Gli intervalli sono dinamici (`lib/worker-intervals.ts`, chiave
`impostazioni.worker_polling`): una modifica dal pannello si applica entro ~1
minuto senza riavviare il worker. Le env `*_POLL_INTERVAL_MS` restano solo come
fallback.

I due worker email usano un cursore persistente (UID IMAP / epoch Gmail) e un
backoff esponenziale; un errore su una casella non ferma le altre.

## In produzione (Docker)

- `Dockerfile` multi-stage su Node 22 Alpine:
  `deps` → `prod-deps` → `check` (typecheck + test) → `builder` → `runner`.
- Il container gira **non-root** (`app`), con `tini` come entrypoint.
- `CMD` del runner = **solo** `next start -p 3001 -H 0.0.0.0`.
- `docker-compose.yml` definisce:
  - `ticket-dashboard`: web, porta `3001`, volumi `uploads/` e `backups/`,
    healthcheck su `/api/health?scope=web`;
  - `worker`: stesso image, `command: tsx scripts/start-worker-docker.ts`,
    `WEBHOOK_URL=http://ticket-dashboard:3001/api/hooks/email`, healthcheck
    `tsx scripts/health-worker.ts`.
- Il worker scrive un **battito ogni 30 s** nella tabella `worker_heartbeat`;
  oltre 120 s senza battito `/api/health` risponde `503`. Dettagli in
  [[Operatività/Monitoraggio e health|Monitoraggio e health]].
- Il worker Docker usa `scripts/start-worker-docker.ts` (niente dotenv: le env
  arrivano dal container).

> [!warning] Dipendenze del worker
> `imapflow`, `postal-mime`, `nodemailer` non sono importati dal server Next,
> quindi Next non li traccia. Il Dockerfile copia le dipendenze di produzione
> complete e la cartella `lib/` per farli funzionare.

## Webhook email

Il worker non scrive nel DB: fa una `POST` a `/api/hooks/email` con header
`x-webhook-secret`.

- In locale: `http://127.0.0.1:3001/api/hooks/email`.
- In Docker: `http://ticket-dashboard:3001/api/hooks/email` (nome del servizio
  compose; dentro il container worker `127.0.0.1` **non** è il web).

La route (`app/api/hooks/email/route.ts`) fa deduplica, triage e crea o
aggancia il ticket. Dettagli in [[Flussi/Email a ticket|Email a ticket]].

> [!warning] `WEBHOOK_SECRET`
> In produzione è obbligatorio: senza, il webhook risponde `503` e nessuna
> email diventa ticket. Deve essere identico per app e worker (stesso `.env`).

## Variabili

Elenco completo e aggiornato: [[Riferimenti/Variabili ambiente|Variabili ambiente]].
Le più importanti per il runtime: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`,
`JWT_SECRET`, `WEBHOOK_SECRET`, `ENCRYPTION_KEY`, `SMTP_*`, `IMAP_*`,
`GMAIL_*`, `GOOGLE_*`, `OPENROUTER_API_KEY` / `HERMES_*`, `ESCALATION_*`.

## Collegamenti

- [[Operatività/Setup locale|Setup locale]] · [[Operatività/Deploy Docker|Deploy Docker]]
- [[Operatività/Monitoraggio e health|Monitoraggio e health]]
- [[Flussi/Email a ticket|Email a ticket]] · [[Flussi/Sync clienti|Sync clienti]]
- [[Flussi/Import calendari|Import calendari]]
- [[Flussi/Escalation ticket prioritari|Escalation ticket prioritari]]
- [[Riferimenti/Script e worker|Script e worker]]
