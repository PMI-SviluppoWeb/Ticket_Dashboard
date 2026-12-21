---
title: Email a ticket
aliases:
  - Email a ticket
  - Triage email
tags:
  - flusso
verificato_al_commit: 53af484
created: 2026-11-25
---

# Email a ticket

Percorso completo di un'email: dalla casella al ticket, passando per il triage.

## Diagramma

```mermaid
flowchart LR
  A[Casella IMAP/Gmail] --> B[Worker]
  B --> C[POST /api/hooks/email]
  C --> D{Mittente interno?}
  D -- sì --> E[Thread ticket? messaggio assistant]
  D -- no --> F[Threading: header, catena, token, oggetto]
  F -- ticket trovato --> I[Crea ticket + allegati + autorisposta]
  F -- risposta non riconosciuta --> J[Coda inbox]
  F -- email nuova --> G[Triage: regole + AI]
  G --> H{Decisione}
  H -- ticket --> I
  H -- da_verificare --> J
  H -- ignora --> K[Ignorata]
  J --> L[Azione umana: crea/aggancia/ignora]
```

## Passi

1. **Lettura**: `lib/imap-worker.ts` o `lib/gmail-worker.ts` legge la casella e
   fa una POST al webhook. Gmail segna letto solo dopo il successo.
2. **Autenticazione webhook**: `x-webhook-secret` con confronto timing-safe;
   in produzione senza secret → `503`.
3. **Deduplica**: `email_inbox.message_id`; solo le righe in `errore` possono
   essere ritentate.
4. **Mittenti interni**: se interni e nel thread di un ticket, aggiungono un
   messaggio `assistant`; altrimenti ignorati e registrati.
5. **Threading** (`lib/threading.ts`, resolver `risolviThread`):
   1. `In-Reply-To`/`References` su `email_log` e `email_inbox`;
   2. se l'id diretto non ha un ticket, si risale la catena del thread
      (fino a 6 livelli) cercando un messaggio gia' agganciato;
   3. token `[TICK-xxxx]` solo se il mittente e' del ticket (email del ticket,
      partecipante del thread o destinatario di una nostra email);
   4. fallback per oggetto normalizzato + stesso mittente, **solo** per email
      che sembrano risposte e **solo** con un unico ticket candidato.
   Se la mail e' una risposta ma il thread non e' riconoscibile: non si crea un
   ticket nuovo e non si chiama l'AI; va in `da_verificare` con l'eventuale
   **ticket suggerito** (`email_inbox.ticket_suggerito_id`).
6. **Triage** (`lib/email-classifier.ts`): regole sugli header
   (`Auto-Submitted`, `Precedence`, `List-Unsubscribe`, no-reply, oggetti
   automatici/promozionali), poi AI su OpenRouter con JSON validato e fallback.
   Si applica solo alle email nuove, non alle risposte gia' instradate.
7. **Decisione**:
   - `ticket`: crea il ticket `canale=email`;
   - `da_verificare`: coda umana con notifica;
   - `ignora`: scartata. Un cliente in anagrafica non viene mai scartato in
     silenzio: passa a `da_verificare`.
8. **Creazione ticket**: cliente risolto per email (fallback nome/mittente),
   modulo/priorità dal triage, primo messaggio = corpo email con
   `email_message_id`, allegati in `allegati_messaggi` (scaricabili dal ticket),
   notifica, autorisposta con `In-Reply-To`.
9. **Riapertura**: se il thread punta a un ticket chiuso/risolto, il ticket
   torna `IN_CORSO` e l'operatore assegnato riceve una notifica.

## Visualizzazione nel ticket

Il corpo email viene salvato integrale in ingresso (utile per audit e per il
toggle "Mostra originale"), ma nella conversazione del ticket si mostra solo il
testo nuovo: `lib/email-body.ts` rimuove citazioni, intestazioni di risposta e
blocchi di inoltro. Per le email in uscita il testo scritto dall'operatore è in
`email_log.corpo_testo`; i template hanno il marker `data-email-body`. Dettagli
in [[Flussi/Conversazione ticket|Conversazione ticket]].

Le risposte non riconosciute vengono raggruppate per thread (`email_inbox.thread_root_id`),
con allegati conservati in `allegati_inbox` e decisione umana unica sulla
conversazione: vedi [[Flussi/Email in attesa e thread|Email in attesa e thread]].

## Azioni umane in inbox

| Azione | Cosa fa |
| --- | --- |
| `crea_ticket` | crea ticket canale email, priorità MEDIA, note con esito AI |
| `aggancia` | aggiunge il messaggio a un ticket (id o `TICK-…`) |
| `ignora` | stato `ignorata`, triage `ignora` |
| `recupera` | riporta a `da_verificare` |

## Dove guardare

- Pagina: `app/inbox/page.tsx`, `components/InboxDettaglio.tsx`
- Webhook: `app/api/hooks/email/route.ts`
- Classificatore: `lib/email-classifier.ts` (usa `analizzaCorpoEmail` di `lib/email-body.ts`)
- Worker: [[Architettura/Runtime e processi|Runtime e processi]]
- Area: [[Aree/Email e Inbox|Email e Inbox]]
- Email che non arrivano: [[Operatività/Recuperare email non importate|Recuperare email non importate]]

## Punti d'attenzione

> [!warning] Limiti
> - `triage_osservazione` è salvato ma non entra nella decisione.
> - Gli allegati email si scaricano da
>   `/api/tickets/[id]/allegati-email/[allegatoId]`; il salvataggio su disco
>   richiede che `uploads/` sia scrivibile dall'utente `app` del container
>   (uid 100, gid 101).
> - Il triage può sbagliare: la coda "Da verificare" è la valvola di sicurezza,
>   non un dettaglio.
> - Un'email con `message_id` già visto non viene riprocessata.
> - Le email già orfane in "Da verificare" **non** vengono recuperate
>   retroattivamente: il routing migliorato vale dalle nuove email in avanti.
