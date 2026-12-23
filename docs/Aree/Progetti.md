---
title: Progetti
aliases:
  - Progetti
  - Kanban progetti
tags:
  - area/progetti
verificato_al_commit: 4c0a8c8
created: 2026-11-25
---

# Progetti

Lavori extra-assistenza: anagrafica progetto, cliente, stato, priorità, team,
scadenze, task, ticket collegati e tempi.

## Pagine e componenti

| Cosa | Dove |
| --- | --- |
| Elenco (kanban di default, card) | `app/progetti/page.tsx` |
| Kanban per stato con drag&drop | `components/ProgettiKanban.tsx` |
| Dettaglio progetto | `app/progetti/[id]/page.tsx` → `components/ProgettoPage.tsx` |
| Board task | `components/ProgettoTaskBoard.tsx` |
| Editor task | `components/ProgettoTaskDrawer.tsx` |
| Persone (avatar/popover) | `components/PersoneCondivise.tsx` |

## Layout

La pagina elenco non ha più header separato né grande `PageHeader` né la barra
`SectionBar "Iniziative"`: tutto è in un'unica toolbar compatta in cima con
titolo **Progetti** e conteggio, ricerca, filtri stato/cliente, selettore
Kanban/Card, **Nuovo progetto** e cronometro globale. Kanban o griglia partono
subito sotto, con più spazio verticale per i progetti.

## Kanban

- Le card **Progetti in lavorazione** della dashboard (`ProgettiLavorazioneCard`)
  usano lo sfondo tenue della priorità (`PRIORITY_SURFACE_STYLES` in
  `components/badges.tsx`), così il colore è visibile subito anche in home.
- Le colonne sono **stati reali**: `PIANIFICATO`, `IN_CORSO`, `IN_PAUSA`,
  `COMPLETATO`, `ANNULLATO`.
- Ogni progetto sta in una sola colonna.
- Trascinare una riga su un'altra colonna fa `PATCH { stato }` con aggiornamento
  ottimistico e rollback se il server rifiuta.
- Alternativa da tastiera: frecce sinistra/destra sulla riga focalizzata.
- Limite: i 100 progetti più recenti (il massimo che `/api/progetti` accetta).
- La griglia che va a capo (1 / 2 / 3 colonne) evita colonne troppo strette.

## API

| Route | Metodi |
| --- | --- |
| `/api/progetti` | GET lista paginata, POST crea |
| `/api/progetti/[id]` | GET, PATCH, DELETE |
| `/api/progetti/[id]/attivita` | GET task, POST crea |
| `/api/progetti/[id]/tickets` | GET, POST collega, DELETE scollega |
| `/api/tickets/[id]/progetti` | GET progetti collegati, POST crea progetto dal ticket e lo collega |
| `/api/attivita` | GET eventi senza progetto, POST |
| `/api/attivita/[id]` | GET, PATCH, DELETE (con sync Google) |
| `/api/attivita/team` | GET, admin-only |
| `/api/agenti/proposte/*` | proposte agente → progetto |
| `/api/allegati`, `/api/allegati/[id]` | allegati di progetto e task (upload, elenco, download, delete) |

## Dati e logica

- `lib/progetti.ts` — CRUD, lista, collegamenti ticket, stati, codice
  `PRG-<ultime 6 cifre timestamp>`.
- `lib/progetto-card.ts` — modulo puro per le card: percentuale, tinta stabile,
  progetto "in evidenza".
- `lib/attivita.ts` — CRUD attività + sync Google in background.
- `lib/task-local.ts` — sezioni, sottoattività, commenti (**solo locali**).
- `lib/persone.ts` — primo nome in `responsabile`/`assegnatario`, altri in
  `persone` (JSON), max 10.
- Tabelle: `progetti`, `attivita`, `progetti_tickets`, `attivita_google`,
  `voci_tempo`, `agenti_proposte`, `allegati_file`.
- **Allegati**: `components/allegati/AllegatiPanel.tsx` è montato nel dettaglio
  progetto e nel drawer della task. Supporta file picker, drag&drop e
  incolla immagine (Ctrl+V); i file finiscono in `uploads/` e in
  `allegati_file` con `entita_tipo='progetto'|'attivita'`.

## Flussi

### Creazione

Modale → `POST /api/progetti` → validazione → `insertProgetto` → ricarica
lista/kanban. La combobox **Cliente** della modale interroga direttamente
`/api/clienti?q=...` (ricerca SQL su tutte le anagrafiche, non solo sui primi
risultati caricati), così trova anche clienti fuori dall'elenco iniziale.

### Persone

`PersoneCondivise` → `componiPersone` → `PATCH { responsabile, persone }` con
aggiornamento ottimistico e rollback.

### Task

`POST /api/progetti/[id]/attivita` → `insertAttivita` → sync Google in
background. Ogni modifica successiva passa da `PATCH /api/attivita/[id]`.

### Ticket collegati

Ricerca ticket → `POST /api/progetti/[id]/tickets`; il doppione è bloccato dal
vincolo UNIQUE e restituito come `409`.

### Progetto creato dal ticket

Dalla rail del ticket (`components/ticket/ProgettoTicketCard.tsx`) si può
creare un progetto precompilato dal ticket con
`POST /api/tickets/[id]/progetti`: il progetto viene creato e collegato in
un'unica operazione (rollback del progetto se il collegamento fallisce) e
compare subito tra i **Ticket collegati** del progetto. Dalla stessa card si
può anche collegare il ticket a un progetto esistente.

### Proposta agente

Una proposta creata dal Copilot diventa progetto + attività solo dopo
approvazione umana. Vedi [[Flussi/Proposta agente a progetto|Proposta agente a progetto]].

### Eliminazione

`deleteProgetto` cancella le attività passando da `deleteAttivita` (così Google
resta allineato) sotto le 25 attività; sopra soglia lascia tombstone
`DA_CANCELLARE` e la riconciliazione le smaltisce. Poi elimina collegamenti e
progetto in batch.

## Permessi

> [!warning] Nessun controllo di ruolo
> L'area Progetti è aperta a **qualsiasi operatore autenticato**: leggere,
> creare, modificare ed eliminare. Solo `/api/attivita/team` è admin-only.
> Le proposte sono visibili all'autore; l'admin vede tutte.

## Punti d'attenzione

> [!warning] Cose da sapere
> - **Sezioni, sottoattività, commenti e ticket "della task" sono solo stato
>   locale**: si perdono al refresh. Le sezioni non hanno una tabella DB.
> - Due creazioni nello stesso millisecondo possono collidere sul codice `PRG-…`.
> - Nel dettaglio il "Responsabile" è testo libero, mentre la creazione usa una
>   combobox operatori: possibile divergenza.
> - La percentuale è `null` con zero attività, non `0%`.
> - La stima "giorni lavorativi" esclude solo sabato/domenica, non i festivi.
> - Il dettaglio somma due fonti di tempo: minuti dei ticket e voci `voci_tempo`,
>   mostrate separate perché non omogenee.
> - Persone salvate come **nomi**, non id: rinominare un operatore non aggiorna
>   i riferimenti.
> - `PropostaProgettoCard` nel Copilot può approvare senza passare dal dettaglio;
>   se manca il cliente, l'approvazione fallisce.

## Collegamenti

- [[Flussi/Proposta agente a progetto|Proposta agente a progetto]] · [[Flussi/Google Calendar|Google Calendar]]
- [[Aree/AI e Agenti|AI e Agenti]] · [[Aree/Clienti|Clienti]]
- [[Modello dati/Panoramica e ER|Modello dati]]
