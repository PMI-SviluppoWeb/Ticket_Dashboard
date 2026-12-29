---
title: Centralino e numero chiamante
aliases:
  - Numero chiamante
  - Chiamata dal centralino
tags:
  - integrazione
verificato_al_commit: d1e3e4f
created: 2026-12-21
---

# Centralino e numero chiamante

Il numero da cui il cliente chiama il centralino arriva dal server MCP
`mcp-ticket` (repo separato `Desktop\MAIN\PROGETTI\MCP Ticket`), invocato
dall'agente vocale Retell. Nell'app è un campo dedicato, distinto dal recapito
del cliente:

- `tickets.telefono_chiamante` — numero del chiamante (colonna additiva in
  `lib/db.ts`, tipo `Ticket` in `lib/types.ts`);
- `tickets.telefono` — recapito telefonico del cliente/referente;
- `tickets.canale = 'telefono'` per i ticket creati dal centralino.

La pagina ticket (`components/TicketPage.tsx`, card **Cliente** del rail)
mostra **Chiamata dal centralino** con numero cliccabile (`tel:`) e pulsante
Copia, anche se il cliente non è riconosciuto. Per i ticket storici senza
`telefono_chiamante` si usa `telefono` solo se `canale = 'telefono'`.

## MCP Ticket

In `src/server.ts` `parseCallerQuery` accetta `caller`, `user_number` e
`user_phone_number`, scarta placeholder non numerici e logga
`[MCP] Numero chiamante ricevuto: ...`.

In `src/tools/creaTicketAssistenza.ts`:

- il chiamante va in `telefono_chiamante`;
- `telefono` usa il numero esplicito/dettato, con fallback al chiamante se il
  cliente non ne fornisce un altro;
- l'insert imposta `canale = 'telefono'`;
- `data_creazione`/`data_aggiornamento` sono formattate in **Europe/Rome**
  (`formattaDataOraRoma`, non l'ora locale del container che gira in UTC) e
  `creato_il`/`aggiornato_il` vengono valorizzati con l'istante UTC. Prima i
  ticket del centralino uscivano 1 ora indietro in inverno (2 in estate).
  Commit MCP Ticket: `14f2658`.

**Ordine di deploy**: prima l'app (crea la colonna), poi MCP Ticket.

## Chiamate generiche (senza descrizione)

Il webhook `POST /webhook/retell` di MCP Ticket, quando `call_ended` non porta
una descrizione, **non crea più un ticket** con tutti i campi `Generico`.
Crea una riga in `richieste_contatto` e una notifica broadcast
`categoria='richiesta_contatto'`; gli operatori la vedono nella card
**Richieste di contatto** in dashboard e in **Notifiche → Richieste di
contatto** (`/richieste-contatto`), con telefono cliccabile e stato
`DA_GESTIRE` / `GESTITA`.

- Deduplica: ticket o richieste recenti dello stesso numero negli ultimi 10
  minuti, più `(origine, riferimento)` con il `call_id` per i retry.
- La tabella e la colonna `notifications.richiesta_contatto_id` sono create
  dall'app: **deploy dell'app prima di MCP Ticket**.
- I vecchi ticket `Generico` si spostano con
  `scripts/migra-ticket-generici.ts` (dry-run di default, `--conferma` per
  scrivere), che li nasconde con `eliminato_il` senza cancellarli.
- Dal popup della richiesta l'operatore può collegare il numero a un'anagrafica
  Arca (`clienti_telefoni`, chiave sulle ultime 9 cifre). MCP Ticket usa questa
  mappatura in `identificaClienteDaTelefono` e alla creazione di una nuova
  richiesta, quindi le chiamate successive nascono già associate al cliente.
  Arca non viene modificato.
- Dettagli: [[Aree/Richieste di contatto|Richieste di contatto]].

## Cosa cambiare in Retell

1. Nella configurazione del server MCP dell'agente, completa la URL con la query
   string:
   `?caller={{user_number}}&call={{call_id}}`
   (in alternativa all'indirizzo base `.../sse` o `.../mcp`).
2. Verifica che il prompt/tool non passi il placeholder
   `{{user_phone_number}}` (non risolto da Retell) come `telefono`: il numero
   del chiamante deve essere la variabile `{{user_number}}` nella query string.
3. Dopo una chiamata di prova controlla i log del server MCP: deve comparire
   `[MCP] Numero chiamante ricevuto: +39...`. Se non compare, il parametro
   `caller` non sta arrivando e il campo resterà vuoto.
4. Opzionale: `call={{call_id}}` serve a distinguere le chiamate nei log.

## Collegamenti

- [[Aree/Ticket|Ticket]]
- [[Aree/Richieste di contatto|Richieste di contatto]]
- [[Operatività/Proxmox e container|Proxmox e container]] (LXC `mcp-ticket`)
