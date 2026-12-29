---
title: Richieste di contatto
aliases:
  - Avvisi contatto
  - Richieste generiche
  - Chiamate generiche
tags:
  - area/notifiche
verificato_al_commit: d1e3e4f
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
| Tabelle | `richieste_contatto`, `clienti_telefoni` in `lib/db.ts` |
| Tipi | `RichiestaContatto`, `StatoRichiestaContatto`, `TelefonoCliente` in `lib/types.ts` |
| Logica server | `lib/richieste-contatto.ts`, `lib/clienti-telefoni.ts` |
| Regole pure | `lib/richieste-contatto-core.ts`, `lib/telefoni.ts` |
| API | `GET /api/richieste-contatto`, `PATCH /api/richieste-contatto/[id]`, `POST /api/richieste-contatto/[id]/collega-anagrafica` |
| Pagina | `/richieste-contatto` (`app/richieste-contatto/page.tsx`) |
| Card dashboard | `components/dashboard/RichiesteContattoCard.tsx` |
| Popup gestione | `components/richieste-contatto/RichiestaContattoModal.tsx` |
| Notifiche | categoria `richiesta_contatto`, colonna `notifications.richiesta_contatto_id` |
| Integrazione | `MCP Ticket/src/richiesteContatto.ts`, `src/webhooks/retell.ts`, `src/tools/identificaClienteDaTelefono.ts` |
| Migrazione vecchi ticket | `scripts/migra-ticket-generici.ts` |

## Flusso

1. Retell invia `call_ended` al webhook di MCP Ticket.
2. Se c'è una descrizione, il flusso resta quello del ticket assistenza.
3. Se la descrizione manca, MCP Ticket crea una riga in `richieste_contatto`
   (non un ticket) e una notifica broadcast `categoria='richiesta_contatto'`.
4. La deduplica controlla ticket e richieste degli ultimi 10 minuti sullo stesso
   numero; `origine` + `riferimento` (`call_id`) impediscono duplicati da retry.
5. L'operatore vede la card in dashboard e la voce in **Notifiche → Richieste di
   contatto**. Cliccando la riga si apre il **popup** `RichiestaContattoModal`,
   da cui chiama il numero (`tel:`), collega l'anagrafica Arca e segna
   **Gestita** (o **Riapri**).
6. Collegando un'anagrafica con “Ricorda numero” attivo, il numero viene salvato
   in `clienti_telefoni` (chiave sulle ultime 9 cifre) e la richiesta riceve
   `cliente_id`. Le chiamate successive vengono riconosciute da MCP Ticket e la
   nuova richiesta nasce già collegata all'anagrafica. Se il numero è già
   collegato a un altro cliente, il popup chiede conferma per spostarlo.
7. `clienti_telefoni` è una mappatura locale: Arca non viene mai modificato.

## Deploy e migrazione

Ordine obbligatorio:

1. deploy dell'app (crea le tabelle `richieste_contatto`, `clienti_telefoni` e
   le colonne notifiche/richiesta);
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
