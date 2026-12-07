#!/bin/sh
# Backup completo lato host, pensato per il timer systemd (deploy/systemd).
# - dump SQL del database Turso (via container, riusa .env e l'image del server)
# - archivio di uploads/
# - retention 14 giorni
#
# Uso manuale:  sh scripts/backup-host.sh
# Prerequisiti: docker + docker compose, cartella con docker-compose.yml e .env.

set -eu

cd "$(dirname "$0")/.."

DATA=$(date +%Y%m%d-%H%M%S)
mkdir -p backups

echo "[backup] Database Turso..."
# --user root: la cartella backups/ e' dell'host, l'utente `app` del container
# non puo' scriverci (il montaggio non cambia i permessi). Il volume
# ./backups:/app/backups arriva gia' dal servizio web: nessun -v duplicato.
docker compose run --rm --no-deps --user root \
  ticket-dashboard tsx scripts/backup-turso.ts

if [ -d uploads ]; then
  echo "[backup] Archivio uploads..."
  tar -czf "backups/uploads-$DATA.tar.gz" uploads
fi

echo "[backup] Pulizia backup piu' vecchi di 14 giorni..."
find backups -type f -mtime +14 -delete

echo "[backup] Completato."
