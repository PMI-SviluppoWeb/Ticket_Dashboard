---
title: Deploy Docker
aliases:
  - Deploy
  - Produzione
tags:
  - operativita
verificato_al_commit: 1f8f323
created: 2026-11-25
---

# Deploy Docker

Stack in produzione: **due container** sulla stessa host —

- `ticket-dashboard`: server Next sulla porta **3001**;
- `ticket-worker`: worker IMAP/Gmail/sync/calendari, nessuna porta esposta.

Entrambi usano la stessa immagine e lo stesso `.env`.

> [!tip] Entrare nel server e cambiare l'env
> Per Proxmox/LXC, nome del container Docker, modifica di
> `/opt/secrets/ticket-dashboard.env`, ricreazione e verifica:
> [[Operatività/Proxmox e container|Proxmox e container]].

## Come avviene

- Push su `main` → GitHub Actions con runner **self-hosted** (container Proxmox).
- Il job ripristina `.env` da `/opt/secrets/ticket-dashboard.env`.
- **Backup pre-deploy**: `docker compose run --rm --no-deps --user root
  ticket-dashboard tsx scripts/backup-turso.ts` scrive in `backups/`; se il
  dump fallisce il deploy si ferma prima di toccare la produzione.
- Gate: `docker build --target check .` esegue typecheck + test; se fallisce, la
  produzione non viene toccata.
- Build e avvio: `docker compose up -d --build --wait --wait-timeout 180`.
  `--wait` attende gli healthcheck di **web e worker**: se il worker non scrive
  il battito, il deploy fallisce invece di sembrare riuscito.
- `clean: false` nel checkout preserva `.env`, `uploads/` e `backups/`.

Workflow: `.github/workflows/deploy.yml`. Le PR e i branch sono coperti da
`.github/workflows/ci.yml` (lint, typecheck, test, build, link docs).

## Dockerfile

Multi-stage:

| Stage | Cosa fa |
| --- | --- |
| `deps` | `npm ci` completo |
| `prod-deps` | `npm ci --omit=dev` per il runtime |
| `check` | typecheck + test (usato dalla CI) |
| `builder` | `next build` |
| `runner` | immagine finale Node 22 Alpine, non-root, `tini` |

Il runner copia anche `lib/` e `scripts/` e installa `tsx@4.23.13` fisso: il
worker ne ha bisogno e Next non lo traccia. `CMD` = solo `next start`; il
worker è un servizio compose con `command` override.

## docker-compose

| Servizio | Ruolo | Dettagli |
| --- | --- | --- |
| `ticket-dashboard` | web | porta `3001:3001`, volumi `uploads/`, `backups/` e `desktop-updates/`, 1 GB / 1.5 CPU |
| `worker` | email/sync/calendari | stesso image, `WEBHOOK_URL=http://ticket-dashboard:3001/...`, 512 MB / 1 CPU |
| `uptime-kuma` | monitoraggio opzionale (`profile monitoring`) | UI su `3002` |

> [!note] Backup manuale
> Non c'è un servizio `backup`: si riusa l'immagine web con
> `docker compose run --rm --no-deps --user root ticket-dashboard tsx scripts/backup-turso.ts`.
> `--user root` è necessario perché `backups/` è dell'host; `--no-deps` non
> avvia il web. Dettagli in [[Operatività/Backup e ripristino|Backup e ripristino]].

Healthcheck:

- web: `GET /api/health?scope=web` (solo DB: un worker fermo non fa restartare
  il web);
- worker: `tsx scripts/health-worker.ts` (legge il battito, non lo riscrive).

Log: rotazione 10 MB × 3 su entrambi i servizi.

> [!warning] `uploads/` è un volume
> Se non è montato, gli allegati spariscono a ogni rebuild. È il primo punto da
> controllare in caso di file mancanti. È montato anche `backups/` per i dump.
> Il container web gira come utente `app` (uid 100, gid 101): il workflow di
> deploy esegue `chown -R 100:101 uploads` prima della build. Senza quel passo
> gli allegati in ingresso e gli upload degli operatori falliscono con `EACCES`.

