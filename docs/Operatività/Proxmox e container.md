---
title: Proxmox e container
aliases:
  - Proxmox
  - Docker in Proxmox
  - Entrare nel container
  - Configurare env nel container
tags:
  - operativita
  - docker
  - proxmox
verificato_al_commit: 756d748
created: 2026-11-30
---

# Proxmox e container

Procedura per entrare nel **container LXC Proxmox**, trovare il **container Docker** dell'app e modificare le variabili d'ambiente in modo persistente.

> [!info] Nel nostro ambiente
> - LXC Proxmox: **`ticket-stack`**
> - Container Docker attesi: **`ticket-dashboard`** (web) e **`ticket-worker`** (worker) — verificare sempre con `docker ps`
> - Cartella compose (esempio reale): `/opt/actions-runner/app/_work/Ticket_Dashboard/Ticket_Dashboard`
> - Sorgente delle env: **`/opt/secrets/ticket-dashboard.env`**

## 1. Entrare nel LXC

Se sei già nella shell del LXC `ticket-stack`, salta al punto 2.

Se sei sull'host Proxmox:

```bash
pct list
pct enter <VMID>
```

In alternativa, senza aprire una shell interattiva:

```bash
pct exec <VMID> -- bash
```

## 2. Trovare il container Docker

```bash
docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
```

Cerca quello con la porta `3001`:

```bash
docker ps --format '{{.Names}}\t{{.Ports}}' | grep 3001
```

Se `docker` non esiste in quel LXC, Docker non è lì: verifica su un altro LXC o sull'host.

## 3. Trovare la cartella del compose

```bash
docker inspect ticket-dashboard \
  --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}'
```

Nel nostro caso restituisce:

```text
/opt/actions-runner/app/_work/Ticket_Dashboard/Ticket_Dashboard
```

Da qui in poi:

```bash
PROJECT_DIR=$(docker inspect ticket-dashboard \
  --format '{{index .Config.Labels "com.docker.compose.project.working_dir"}}')
cd "$PROJECT_DIR"
```

## 4. Entrare nel container (solo ispezione)

```bash
docker exec -it ticket-dashboard sh
```

Il container è Alpine: usa `sh`, non `bash`. Gira come utente non-root `app`.

Dentro puoi vedere:

```bash
id
ls /app
ps -ef | grep -E 'tsx|next'
```

> [!warning] Non modificare l'env dentro il container
> `docker exec` e l'aggiunta di variabili nella shell **non cambiano** i processi web/worker già avviati. Le env vengono lette da Docker alla creazione dei container.

## 5. Modificare le variabili d'ambiente

La fonte di verità è:

```text
/opt/secrets/ticket-dashboard.env
```

Procedura completa:

```bash
# 1. modifica la fonte
sudo nano /opt/secrets/ticket-dashboard.env

# 2. porta la copia nel workspace del compose
sudo cp /opt/secrets/ticket-dashboard.env "$PROJECT_DIR/.env"

# 3. ricrea i container (restart NON ricarica l'env)
cd "$PROJECT_DIR"
sudo docker compose up -d --force-recreate ticket-dashboard worker
sudo docker compose ps
```

> [!important] `docker compose restart` non basta
> L'env viene applicato alla **creazione** del container. Dopo aver cambiato `.env` serve `up -d`/`--force-recreate`.

> [!note] Perché copiare il file
> Il workflow GitHub copia `/opt/secrets/ticket-dashboard.env` in `.env` a ogni deploy. Se modifichi solo il file in `/opt/secrets` e lanci `docker compose up` senza copiarlo, il compose usa la vecchia `.env` del workspace.

In alternativa, dopo aver modificato `/opt/secrets`, puoi lanciare manualmente il workflow **Deploy su container Proxmox** da GitHub Actions: copia il file e ricrea il container.

## 6. Verificare le env senza stampare le password

```bash
docker exec ticket-dashboard sh -c 'for v in ARCA_WEB_BASE_URL ARCA_API_BASE_URL ARCA_WEB_USER ARCA_WEB_PASSWORD; do eval "test -n \"\$$v\"" && echo "$v=ok" || echo "$v=MISSING"; done'
```

Oppure una singola variabile:

```bash
docker exec ticket-dashboard sh -c 'test -n "$NOME_VARIABILE" && echo "ok" || echo "manca"'
```

Per l'elenco completo, mascherando i valori:

```bash
docker inspect ticket-dashboard \
  --format '{{range .Config.Env}}{{println .}}{{end}}' \
  | grep '^ARCA_' \
  | sed 's/=.*/=<impostata>/'
```

> [!warning] Non stampare `.Config.Env` senza filtro
> Contiene anche tutte le altre password (SMTP, database, chiavi AI).

## 7. Log e processi

```bash
# log in tempo reale
docker compose logs -f ticket-dashboard
docker compose logs -f worker

# ultime 3 ore, filtrate (worker)
docker compose logs --since 3h worker \
  | grep -Ei 'IMAP|Gmail|Arca|calendari|webhook|Errore|High water'

# stato e risorse
docker compose ps
docker stats
curl -s http://127.0.0.1:3001/api/health

# processi: web e worker sono container separati
docker exec ticket-dashboard ps -ef | grep next
docker exec ticket-worker ps -ef | grep -E 'tsx|start-worker'
```

