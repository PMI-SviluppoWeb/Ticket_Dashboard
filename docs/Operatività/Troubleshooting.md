---
title: Troubleshooting
aliases:
  - Problemi comuni
  - FAQ operativa
tags:
  - operativita
verificato_al_commit: bc13d17
created: 2026-11-25
---

# Troubleshooting

## Login e sessioni

| Sintomo | Causa probabile | Cosa fare |
| --- | --- | --- |
| `429` al login | 5 tentativi falliti in 15 min per email+IP | attendere o pulire `tentativi_login` |
| Sessione scaduta subito | `JWT_SECRET` cambiato / versione sessione | rifare login; in produzione secret stabile |
| Login ok ma API `401` | cookie non inviato o JWT scaduto | controllare `session`, HTTPS, reverse proxy |

## Email

| Sintomo | Causa | Cosa fare |
| --- | --- | --- |
| Webhook `503` | `WEBHOOK_SECRET` mancante | impostarlo in `.env` (app e worker) |
| Email non arriva | worker spento / casella non abilitata | `npm run worker`, `/admin/email`, tab inbox |
| Email in casella ma non in app | cursore IMAP oltre il massimo, UIDVALIDITY, cartella non INBOX o casella non assegnata | [[Operatività/Recuperare email non importate\|Recuperare email non importate]] |
| IMAP bloccato | un UID fallisce: il worker ora processa le successive ma il cursore resta sulla prima in errore | `npm run diagnostica-cursori`, cercare `Errore elaborazione UID` nei log; la email viene ritentata |
| Email valide ma nessun ticket creato | `contatore_ticket` dietro al massimo `TICK-…` esistente (vincolo UNIQUE su `numero`) | `npm run contatore:riallinea`; le email vengono ritentate dal worker |
| Gmail `401/403` | refresh token scaduto/revocato | ricollegare l'account da `/admin/email` |
| Form caselle disabilitato | manca `ENCRYPTION_KEY` | impostarla (≥32 caratteri) e riavviare |
| Nessuna email automatica | `EMAIL_AUTOMATICHE_DISATTIVATE=true` | riattivare; le manuali restano |

## Clienti e sync

| Sintomo | Causa | Cosa fare |
| --- | --- | --- |
| Cliente nuovo non in elenco | cache HTTP 120 s o sync non ancora passata | attendere, `npm run sync-clienti` |
| Cliente rinominato non trovato nei ticket | fallback per `ragione_sociale` | usare `cliente_id` / risincronizzare |
| Sync errori | credenziali Arca/SQL o join `cd_cf` | controllare env e log del worker |

## Google Calendar

| Sintomo | Causa | Cosa fare |
| --- | --- | --- |
| Sync disattivata | env `GOOGLE_*` assenti | configurarle e riavviare |
| Eventi non creati | calendario non condiviso col service account | condividere con permesso "Apporta modifiche" |
| Errori in `attivita_google` | quota/rete/permessi | "Riprova gli errori" o riconciliare |
| Evento modificato in Google viene sovrascritto | sync one-way | la modifica va fatta nell'app |

## AI e agenti

| Sintomo | Causa | Cosa fare |
| --- | --- | --- |
| Agente non risponde | manca `OPENROUTER_API_KEY` / `HERMES_API_KEY` | impostare la chiave |
| Modello non valido | `OPENROUTER_MODEL` errato | default `deepseek/deepseek-v4.1-flash-1017` |
| L'agente non usa i tool | agente senza strumenti o su Hermes | abilitare un gruppo, usare OpenRouter |
| Proposta non approvabile | manca il cliente / stato non `in_attesa` | aprire il dettaglio e completare |

## API macchina

| Sintomo | Causa | Cosa fare |
| --- | --- | --- |
| `401` | chiave assente/errata/revocata | controllare `Bearer` e `/admin/chiavi-api` |
| `403` | ambito mancante | creare una chiave con l'ambito giusto |
| `429` | 120 richieste/min superate | rallentare il bot |
| Ticket non visibile | non è `canale=whatsapp` | usare un ticket creato dal bot |

## Arca e rapportini

| Sintomo | Causa | Cosa fare |
| --- | --- | --- |
| `Arca non configurata` | mancano `ARCA_WEB_*` | impostare base URL, utente e password nel `.env` |
| `Cliente senza codice Arca (cd_cf)` | cliente non sincronizzato | `npm run sync-clienti` |
| `Il rapportino non ha ore` | `minuti_totali = 0` | correggere ore/note e riprovare |
| Arca 401/403 | utente o `LicF_Web_Documenti` | verificare utente/licenza, non ritentare a vuoto |
| Arca 404 sul path | percorso diverso nella versione | controllare `/swagger` e `ARCA_WEB_CREATE_DOC_PATH` |
| `errorCount > 0` | documento rifiutato | leggere `errorList`, correggere e riprovare |
| Timeout dopo invio | risposta persa, documento forse creato | controllare Arca con `RAP-…`/ticket prima di ritentare |
| `Arca HTTP 500` dopo ~30 s | pool SQL di ArcaWeb esaurito | riciclare l'application pool ArcaWeb su SRV2022; dettagli in [[Integrazioni/Arca - Rapportini\|Arca - Rapportini]] |

