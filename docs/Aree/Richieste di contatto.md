---
title: Richieste di contatto
aliases:
  - Avvisi contatto
  - Richieste generiche
  - Chiamate generiche
tags:
  - area/notifiche
verificato_al_commit: bc13d17
created: 2026-12-28
---

# Richieste di contatto

Le chiamate al centralino senza una richiesta di assistenza specifica **non
diventano più ticket**: sono avvisi condivisi con gli operatori, con uno stato
proprio (`DA_GESTIRE` / `GESTITA`). Prima il fallback del webhook Retell creava
un ticket con tutti i campi `Generico`, intasando la coda **Ticket in arrivo**.

## Dove

| Cosa | Dove |
| --- | --- |
| Tabella | `richieste_contatto` in `lib/db.ts` |
| Tipi | `RichiestaContatto`, `StatoRichiestaContatto` in `lib/types.ts` |
| Logica server | `lib/richieste-contatto.ts` |
| Regole pure | `lib/richieste-contatto-core.ts` |
| API | `GET /api/richieste-contatto`, `PATCH /api/richieste-contatto/[id]` |
| Pagina | `/richieste-contatto` (`app/richieste-contatto/page.tsx`) |
| Card dashboard | `components/dashboard/RichiesteContattoCard.tsx` |
| Notifiche | categoria `richiesta_contatto`, colonna `notifications.richiesta_contatto_id` |
| Integrazione | `MCP Ticket/src/richiesteContatto.ts` e `src/webhooks/retell.ts` |
| Migrazione vecchi ticket | `scripts/migra-ticket-generici.ts` |

## Flusso

1. Retell invia `call_ended` al webhook di MCP Ticket.
2. Se c'è una descrizione, il flusso resta quello del ticket assistenza.
3. Se la descrizione manca, MCP Ticket crea una riga in `richieste_contatto`
   (non un ticket) e una notifica broadcast `categoria='richiesta_contatto'`.
4. La deduplica controlla ticket e richieste degli ultimi 10 minuti sullo stesso
   numero; `origine` + `riferimento` (`call_id`) impediscono duplicati da retry.
5. L'operatore vede la card in dashboard e la voce in **Notifiche → Richieste di
   contatto**, chiama il numero (`tel:`) e segna **Gestita** (o **Riapri**).

## Deploy e migrazione

Ordine obbligatorio:

1. deploy dell'app (crea tabella e colonna notifiche);
2. deploy di MCP Ticket;
3. eventuale migrazione dei vecchi ticket `Generico`:

```bash
npx tsx scripts/migra-ticket-generici.ts             # dry-run
npx tsx scripts/migra-ticket-generici.ts --conferma  # dopo backup
```

Lo script riconosce solo i ticket con `canale='telefono'` e tutti i campi
descrittivi esattamente `Generico` (`eTicketGenericoLegacy`). Copia i dati in
`richieste_contatto`, mappa i ticket aperti in `DA_GESTIRE` e i chiusi in
`GESTITA`, imposta `tickets.eliminato_il` (nessuna cancellazione fisica) e
rimuove le notifiche del vecchio ticket.

## Limiti

- Non c'è ancora conversione automatica da richiesta a ticket: l'operatore può
  creare un ticket manualmente se il contatto diventa una richiesta reale.
- La notifica di campanella è broadcast; la lettura resta per operatore, mentre
  lo stato `GESTITA` è condiviso tra tutti.

## Collegamenti

- [[Integrazioni/Centralino e numero chiamante|Centralino e numero chiamante]]
- [[Flussi/Notifiche e comunicazioni|Notifiche e comunicazioni]]
- [[Aree/Ticket|Ticket]]
- [[Aree/Dashboard e Direzione|Dashboard e Direzione]]
- [[Ticket Dashboard|Ticket Dashboard]]
