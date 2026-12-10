---
title: Tracciamento ticket e email al cliente
aliases:
  - Tracciamento ticket
  - Link pubblico ticket
tags:
  - flusso
verificato_al_commit: 8ba7d14
created: 2026-12-10
---

# Tracciamento ticket e email al cliente

Come l'applicazione comunica con il cliente: email automatiche sui cambi di
stato e pagina pubblica dove il cliente vede lo stato e gli avanzamenti.

## Diagramma

```mermaid
flowchart LR
  A[PATCH stato / creazione / nota] --> B{Email automatica attiva?}
  B -- no --> X[Salta, non registra]
  B -- sì --> C[Genera token tracking]
  C --> D[Template + link /traccia/token]
  D --> E[Invio SMTP/Gmail]
  E --> F[email_log]
  G[Cliente apre /traccia/token] --> H[GET /api/tracking]
  H --> I[Scheda pubblica + timeline]
```

## Email al cliente

| Momento | Template | Tipo in `email_log` |
| --- | --- | --- |
| Ticket creato da UI | `emailNuovoTicket` | `nuovo_ticket` |
| Ticket creato da email | `emailAutoReply` | `nuovo_ticket` |
| `NUOVO → IN_CORSO` | `emailAssegnazione` | `assegnazione` |
| `→ RISOLTO` | `emailRisoluzione` | `risoluzione` |
| `→ CHIUSO` | `emailChiusura` | `chiusura` |
| riapertura | `emailRiapertura` | `riapertura` |
| nota inviata a mano | `emailAggiornamentoCliente` | `nuova_nota` |
| email manuale | `emailManuale` | `manuale` |

Tutte partono in background fuori dalla risposta HTTP (`app/api/tickets/[id]/route.ts`)
e vengono registrate in `email_log`. Le automatiche usano
`autoSubmitted: "auto-generated"`, così l'interruttore
`EMAIL_AUTOMATICHE_DISATTIVATE` le salta; le manuali restano attive.

La chiusura allega le note tecniche (titolo, soluzione, operatore) e i file del
ticket. Le note inviate a mano usano un testo editato dall'operatore: il campo
`problema`/`soluzione` interno non viene mai riusato tale e quale.

## Link pubblico di tracciamento

- Ogni ticket ha `tickets.tracking_token` (32 byte casuali, esadecimale).
- Il token si crea alla prima email (`lib/tracking.ts`, `assicuraTokenTracking`)
  e resta stabile: tutte le email puntano allo stesso link.
- Link: `${APP_BASE_URL}/traccia/<token>`.
- La pagina `app/traccia/[token]/page.tsx` chiama `GET /api/tracking?token=...`
  e mostra: numero, cliente, stato, priorità, modulo, descrizione, date e
  timeline (apertura, presa in carico, note tecniche con soluzione, risoluzione,
  riapertura, chiusura).
- `app/traccia/[token]/layout.tsx` imposta `no-referrer` e `noindex`.

### Cosa NON espone

La proiezione pubblica esclude email, telefono, note interne, messaggi della
conversazione e dati operatore oltre a quanto già presente nelle email. Il
token è una **capability**: chi lo possiede vede la scheda, quindi va trattato
come un segreto e non compare nelle API operatore (`ROW_FIELDS` non lo seleziona).

## Dove guardare

- `lib/tracking.ts` — token, timeline, proiezione pubblica
- `lib/email-templates.ts` — template e pulsante "Segui l'avanzamento"
- `app/api/tracking/route.ts` — API pubblica con rate limit (60/min per IP+token)
- `app/traccia/[token]/` — pagina pubblica
- `app/api/tickets/[id]/route.ts` — email sui cambi di stato
- `middleware.ts` — `/traccia/*` e `/api/tracking` pubblici

## Riattivare le email in produzione

Le email automatiche sono spente da `EMAIL_AUTOMATICHE_DISATTIVATE=true` in
`/opt/secrets/ticket-dashboard.env`. Per riattivarle: rimuovere la riga (o
metterla a `false`), copiare il file in `.env` e ricreare i container. Dettagli
in [[Operatività/Deploy Docker|Deploy Docker]].

## Punti d'attenzione

> [!warning] Comportamenti non ovvi
> - Un cambio di stato allo stesso valore non invia nulla (la route controlla
>   che lo stato sia davvero cambiato).
> - Se `APP_BASE_URL` è vuota o sbagliata, il link nelle email non è apribile
>   dal cliente.
> - Il token è salvato in chiaro nella tabella `tickets` (non è una password).
> - Le email saltate da `EMAIL_AUTOMATICHE_DISATTIVATE` non finiscono in
>   `email_log` come inviate.

## Collegamenti

- [[Aree/Ticket|Ticket]] · [[Flussi/Email a ticket|Email a ticket]] · [[Aree/Email e Inbox|Email e Inbox]]
- [[Operatività/Deploy Docker|Deploy Docker]] · [[Architettura/Sicurezza e segreti|Sicurezza e segreti]]
