---
title: Monitoraggio e health
aliases:
  - Health
  - Uptime Kuma
  - Battito worker
tags:
  - operativita
  - monitoraggio
verificato_al_commit: 756d748
created: 2026-12-07
---

# Monitoraggio e health

## Endpoint `/api/health`

Pubblico (nessun dato sensibile), pensato per Docker e per un monitor esterno.

| Richiesta | Controlla | Uso |
| --- | --- | --- |
| `GET /api/health` | database **e** worker | monitoraggio completo |
| `GET /api/health?scope=web` | solo database | healthcheck del container web |

Risposta `200` se tutto ciò che è controllato è ok, altrimenti `503`.

```json
{
  "ok": true,
  "db": "ok",
  "worker": { "stato": "ok", "eta_secondi": 12, "errore": null },
  "timestamp": "2026-12-07T10:00:00.000Z"
}
```

| `worker.stato` | Significato |
| --- | --- |
| `ok` | battito fresco (≤ 120 s) |
| `assente` | nessuna riga in `worker_heartbeat` (primo avvio o worker mai partito) |
| `vecchio` | ultimo battito oltre 120 s: loop fermo o processo morto |
| `invalido` | data illeggibile o orologio troppo avanti/indietro |

> [!warning] Perché `scope=web`
> Se l'healthcheck del web usasse il controllo completo, un worker fermo
> renderebbe **unhealthy** il web e Docker lo riavvierebbe in loop. Il worker ha
> il suo healthcheck separato.

## Come funziona il battito

- Tabella `worker_heartbeat(nome PK, ultimo_battito, dettagli)`.
- `lib/worker-heartbeat.ts` scrive subito e poi ogni **30 s** (`HEARTBEAT_INTERVAL_MS`).
- Soglia di validità **120 s** (`HEARTBEAT_MAX_ETA_MS`, 4 intervalli persi).
- La tabella viene creata dal worker stesso al primo battito: non dipende
  dall'init dello schema del web.
- `scripts/health-worker.ts` **legge** il battito e esce `1` se non è fresco:
  è l'healthcheck del container `worker`.

## Uptime Kuma (opzionale)

Profilo compose `monitoring`:

```bash
docker compose --profile monitoring up -d uptime-kuma
```

- UI: `http://<server>:3002` (primo accesso: creare l'admin).
- Monitor da creare: tipo **HTTP(s)**, URL
  `http://ticket-dashboard:3001/api/health`, intervallo 60 s, stato accettato
  `200`.
- Notifica: email/webhook/Telegram in base ai canali disponibili.
- Dati in `uptime-kuma/` (gitignored). Backup: includere la cartella o
  esportare la configurazione.

> [!danger] Non esporre Uptime Kuma su Internet
> Non ha autenticazione finché non si crea l'admin. Lasciarlo sulla LAN o
> proteggerlo con un reverse proxy autenticato.

Se non si vuole un container aggiuntivo, un monitor esterno può puntare a
`http://192.168.0.29:3001/api/health`.

## Diagnostica

```bash
curl -i http://127.0.0.1:3001/api/health
docker compose ps
docker compose logs --tail=100 worker
docker compose logs --tail=100 ticket-dashboard
```

- `worker.stato = assente`: guardare i log del worker; se parte, il primo
  battito arriva entro pochi secondi.
- `worker.stato = vecchio`: il loop si è fermato (eccezione non gestita, rete,
  clock). `restart: unless-stopped` riavvia il container se il processo muore;
  se il processo è vivo ma bloccato, il deploy con `--wait` fallisce.
- `db = errore`: credenziali Turso o rete del container.
- `ok: false` con parte sana: il problema è nell'altra parte, non nel web.

## Collegamenti

- [[Architettura/Runtime e processi|Runtime e processi]]
- [[Operatività/Deploy Docker|Deploy Docker]]
- [[Operatività/Backup e ripristino|Backup e ripristino]]
- [[Operatività/Troubleshooting|Troubleshooting]]
