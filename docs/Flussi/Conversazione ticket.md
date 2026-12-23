---
title: Conversazione ticket
aliases:
  - Conversazione ticket
  - Thread ticket
tags:
  - flusso
verificato_al_commit: 8a7d0e6
created: 2026-12-21
---

# Conversazione ticket

Come viene mostrata e ripulita la conversazione nella pagina di dettaglio del
ticket (`components/TicketPage.tsx` → `components/ticket/TicketConversazione.tsx`).

## Layout scelto

La pagina di dettaglio usa **due colonne su desktop** (da confermare in futuro):

- **colonna principale 8/12**: la conversazione, con la risposta rapida in cima
  alla card, sopra la timeline (`id="email"`, usato anche dalla command bar); la
  barra è compatta di default e si espande con **Ingrandisci** per messaggi più
  lunghi (oggetto, casella, allegati, nota interna e textarea ridimensionabile);
- **rail laterale 4/12**: card Cliente, Gestore Tempo / Chiusura, Note Tecniche,
  Cronologia e Assistente AI.

Su schermi più piccoli le colonne si impilano: prima la conversazione, poi il
rail. L'header del ticket e i messaggi di errore restano a tutta larghezza.

## Timeline stile WhatsApp

- Ogni messaggio mostra **solo il corpo**, con il **più recente in alto** e i
  precedenti a seguire, con separatori per giorno.
- Email del cliente e note a sinistra, risposte nostre a destra; le note interne
  hanno una colorazione ambra e l'etichetta "Nota interna".
- **Nessuna duplicazione**: la richiesta originale compare come prima bolla solo
  se non coincide già con il primo messaggio; il vecchio banner "Ultimo messaggio
  dal cliente" e la sezione "Registro Email" sono stati rimossi.
- Le **email automatiche** (autoriposta, presa in carico, risoluzione,
  riapertura, chiusura) sono righe compatte cliccabili che aprono il modal con
  l'HTML completo; le email manuali e gli aggiornamenti da nota mostrano invece
  il testo completo nella bolla.
- I messaggi più vecchi si caricano con "Carica messaggi precedenti" in fondo
  alla timeline (blocchi di 20).
- La risposta rapida è dentro la card della conversazione, **sopra la
  timeline**: riga compatta con textarea, pulsante **Ingrandisci** e **Invia**;
  espandendola compaiono i controlli completi (Email al cliente / Nota interna,
  casella mittente, oggetto, menzioni, allegati e textarea alta ridimensionabile)
  con il pulsante **Riduci** per tornare alla barra piccola.

## Pulizia del corpo

Modulo condiviso: `lib/email-body.ts`.

- `htmlToPlainText`: converte HTML in testo preservando paragrafi e a capo.
- `analizzaCorpoEmail`: separa il testo nuovo dalla parte citata/inoltrata e
  restituisce `{ testo, originale, citato, haCitazioni }`. Riconosce:
  - righe `>`;
  - `Il giorno ... ha scritto:` / `On ... wrote:`;
  - intestazioni Outlook/Apple (`Da:`/`From:` + `Inviato:`/`Sent:` + `A:`/`To:` + `Oggetto:`/`Subject:`);
  - `---------- Forwarded message ---------`, `Begin forwarded message:`, `Messaggio inoltrato`, `Scritto da:`.
- `estraiCorpoEmailLog`: per le email in uscita usa `email_log.corpo_testo` se
  presente; per i record storici isola il blocco del messaggio nel template
  HTML (marker `data-email-body` o fallback `white-space:pre-wrap`).

In ingresso il messaggio resta salvato integrale in `messages.contenuto`; la
pulizia avviene in visualizzazione, così il toggle **"Mostra originale"** può
mostrare la parte citata/inoltrata anche sui messaggi storici.

In uscita, le route di invio manuale e di invio nota salvano il testo scritto
dall'operatore in `email_log.corpo_testo` (nuova colonna additiva). I template
`emailManuale` e `emailAggiornamentoCliente` marcano il blocco con
`data-email-body="true"`.

Il classificatore di triage (`lib/email-classifier.ts`) riusa
`analizzaCorpoEmail`.

## Test

`lib/__tests__/email-body.test.ts` copre HTML, citazioni Gmail IT/EN, Outlook,
inoltro, righe `>`, messaggio senza citazioni, estrazione da `corpo_testo` e dai
template storici.

## Collegamenti

- [[Aree/Ticket|Ticket]]
- [[Flussi/Email a ticket|Email a ticket]]
