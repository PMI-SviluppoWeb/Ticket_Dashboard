---
title: Notifiche e comunicazioni
aliases:
  - Notifiche
  - Centro notifiche
  - Messaggi interni
  - Menzioni
tags:
  - flusso
  - notifiche
verificato_al_commit: 5660aae
created: 2026-12-14
---

# Notifiche e comunicazioni

Centro unico degli **aggiornamenti dell'operatore loggato**: aggiornamenti ticket,
menzioni nelle note e messaggi interni tra operatori. La pagina è `/notifiche`
(non "Posta in arrivo", che è già `/inbox` per il triage email).

## Flusso

| Evento | Cosa succede |
| --- | --- |
| Nuova email su ticket esistente | `insertMessage` aggiorna l'ultima attività (`touchTicket`); notifica a assegnatario, o admin se non assegnato; il ticket risale in dashboard |
| Cambio stato/priorità/operatore | una notifica consolidata per salvataggio all'assegnatario (o admin), mai all'autore |
| Menzione in nota interna o tecnica | notifica `categoria='menzione'` agli operatori menzionati, escluso l'autore |
| Messaggio 1:1 | riga `categoria='messaggio'` con mittente, destinatario e `thread_id` |
| Comunicato (broadcast) | solo admin; `destinatario_id NULL` = tutti gli operatori |
| Apertura ticket | le notifiche di quel ticket vengono segnate lette |

## Ultima attività e dashboard

- `touchTicket(ticketId)` aggiorna `data_aggiornamento` e `aggiornato_il` senza
  cambiare stato. È chiamato da messaggi, note tecniche ed email inviate.
- L'ordinamento predefinito della dashboard è **Ultima attività**
  (`COALESCE(aggiornato_il, data_creazione) DESC`). Resta l'opzione
  "Creazione: più recenti/vecchi".
- Le righe con notifiche non lette del ticket mostrano un pallino lime
  (`ha_aggiornamento`). Aprendo il ticket il pallino sparisce.

## Categorie e destinatari

- `sistema`: notifiche generali.
- `ticket`: aggiornamenti ticket / riaperture / email in ingresso.
- `menzione`: qualcuno ti ha menzionato in una nota.
- `messaggio`: messaggio interno.

Destinatari predefiniti per gli aggiornamenti ticket: **assegnatario**; se il
ticket non è assegnato, **tutti gli admin attivi**. Se non esiste un admin, la
notifica diventa broadcast (`destinatario_id NULL`).

## Menzioni

- Picker operatori nel composer della nota interna del ticket e nel form delle
  note tecniche (`components/MenzionePicker.tsx`).
- Il picker inserisce `@Nome` nel testo ma invia anche gli **id** al server: le
  notifiche non dipendono dal parsing del testo.
- Le API `POST /api/tickets/[id]/messages` e `POST /api/tickets/[id]/notes`
  accettano `menzioni: string[]`; l'autore è escluso.

## Messaggi interni

- 1:1: `destinatario_id` valorizzato; `thread_id` raggruppa la conversazione.
- Broadcast: `destinatario_id NULL`, consentito solo agli admin.
- Rispondere a un broadcast crea una conversazione 1:1 con l'autore, così la
  risposta non finisce a tutti.
- Il thread si apre da `/notifiche` (tab Messaggi) e da `?thread=<id>`.
- Aprire un thread segna letti tutti i suoi messaggi.

## Lettura e badge

- La lettura è **per operatore** (`notifications_lette`), non globale.
- Il badge in sidebar/campanella è il conteggio delle non lette, esclusi i
  messaggi scritti dall'operatore.
- `NotificheProvider` (`components/NotificheProvider.tsx`) fa un solo polling
  ogni 30 s e alimenta campanella, badge e pagina; in Electron continua anche a
  finestra minimizzata e invia toast/badge desktop.

## API

| Route | Metodi | Note |
| --- | --- | --- |
| `/api/notifications` | GET, PATCH, POST | GET filtra `categoria`, `solo_non_lette`, `ticket_id`, `thread_id`, `includi_inviati`, paginazione; PATCH segna tutte (o per ticket/thread); POST broadcast admin |
| `/api/notifications/[id]` | PATCH | segna letta una notifica |
| `/api/messaggi` | POST | invio 1:1 o broadcast (admin) |
| `/api/messaggi/[threadId]` | GET | thread + mark read |
| `/api/tickets/[id]/messages` | POST | messaggio interno, `menzioni` opzionali |
| `/api/tickets/[id]/notes` | POST | nota tecnica, `menzioni` opzionali |

## Dati

- `notifications`: `categoria`, `mittente_id`, `mittente_nome`, `thread_id`
  (oltre a `titolo`, `messaggio`, `ticket_id`, `tipo`, `destinatario_id`).
- `notifications_lette`: lettura per operatore.
- Indici: `categoria + data_creazione`, `ticket_id`, `thread_id`.

## Limiti

- Nessuna retention automatica delle notifiche/messaggi.
- I messaggi diretti sono privati: un admin non vede quelli tra altri operatori.
- I messaggi non allegano file; il collegamento a un ticket è facoltativo lato API.
- Il toast desktop apre l'app; il link diretto al thread richiederebbe una shell
  desktop aggiornata.

## Collegamenti

- [[Aree/Ticket|Ticket]] · [[Aree/Dashboard e Direzione|Dashboard e Direzione]]
- [[Aree/Email e Inbox|Email e Inbox]] · [[Architettura/Pattern dati e API|Pattern dati e API]]
