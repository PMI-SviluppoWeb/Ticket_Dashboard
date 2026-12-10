---
title: Escalation ticket prioritari
aliases:
  - Escalation
  - Sollecito ticket
  - Ticket oltre SLA
tags:
  - flusso
verificato_al_commit: c5fe416
created: 2026-12-10
---

# Escalation ticket prioritari

Un ticket preso in carico con priorità alta non deve restare fermo oltre il
tempo di risoluzione. Il worker controlla i ticket aperti, e quando sono vicini
o oltre l'SLA notifica **solo l'operatore assegnato** e li evidenzia in
dashboard.

## Diagramma

```mermaid
flowchart LR
  A[Worker ogni 15 min] --> B[SELECT ticket IN_CORSO<br/>priorità ESCALATION_PRIORITA]
  B --> C{Scadenza risoluzione<br/>entro 120 min o superata?}
  C -- no --> X[Nessuna azione]
  C -- sì --> D[Notifica già inviata<br/>nelle ultime N ore?]
  D -- sì --> X
  D -- no --> E[createNotification<br/>destinatario = operatore]
  E --> F[Campanella / toast desktop]
  E --> G[Pannello critico in dashboard]
```

## Condizioni

- Stato **`IN_CORSO`** e ticket non eliminato.
- Priorità inclusa in `ESCALATION_PRIORITA` (default **`ALTA`**).
- Operatore assegnato: `tickets.operatore_id` oppure `tickets.operatore`
  risolto per nome.
- SLA di **risoluzione** (calcolato in minuti lavorativi da `lib/sla.ts`):
  - **in scadenza** se mancano ≤ 120 minuti;
  - **scaduto** se la scadenza è passata.

La soglia non è un valore nuovo: è `risoluzioneMinuti` per priorità in
**Admin → SLA**. Abbassarla fa partire prima anche l'escalation.

## Notifica e deduplica

- `tipo = 'escalation_ticket'`, `destinatario_id = operatore assegnato`,
  `ticket_id` valorizzato.
- Titolo: `Ticket ALTA in scadenza` oppure `Ticket ALTA oltre SLA`.
- Messaggio: numero, cliente, sommario e di quanto è oltre (minuti lavorativi).
- Stesso ticket + stesso destinatario: una notifica ogni
  `ESCALATION_RIPETI_ORE` (default 12), così il sollecito resta periodico ma
  non diventa spam a ogni ciclo.

## Dashboard

- `lib/dashboard.ts` aggiunge `ticket_critici` alla risposta di
  `GET /api/dashboard` e il conteggio `sintesi.ticket.miei.critici`.
- `components/dashboard/PannelloCritico.tsx` compare sopra la griglia con i
  primi 5 ticket; ogni riga apre il dettaglio.
- `HeroSintesi` usa il conteggio nel messaggio di apertura e nella nota del KPI
  "I miei ticket".

## Configurazione

| Variabile | Default | Cosa cambia |
| --- | --- | --- |
| `ESCALATION_PRIORITA` | `ALTA` | priorità da controllare (lista separata da virgole) |
| `ESCALATION_POLL_INTERVAL_MS` | `900000` | ogni quanto gira il controllo (min 60 s) |
| `ESCALATION_RIPETI_ORE` | `12` | finestra di silenzio per lo stesso ticket |

## Dove guardare

- `lib/escalation.ts` — scansione, SLA, deduplica, loop worker
- `lib/dashboard.ts` — `ticket_critici` e conteggio
- `components/dashboard/PannelloCritico.tsx` — pannello in home
- `scripts/start-worker.ts`, `scripts/start-worker-docker.ts` — avvio del loop
- `lib/notifications.ts` — creazione e lettura notifiche

## Punti d'attenzione

> [!warning] Comportamenti non ovvi
> - Il ticket deve essere `IN_CORSO`: un `NUOVO` non assegnato non genera
>   notifiche (non c'è un operatore da avvisare).
> - Un ticket auto-assegnato dal triage può avere `operatore_id` ma
>   `operatore` (nome) nullo: l'escalation risolve l'id e funziona comunque.
> - La notifica non viene "chiusa" quando il ticket si risolve: resta nello
>   storico della campanella.
> - Il loop gira nel worker: se il worker è fermo, nessuna escalation.

## Collegamenti

- [[Aree/Ticket|Ticket]] · [[Aree/Dashboard e Direzione|Dashboard e Direzione]]
- [[Architettura/Runtime e processi|Runtime e processi]]
- [[Operatività/Proxmox e container|Proxmox e container]] · [[Riferimenti/Variabili ambiente|Variabili ambiente]]