> [!note] Heartbeat del worker
> Il worker scrive un battito in `worker_heartbeat` ogni 30 s. `GET
> /api/health` riporta `worker.stato`: se è `vecchio` (oltre 120 s) il loop è
> fermo o il processo è morto. Dettagli in
> [[Operatività/Monitoraggio e health|Monitoraggio e health]].

> [!warning] Healthcheck e worker
> Il web ha healthcheck `scope=web` (solo DB); il worker ha un healthcheck
> separato sul battito. `docker compose ps` mostra lo stato di entrambi: se il
> worker è `unhealthy` le email non arrivano anche se il web è `healthy`.

## 8. Riavviare correttamente

```bash
# ricreare dopo una modifica env
docker compose up -d --force-recreate ticket-dashboard worker

# riavvio semplice (NON ricarica env)
docker compose restart ticket-dashboard worker

# fermare e riavviare
docker compose down
docker compose up -d --build
```

## 9. Configurazione Arca

Le variabili necessarie (API pubblica Arca):

```env
ARCA_API_BASE_URL=http://srv2022/PMISOFTWARE/api
ARCA_API_KEY=••••••••
# ARCA_RAPPORTINO_PREZZO=80
ARCA_WEB_TIMEOUT_MS=30000
```

- `ARCA_API_BASE_URL` è la base della **API pubblica**, con `/api` finale.
- `ARCA_API_KEY` deve avere i permessi di scrittura su `dbo_DOTes`/`dbo_DORig` e
  di lettura su `dbo_DOTes_Defaults`/`dbo_dorig_defaults`.
- `ARCA_WEB_*` (utente web, password, `CreateDocEng`) **non servono più** per i
  rapportini: restano solo come percorso legacy.
- Dettagli e payload: [[Integrazioni/Arca - Rapportini|Arca - Rapportini]].

Verifica che l'app abbia caricato la configurazione:

```bash
docker exec ticket-dashboard tsx scripts/arca-rapportino-dry-run.ts RAP-953978
docker exec ticket-dashboard node -e 'fetch(process.env.ARCA_API_BASE_URL+"/dbo_CF?$top=1",{headers:{"X-Api-Key":process.env.ARCA_API_KEY}}).then(async r=>console.log(r.status,(await r.text()).slice(0,120))).catch(e=>console.log("ERR",e.message))'
```

Se il dry-run dice `Cliente senza codice Arca (cd_cf)`, il problema è l'anagrafica.

Se compare `Arca non ha risposto entro … ms`, misura la latenza dal container:

```bash
docker exec ticket-dashboard sh -c \
  "time wget -q -S -O /dev/null http://srv2022/PMISOFTWARE/api 2>&1 | head"
```

Se supera i 12s, alza `ARCA_WEB_TIMEOUT_MS` (default 30000, max 60000) e ricrea
il container con la procedura del punto 5.

## 10. Problemi frequenti

| Sintomo | Causa | Soluzione |
| --- | --- | --- |
| `docker: command not found` | sei nel LXC sbagliato | `pct list` / verifica l'host Docker |
| `No such container: ticket-dashboard` | nome diverso o LXC sbagliato | `docker ps -a` e usa il nome reale |
| Env modificate ma l'app non cambia | container non ricreato | `docker compose up -d --force-recreate` |
| Env presenti ma Arca “da configurare” | mancano `ARCA_API_BASE_URL`/`ARCA_API_KEY` | impostare base API e chiave |
| `localhost` non raggiunge Arca | dentro il container `localhost` è il container | usare host/IP o `host.docker.internal` |
| Worker non processa email | worker morto, UID fallito, UIDVALIDITY cambiata, email fuori INBOX, cursore oltre il massimo | [[Operatività/Recuperare email non importate\|Recuperare email non importate]] |
| `403/401` su ArcaWeb | utente/password o `LicF_Web_Documenti` | verificare utente e licenza |
| `Arca non ha risposto entro … ms` | ArcaWeb lento (>12s) o path errato | misurare la latenza dal container; alzare `ARCA_WEB_TIMEOUT_MS` e ricreare |

## 11. Checklist cambio env

1. Modifica `/opt/secrets/ticket-dashboard.env`.
2. Copia in `$PROJECT_DIR/.env`.
3. `docker compose up -d --force-recreate ticket-dashboard`.
4. Verifica le variabili con `test -n`.
5. Controlla i log: `docker compose logs --since 5m`.
6. Apri l'app e verifica il comportamento atteso.
7. Se il problema persiste, distingui tra **env mancante**, **codice vecchio** (deploy GitHub) e **stato salvato nel DB** (es. badge Arca storico).

## Collegamenti

- [[Operatività/Deploy Docker|Deploy Docker]]
- [[Operatività/Troubleshooting|Troubleshooting]]
- [[Integrazioni/Arca - Rapportini|Arca - Rapportini]]
- [[Architettura/Runtime e processi|Runtime e processi]]
