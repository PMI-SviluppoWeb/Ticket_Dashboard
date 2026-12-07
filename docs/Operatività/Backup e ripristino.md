---
title: Backup e ripristino
aliases:
  - Backup
  - Ripristino
tags:
  - operativita
verificato_al_commit: 756d748
created: 2026-11-25
---

# Backup e ripristino

## Automatici in produzione

Due livelli, entrambi con retention **14 giorni**:

1. **Pre-deploy** (dentro `.github/workflows/deploy.yml`): prima del build esegue
   il dump del DB con `docker compose run --rm --no-deps --user root
   ticket-dashboard tsx scripts/backup-turso.ts` e scrive in `backups/`. Se il
   dump fallisce il deploy si ferma.
2. **Giornaliero sul host** (systemd, ore 02:30): `scripts/backup-host.sh`
   esegue il dump del DB **e** archivia `uploads/` in
   `backups/uploads-<data>.tar.gz`.

Installazione del timer (una volta, sul server):

```bash
sudo cp deploy/systemd/ticket-backup.service /etc/systemd/system/
sudo cp deploy/systemd/ticket-backup.timer   /etc/systemd/system/
# Adattare WorkingDirectory nel .service al percorso reale del compose
sudo systemctl daemon-reload
sudo systemctl enable --now ticket-backup.timer
systemctl list-timers ticket-backup.timer
journalctl -u ticket-backup.service -n 50
```

> [!warning] Percorso nel service
> `deploy/systemd/ticket-backup.service` contiene il percorso del compose del
> runner (`/opt/actions-runner/app/_work/Ticket_Dashboard/Ticket_Dashboard`).
> Verificarlo con `pwd` sul server prima di abilitare il timer.

> [!note] Perché `--user root`
> `backups/` è una directory dell'host: l'utente `app` del container (non-root)
> non può crearvi file anche se il volume è montato. Il dump gira quindi come
> root nel container one-shot; `--no-deps` evita di avviare il web.

## Manuale

```powershell
npm run backup-db
```

`scripts/backup-turso.ts` produce un file SQL autonomo (schema + dati) in
`backups/turso-<data>.sql`.

- È di **sola lettura**: non scrive mai sul database.
- Richiede `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN` (le stesse dell'app).
- `backups/` è in `.gitignore`: il file resta in locale.

Dal server, con compose già avviato:

```bash
# solo DB (riusa l'immagine web, nessun servizio dedicato)
docker compose run --rm --no-deps --user root \
  ticket-dashboard tsx scripts/backup-turso.ts

# DB + uploads + retention 14 giorni
sh scripts/backup-host.sh
```

## Ripristino

Con il Turso CLI:

```powershell
turso db shell <database> < backups/<file>.sql
```

Il file è SQL standard: si può anche aprire con un client SQLite.

> [!warning] Il ripristino sovrascrive
> È un'operazione distruttiva: verificare il file e, se possibile, provare su un
> database di test prima della produzione.

### Prova di ripristino

Almeno una volta al trimestre: scaricare l'ultimo `turso-*.sql`, ripristinarlo
su un database Turso di prova, verificare `tickets`, `operatori` e
`rapportini`, poi eliminare il DB di prova. Un backup mai provato non è un
backup.

## Cosa non è coperto

- **Copia offsite**: `backups/` vive sul server; va replicato altrove (NAS,
  object storage) per coprire guasti del server. La retention locale non basta.
- **`.env`**: i segreti stanno fuori dal repository; conservarli in un gestore
  di segreti.
- **Google Calendar**: gli eventi remoti si possono ricreare con la
  riconciliazione, ma non sono nel backup.

## Vecchio SQLite

`data/tickets.db.backup-pre-turso` è il residuo della migrazione a Turso. Non è
la fonte attuale: serve solo come archivio storico.

## Collegamenti

- [[Operatività/Deploy Docker|Deploy Docker]] · [[Operatività/Troubleshooting|Troubleshooting]]
- [[Operatività/Monitoraggio e health|Monitoraggio e health]]
- [[Architettura/Pattern dati e API|Pattern dati e API]]