> [!note] `desktop-updates/` è il feed auto-update
> Il workflow **Desktop Windows** copia qui installer e `latest.yml`; la route
> `/api/desktop/updates` li serve ai client. È un volume, quindi i file
> sopravvivono ai rebuild e un nuovo rilascio desktop non richiede un redeploy
> web. Vedi [[Operatività/App desktop (Electron)|App desktop (Electron)]].

## Variabili in produzione

Obbligatorie: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `JWT_SECRET`,
`WEBHOOK_SECRET`, `ENCRYPTION_KEY`. Senza `WEBHOOK_SECRET` il webhook risponde
`503` e nessuna email diventa ticket. Il secret deve essere identico per app e
worker (stesso `.env`).

Elenco completo: [[Riferimenti/Variabili ambiente|Variabili ambiente]].
Modello: `.env.docker.example`.

### Email automatiche al cliente

Le email automatiche (conferme, presa in carico, risoluzione, chiusura,
riaperture) sono attive per default. Se in `/opt/secrets/ticket-dashboard.env`
esiste `EMAIL_AUTOMATICHE_DISATTIVATE=true`, vengono saltate. Per riattivarle:

```bash
sudo nano /opt/secrets/ticket-dashboard.env   # rimuovi la riga (o metti false)
sudo cp /opt/secrets/ticket-dashboard.env "$PROJECT_DIR/.env"
cd "$PROJECT_DIR" && sudo docker compose up -d
```

Verifica: cambia stato a un ticket di prova con email valida → deve comparire
una riga in `email_log` e il pulsante "Segui l'avanzamento" con link
`APP_BASE_URL/traccia/<token>`. Vedi
[[Flussi/Tracciamento ticket e email al cliente|Tracciamento ticket e email al cliente]].

### Escalation ticket prioritari

Il worker notifica l'operatore quando un ticket `IN_CORSO` prioritario è vicino
o oltre la scadenza di risoluzione SLA. Opzionali:

```env
# ESCALATION_PRIORITA=ALTA
# ESCALATION_POLL_INTERVAL_MS=900000
# ESCALATION_RIPETI_ORE=12
```

La soglia vera (minuti di risoluzione per priorità) si configura in
**Admin → SLA**. Dettagli in [[Flussi/Escalation ticket prioritari|Escalation ticket prioritari]].

## Comandi utili

```powershell
docker compose config                 # valida il compose
docker compose up -d --build          # build + avvio
docker compose ps                     # stato/health dei due servizi
docker compose logs -f ticket-dashboard
docker compose logs -f worker
curl http://127.0.0.1:3001/api/health # web + worker (503 se uno e' giu')
docker compose run --rm --no-deps --user root \
  ticket-dashboard tsx scripts/backup-turso.ts   # backup manuale
docker stats                          # RAM/CPU
```

Test dopo il deploy:

- `docker compose ps`: entrambi `healthy`;
- `GET /api/health`: `ok: true`, `worker.stato: "ok"`;
- login e dashboard su `http://<host>:3001`;
- log worker senza errori;
- email di test → ticket in `/inbox`;
- allegato → file in `uploads/`.

> [!warning] Disco pieno sul runner Proxmox
> Se il job fallisce in "Verifiche statiche" con `No space left on device`,
> l'immagine non viene ricostruita e la produzione resta sul codice vecchio:
> vedi [[Operatività/Disco pieno e deploy bloccato|Disco pieno e deploy bloccato]].

## Aggiornare

1. Push su `main` (la CI fa backup + check + deploy), oppure sul server:
   `git pull && docker compose up -d --build`.
2. Verificare `docker compose ps` e `/api/health`.
3. Se ci sono migrazioni dati, il backup pre-deploy è automatico; per un backup
   completo (anche `uploads/`) usare [[Operatività/Backup e ripristino|Backup e ripristino]].

## Collegamenti

- `DEPLOY.md` nel repository (guida dettagliata)
- [[Architettura/Runtime e processi|Runtime e processi]]
- [[Operatività/Monitoraggio e health|Monitoraggio e health]]
- [[Operatività/Backup e ripristino|Backup e ripristino]]
- [[Operatività/App desktop (Electron)|App desktop (Electron)]]
- [[Operatività/Troubleshooting|Troubleshooting]]