## App e deploy

| Sintomo | Causa | Cosa fare |
| --- | --- | --- |
| Allegati spariti dopo rebuild | `uploads/` non montato | volume nel compose |
| Container unhealthy | dipendenze/worker/porta | `docker compose logs`, `ps`, `curl /api/health` |
| Email non arrivano ma web ok | worker fermo | `/api/health` → `worker.stato`; log `worker`; [[Operatività/Monitoraggio e health\|Monitoraggio e health]] |
| Env modificato ma non applicato | container non ricreato | [[Operatività/Proxmox e container\|Proxmox e container]] |
| CORS bloccato | origine non dichiarata | aggiungerla a `ALLOWED_ORIGINS` (lista separata da virgole) |
| Conteggi cruscotto diversi | fusi orari (Rome vs processo) | verificare il periodo e l'ambiente |
| Modifica non subito visibile | cache client 30 s | attendere o ricaricare |

## Rete e conflitti IP

| Sintomo | Causa | Cosa fare |
| --- | --- | --- |
| `500` a raffica su tutte le API/pagine, log web con `ConnectTimeoutError` verso Turso e `Health: database non raggiungibile` | Conflitto IP sulla LAN: un altro dispositivo (spesso uno smartphone con MAC privato) usa lo stesso IP del LXC e risponde all'ARP al posto del server | Verificare e risolvere il conflitto (sotto). I timeout colpiscono anche worker (`ETIMEDOUT` IMAP) e GitHub runner |
| Timeout a raffica di pochi secondi/minuti, poi torna normale | Stesso conflitto: il dispositivo in conflitto è attivo solo a tratti (Wi-Fi in sleep/risveglio) | Stessa verifica; finché il conflitto resta, gli errori 500 tornano |
| `ip addr` del LXC diverso da `pct config` | IP cambiato a mano in `/etc/netplan/50-cloud-init.yaml` senza aggiornare Proxmox | Allineare `pct config` (o netplan) e `/etc/hosts`: vedi sotto |

### Verificare un conflitto IP

Dall'host Proxmox: ascoltare gli ARP sulla bridge del LXC e vedere se un MAC
diverso da quello del container risponde per lo stesso IP:

```bash
tcpdump -i vmbr0 -nn -e arp &
# in un'altra shell: chiedi il MAC del server e osserva le risposte
ip neigh get 192.168.0.29 2>/dev/null || ping -c 1 192.168.0.29
```

Nel log `tcpdump` cercare `Reply 192.168.0.29 is-at <MAC>` con un MAC che non
è quello del container (per `ticket-stack` è `bc:24:11:ac:f0:b5`). Il traffico
del dispositivo estraneo (DNS, QUIC, ecc.) si vede con:

```bash
tcpdump -i eno1 -nn -e "ether host <MAC-estraneo>"
```

### Risoluzione

1. **Preferita**: sul DHCP del router prenotare l'IP del server al MAC del LXC
   (es. `192.168.0.29` → `bc:24:11:ac:f0:b5`) oppure escludere quell'IP dal
   pool DHCP, così nessun altro dispositivo può prenderlo. Il dispositivo in
   conflitto riceverà un IP diverso al prossimo rinnovo/riconnessione.
2. In alternativa spostare il LXC su un IP **fuori dal pool DHCP** e prenotarlo
   al MAC: poi aggiornare netplan, `pct set <VMID> -net0` e tutti i riferimenti
   (`APP_BASE_URL`, app desktop, Uptime Kuma, documentazione).
3. Se si cambia l'IP a mano dentro il container, aggiornare anche Proxmox:
   `pct set 108 -net0 name=eth0,bridge=vmbr0,gw=192.168.0.110,ip=192.168.0.29/24,hwaddr=BC:24:11:AC:F0:B5,ip6=dhcp,type=veth`.
   Se risponde `ipv4: Address already assigned`, la config Proxmox viene
   aggiornata ma `/etc/hosts` nel container resta col vecchio IP: correggerlo
   a mano (`sed -i 's/<vecchio> ticket-stack/<nuovo> ticket-stack/' /etc/hosts`).

> [!warning] IP statico dentro il pool DHCP = conflitto garantito
> Il LXC `ticket-stack` ha l'IP statico nel netplan (`.29`) e in Proxmox
> (`pct config` indicava `.28`): se l'IP non è prenotato/escluso, prima o poi
> un telefono o un altro client DHCP lo ottiene e rompe l'app a tratti.

## Documentazione

| Sintomo | Causa | Cosa fare |
| --- | --- | --- |
| `npm run docs:stato` esce con errore | link rotti | correggere i link elencati in `Stato documentazione.md` |
| Grafo non aggiornato | graphify assente o update non eseguito | `npm run docs:grafo` |
| Obsidian non vede la cartella | junction non seguita | riaprire Obsidian o aprire `docs/` come vault |

## Collegamenti

- [[Operatività/Setup locale|Setup locale]] · [[Operatività/Deploy Docker|Deploy Docker]]
- [[Architettura/Runtime e processi|Runtime e processi]] · [[Architettura/Sicurezza e segreti|Sicurezza e segreti]]
