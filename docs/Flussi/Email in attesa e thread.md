---
title: Email in attesa e thread
aliases:
  - Da verificare
  - Thread email
tags:
  - flusso
verificato_al_commit: 98bca87
created: 2026-12-21
---

# Email in attesa e thread

Gestione delle email che il triage lascia in **Da verificare**, in particolare
le risposte a thread non ancora collegati a un ticket (es. risposte su
`assistenza@pmisoftware.it`).

## Problema risolto

Prima ogni risposta con `In-Reply-To`/`References` non riconosciuta diventava
una riga isolata in `email_inbox`: l'operatore non vedeva il thread, creando o
agganciando l'email originale le risposte restavano orfane in coda e gli
allegati non venivano conservati.

## Dati

- `email_inbox.thread_root_id`: `message_id` della prima email del thread
  (`SCHEMA_VERSION` 6, backfill unico in `lib/db.ts` con
  `calcolaRadiciThread`). Per i messaggi nuovi lo scrive il webhook.
- `allegati_inbox`: metadati degli allegati delle email in coda; i file vivono
  in `uploads/` (stesse regole MIME di `allegati_messaggi`).
- Le funzioni pure di calcolo della radice sono in `lib/email-headers.ts`
  (`calcolaRadiciThread`); il resolver DB è `risolviRadiceThread` in
  `lib/threading.ts`.

## Webhook (`app/api/hooks/email/route.ts`)

1. Calcola `threadRootId` risalendo la catena degli header tra le email già in
   `email_inbox`, anche se nessuna ha un ticket.
2. Una risposta con thread non riconosciuto va in `da_verificare` con
   `thread_root_id`, eredita l'eventuale `ticket_suggerito_id` della radice e
   salva gli allegati in `allegati_inbox`.
3. La notifica "Email da verificare" viene creata solo per il primo messaggio
   del thread (o se la radice non era già in `da_verificare`), non per ogni
   risposta. La notifica salva `email_inbox_id` e viene indirizzata agli
   operatori con accesso alla casella (più gli admin), così dal centro
   notifiche si apre il dettaglio con i comandi di triage.
4. La conferma resta sempre umana: nessun ticket automatico per queste
   risposte.

## Coda e dettaglio

- `GET /api/inbox?stato=da_verificare` raggruppa le righe per
  `COALESCE(thread_root_id, message_id)` e restituisce `thread_count`,
  l'ultimo messaggio come rappresentante e il ticket suggerito se presente.
- `GET /api/inbox/[id]` restituisce l'intero thread (`thread`), con corpi
  ripuliti da `lib/email-body.ts`, allegati scaricabili da
  `/api/inbox/allegati/[id]` e `ticket_suggeriti` (ticket recenti dello stesso
  mittente o del cliente riconosciuto).
- Dashboard (`lib/dashboard.ts`, `lib/direzione.ts`): il conteggio
  `inbox_da_verificare` conta i thread, non le singole email.

## Azioni (`POST /api/inbox/[id]/azione`)

Valgono sull'intero thread:

| Azione | Effetto |
| --- | --- |
| `crea_ticket` | crea un ticket con tutti i messaggi del thread (in ordine), sposta gli allegati in `allegati_messaggi` e marca tutte le righe come `ticket` |
| `aggancia` | aggiunge al ticket scelto tutti i messaggi non collegati del thread (e gli allegati), riaprendolo se chiuso/risolto |
| `ignora` | ignora tutte le email non collegate del thread |
| `recupera` | riporta in `da_verificare` le email ignorate del thread |

Lato UI: `app/inbox/page.tsx`, `components/InboxDettaglio.tsx` e
`components/dashboard/PannelloInbox.tsx` mostrano badge `N messaggi`, la
conversazione completa con l'ultimo messaggio evidenziato e i pulsanti di
aggancio rapido ai ticket suggeriti. Lo stesso `InboxDettaglio` è riusato nella
pagina Notifiche per le notifiche `Email da verificare` collegate
(`email_inbox_id`).

## Collegamenti

- [[Flussi/Email a ticket|Email a ticket]]
- [[Aree/Email e Inbox|Email e Inbox]]
- [[Aree/Ticket|Ticket]]
