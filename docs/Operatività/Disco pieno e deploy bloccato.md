---
title: Disco pieno e deploy bloccato
aliases:
  - No space left on device
  - Deploy fallito runner
tags:
  - operativita
  - deploy
  - docker
verificato_al_commit: 53af484
created: 2026-12-21
---

# Disco pieno e deploy bloccato

Incidente del **21/12/2026** sul LXC Proxmox **108 `ticket-stack`**: il job
GitHub Actions **Deploy su container Proxmox** è fallito e la produzione è
rimasta sul codice vecchio.

## Sintomo

- Push su `main` (`53af484 fix ticket page`) arriva sul runner self-hosted.
- Il job parte alle ~10:26 italiane (09:26 UTC) e fallisce alle ~10:27
  (09:27 UTC) nello step **Verifiche statiche (typecheck + test)** con:

```text
System.IO.IOException: No space left on device
'/opt/actions-runner/app/_diag/pages/...log'
```

- Il workflow non arriva mai a **Build e avvio**: l'immagine Docker resta
  quella del **16/12/2026** e il container viene solo riavviato/resta healthy
  sulla vecchia immagine.
- Attenzione: `docker compose restart` o un riavvio del container **non**
  ricostruisce l'immagine con il nuovo codice.

## Diagnosi

Dal LXC `ticket-stack` (`pct enter 108`):

```bash
df -h /
docker system df
docker image inspect ticket_dashboard-ticket-dashboard --format '{{.Created}}'
systemctl status actions.runner.PMI-SviluppoWeb-Ticket_Dashboard.ticket-stack-app.service
```

Valori trovati il 21/12/2026:

| Voce | Valore |
| --- | --- |
| Disco `/` | 32G totali, 30G usati, ~433M liberi, **99%** |
| `/var/lib/containerd` | ~22G |
| Immagini Docker | 14 GB totali, ~9 GB reclaimable |
| Build cache | 12,7 GB, ~3,8 GB reclaimable |
| Backup Turso | 532 MB (38 dump) |

Il workspace del runner era correttamente a `53af484`; il blocco era lo spazio
disco, non GitHub né il checkout.

## Sblocco

### 1. Liberare spazio (nel LXC 108)

```bash
docker image prune -a -f
docker builder prune -f
# se ancora insufficiente:
# docker builder prune -a -f

df -h /
```

Non usare `--volumes`: i volumi non c'entrano e non vanno rimossi. Se serve
altro spazio, rimuovere i dump vecchi in
`/opt/actions-runner/app/_work/Ticket_Dashboard/Ticket_Dashboard/backups`
(il workflow cancella solo quelli più vecchi di 14 giorni).

### 2. Rilanciare il deploy

**Da GitHub**: Actions → **Deploy su container Proxmox** → **Run workflow** su
`main` (dopo aver liberato spazio).

**Oppure a mano nel LXC**:

```bash
cd /opt/actions-runner/app/_work/Ticket_Dashboard/Ticket_Dashboard

# Verificare di essere già al commit di origin/main desiderato:
git log -1 --oneline
```

> [!warning] `git pull` manuale sul server
> Il remote HTTPS del workspace non ha credenziali interattive: in una shell
> non interattiva `git fetch`/`git pull` può chiedere username e fallire. Il
> workspace viene aggiornato in modo affidabile dal job GitHub (checkout con
> token). Se il job non è disponibile e il workspace non è al commit giusto,
> configurare un token/credential helper o copiare il commit manualmente.

```bash
cp /opt/secrets/ticket-dashboard.env .env
chown -R 100:101 uploads

mkdir -p backups
docker compose run --rm --no-deps --user root \
  ticket-dashboard tsx scripts/backup-turso.ts

docker build --target check .
docker compose up -d --build --wait --wait-timeout 180
docker compose ps
```

### 3. Verificare il nuovo codice

```bash
docker image inspect ticket_dashboard-ticket-dashboard --format 'created={{.Created}}'
docker inspect ticket-dashboard --format 'image={{.Image}} started={{.State.StartedAt}}'
curl -s http://127.0.0.1:3001/api/health
docker compose logs --since 5m ticket-dashboard
docker compose logs --since 5m worker
```

L'immagine deve avere `Created` successivo al deploy. Se resta la data
vecchia, il build non è stato eseguito: `restart` da solo non basta, serve
`up -d --build`.

## Esito intervento del 21/12/2026

- Recuperati ~8,99 GB con `docker image prune -a -f` e ~6,32 GB con
  `docker builder prune -f`.
- Disco tornato da 99% a ~51% (poi ~62% dopo la nuova build, ~12 GB liberi).
- Backup pre-deploy creato, `docker build --target check .` superato (typecheck
  + 153 test), nuova immagine costruita e container `ticket-dashboard` /
  `ticket-worker` ricreati con `up -d --build --wait`.
- Nuova immagine: `2026-12-21T10:43:49Z`; entrambi i container `healthy`;
  `/api/health` → `{"ok":true,"db":"ok","worker":{"stato":"ok"}}`.

## Prevenzione

- Controllare periodicamente `docker system df` e `df -h /` sul LXC 108.
- Valutare un prune automatico prima della build nel workflow o un disco più
  capiente: il disco da 32G arriva facilmente al 99% con immagini + build cache
  + backup.
- Tenere i backup Turso più recenti, ma con retention più corta (es. 7 giorni).

## Collegamenti

- [[Operatività/Deploy Docker|Deploy Docker]]
- [[Operatività/Proxmox e container|Proxmox e container]]
- [[Operatività/Troubleshooting|Troubleshooting]]
