---
title: Ticket
aliases:
  - Ticket
  - Assistenza
tags:
  - area/ticket
verificato_al_commit: bc13d17
created: 2026-11-25
---

# Ticket

Il cuore dell'app: gestione completa del ticket di assistenza, dalla creazione
alla chiusura con rapportino.

> [!tip] Mobile
> Comportamento su smartphone di header, conversazione e composer:
> [[Architettura/Responsive e mobile|Responsive e mobile]].

## Pagine e componenti

| Cosa | Dove |
| --- | --- |
| Dettaglio pagina | `app/tickets/[id]/page.tsx` → `components/TicketPage.tsx` |
| Info cliente (popup) | `components/ticket/InfoClienteModal.tsx` |
| Header unico e azioni | `components/ticket/TicketHeader.tsx` |
| Barra comandi sticky | `components/ticket/TicketCommandBar.tsx` |
| Conversazione | `components/ticket/TicketConversazione.tsx` |
| Timeline attività | `components/ticket/TicketAttivita.tsx` |
| Chiusura (ticket chiusi) | `components/ticket/TicketChiusura.tsx` |
| Assegnatari multipli | `components/ticket/AssegnatariTicket.tsx` |
| Gestore tempo ticket | `components/ticket/GestoreTempoTicket.tsx` |
| Progetto dal ticket | `components/ticket/ProgettoTicketCard.tsx` |
| Card richiudibile | `components/ticket/Sezione.tsx` |
| Modali | `components/ui/Modal.tsx` |
| Assistente AI | `components/AssistenteTicket.tsx` (modalità `embedded`) |
| SLA admin | `app/admin/sla/page.tsx` |

## Layout del dettaglio

La pagina usa **tutta la larghezza disponibile** (nessun `max-w` centrale) con
gutter ridotti.

1. **Blocco superiore unico** (`TicketHeader`): breadcrumb/numerazione e badge
   (stato, priorità, SLA); titolo; **cliente cliccabile** che apre il popup
   `InfoClienteModal` (referente, email, telefono, stato Arca, link alla scheda
   cliente, Dati ERP); comandi rapidi (`Prendi in carico`, `Rispondi`, `Ignora
   mittente`, `Chiudi ticket`/`Riapri ticket`, `Elimina`, menu `⋯` dettagli
   sistema); riga di lavorazione compatta con **Stato**, **Priorità**,
   **Assegnatari** (multipli, tutti con lo stesso ruolo), **Scadenza** (solo
   data) e **Salva**. Sui ticket chiusi la riga di lavorazione sparisce e resta
   `Riapri ticket`; `Rispondi` non viene mostrato.
2. **Due colonne su desktop** (`xl:grid-cols-12`):
   - **colonna principale 8/12**: **Conversazione**
     (`TicketConversazione`) con la **risposta rapida sopra la timeline**: barra
     compatta di default (email al cliente o nota interna) espandibile con
     **Ingrandisci** per messaggi più lunghi, dove compaiono casella `Da:`,
     oggetto, menzioni, allegati/copia-incolla e textarea ridimensionabile; il
     pulsante **Riduci** torna alla barra piccola. Sui ticket chiusi il composer
     sparisce e resta l'avviso.
   - **rail laterale 4/12**: card **Cliente** (riepilogo, pulsante Dettagli e,
     se presente, **Chiamata dal centralino** con `tickets.telefono_chiamante`
     cliccabile/copiabile; dettagli in
     [[Integrazioni/Centralino e numero chiamante|Centralino e numero chiamante]]),
     card **Progetto** (progetti collegati, creazione progetto dal ticket e
     collegamento a progetto esistente), **Gestore Tempo**
     (`GestoreTempoTicket`) oppure **Chiusura** (`TicketChiusura`) sui chiusi,
     **Note Tecniche / Lavoro Svolto** con segmenti *Interne* e *Tecniche*,
     **Allegati** (`TicketAllegati`, sezione/tab sempre nella pagina),
     **Cronologia del Ticket** (`TicketAttività`) e **Assistente AI**
     (`AssistenteTicket`, chiuso di default).
3. **Conversazione stile WhatsApp** (dettagli in
   [[Flussi/Conversazione ticket|Conversazione ticket]]):
   - bolle con il messaggio **più recente in alto** e i precedenti a seguire;
     cliente a sinistra, nostre risposte a destra, note interne in ambra;
   - separatori per giorno; messaggi vecchi con "Carica messaggi precedenti" in
     fondo alla timeline;
   - risposta originale mostrata una sola volta (nessun banner duplicato
     "Ultimo messaggio dal cliente" né sezione "Registro Email");
   - testo citato/inoltrato nascosto dietro il toggle **"Mostra originale"**;
   - email automatiche come **voci compatte** cliccabili (aprono il modal con
     l'HTML completo); email manuali e aggiornamenti da nota mostrano il testo
     completo nella bolla.
4. La **Command bar sticky** (`TicketCommandBar`) compare quando il blocco
   superiore esce dallo schermo e resta a tutta larghezza: comandi rapidi
   (`Prendi in carico`, `Rispondi`, `Chiudi`/`Riapri`) e ancore a *Nuovo
   messaggio*, *Conversazione*, *Note tecniche*, *Allegati*, *Cronologia*.
5. **Ticket chiuso**: header in sola lettura con `Riapri ticket`; composer
   bloccato; la card **Chiusura** mostra data, tempo effettivo, rapportino e
   stato invio Arca al posto del Gestore Tempo. I contatti si possono ancora
   correggere dal popup cliente.

## Salvataggi

Sono separati di proposito:

| Azione | Campi |
| --- | --- |
| Salva (header) | stato, priorità, assegnatari, scadenza |
| Salva contatti (Cliente) | referente, telefono, email |
| Salva nota (Interne) | `tickets.note` |
| Salva nota tecnica | nota + allegati |

Prima un unico `handleSaveAll` scriveva stato, priorità, operatore, note e
contatti insieme: un salvataggio poteva modificare sezioni che l'utente non
stava guardando.

## API

| Route | Metodi | Note |
| --- | --- | --- |
| `/api/tickets` | GET, POST | lista filtrabile; creazione |
| `/api/tickets/[id]` | GET, PATCH, DELETE | dettaglio+SLA; cambio stato; delete definitivo |
| `/api/tickets/[id]/messages` | POST | messaggio interno, menzioni e allegati opzionali |
| `/api/tickets/[id]/notes` | POST | nota tecnica |
| `/api/tickets/[id]/notes/[noteId]` | PATCH, DELETE | modifica; delete admin |
| `/api/tickets/[id]/notes/[noteId]/send-email` | POST | invio nota al cliente |
| `/api/tickets/[id]/email` | GET, POST | log email; invio manuale con casella e allegati |
| `/api/tickets/[id]/allegati-email/[allegatoId]` | GET | download allegato di un messaggio (email o nota interna) |
| `/api/tickets/[id]/allegati` | GET, POST | elenco unificato allegati del ticket (email ricevute/inviate, note, upload diretti); upload diretto |
| `/api/tickets/[id]/allegati/[allegatoId]` | GET, DELETE | download unificato; eliminazione admin dei soli allegati caricati direttamente |
| `/api/tickets/[id]/ignora-mittente` | POST | aggiunge il mittente del ticket alla lista da ignorare (qualsiasi operatore) |
| `/api/tickets/[id]/collega-anagrafica` | POST | collega il ticket a un'anagrafica Arca e ricorda il mittente (qualsiasi operatore) |
| `/api/allegati`, `/api/allegati/[id]` | GET, POST, DELETE | allegati generici: bozze, progetti, attivit` |
| `/api/tracking` | GET | scheda pubblica del ticket da token (nessuna sessione) |
| `/api/tickets/[id]/assistente` | POST | riassunto/bozza/nota + ticket simili |
| `/api/tickets/[id]/progetti` | GET, POST | progetti collegati; crea progetto dal ticket e lo collega |
| `/api/uploads`, `/api/uploads/[id]` | POST, GET, DELETE | allegati |
| `/api/tempi*` | GET, POST, PATCH, DELETE | cronometro |

## Dati e logica

- `lib/tickets.ts` — CRUD, numerazione `TICK-%06d`, storico stati, contatti,
  eliminazione. Il contatore viene sempre portato almeno al massimo numero
  esistente, così un ticket creato fuori sequenza non blocca i successivi.
- `lib/sla.ts` — calcolo SLA su **minuti lavorativi** (orario, pausa, festivi).
- `lib/sla-config.ts` — configurazione in `impostazioni.sla_config`.
- `lib/allegati.ts` — whitelist MIME, nomi sanitizzati.
- `lib/allegati-ticket.ts` — elenco unificato allegati del ticket (da
  `allegati_ticket`, `allegati_messaggi`, `allegati_file` di messaggi/email e
  `allegati` delle note tecniche), creazione/eliminazione upload diretti e
  risoluzione sicura per il download; tabella `allegati_ticket`.
- `lib/email-body.ts` — pulizia corpo email: HTML→testo, rimozione citazioni/
  inoltri, estrazione del testo dai template di uscita (vedi
  [[Flussi/Conversazione ticket|Conversazione ticket]]).
- `lib/email.ts` + `lib/email-templates.ts` + `lib/email-log.ts` — invio, log e
  `email_log.corpo_testo` (testo semplice del messaggio).
- `lib/inbox-thread.ts` + `lib/allegati-inbox.ts` — raggruppamento per thread e
  allegati delle email in coda (vedi
  [[Flussi/Email in attesa e thread|Email in attesa e thread]]).
- `lib/tracking.ts` — token del link pubblico, timeline e proiezione sicura.
- `lib/rapportini.ts` — generazione alla chiusura.
- Tabelle: `tickets`, `ticket_assegnatari`, `messages`, `technical_notes`,
  `allegati`, `tickets_storico_stati`, `email_log`, `voci_tempo`,
  `rapportini`, `notifications`, `registro_attivita`.

## Flussi

### Creazione

`POST /api/tickets` valida cliente/sommario/descrizione, estrae email e telefono
dal testo (`lib/contatti.ts`), genera id e numero. `createTicket` fa un batch:
contatore + ticket + primo messaggio + storico. Poi notifica e, se c'è
un'email valida, autorisposta (registrata in `email_log`).

> [!note] Chiamate generiche
> Le chiamate al centralino senza descrizione non creano più ticket `Generico`:
> diventano avvisi in [[Aree/Richieste di contatto|Richieste di contatto]].
> Dettagli in [[Integrazioni/Centralino e numero chiamante|Centralino e numero chiamante]].

### Presa in carico

`PATCH` con `stato=IN_CORSO`; se manca l'operatore, il server assegna quello
della sessione. La transizione imposta `data_inizio_lavoro` e
`preso_in_carico_il` con `COALESCE`.

### Note tecniche ed email

La nota ha `titolo` e `soluzione` obbligatori. Dopo la creazione la UI propone
di inviare al cliente un testo "cliente-friendly": l'invio passa da
`send-email`, allega i file della nota e usa la casella che ha ricevuto la mail
del ticket.

### Cambio stato ed email automatiche

Dopo un `PATCH` con `stato`, in background (solo se lo stato cambia davvero):

| Transizione | Email |
| --- | --- |
| `NUOVO → IN_CORSO` | presa in carico |
| `→ RISOLTO` | ticket risolto, con invito a segnalare se persiste |
| `→ CHIUSO` | chiusura con note tecniche e allegati |
| `CHIUSO`/`RISOLTO → IN_CORSO` o `→ NUOVO` | riapertura |
| altri stati | nessuna email |

Ogni email al cliente include il pulsante **"Segui l'avanzamento del ticket"**
con il link pubblico `/traccia/<token>` (vedi
[[Flussi/Tracciamento ticket e email al cliente|Tracciamento ticket e email al cliente]]).
Il token è generato alla prima email e riusato per tutte le successive.

Le email automatiche si possono sospendere con
`EMAIL_AUTOMATICHE_DISATTIVATE=true`; quelle manuali restano attive.

### Escalation ticket prioritari

Un loop del **worker** (`lib/escalation.ts`, intervallo
`ESCALATION_POLL_INTERVAL_MS`, default 15 min) controlla i ticket `IN_CORSO`
assegnati con priorità in `ESCALATION_PRIORITA` (default `ALTA`). Quando la
risoluzione SLA è entro 120 minuti o già superata:

- crea una **notifica per il solo operatore assegnato** (`destinatario_id`);
- la dashboard mostra il **pannello critico** in cima e il conteggio nei KPI;
- la notifica non si ripete per lo stesso ticket prima di
  `ESCALATION_RIPETI_ORE` (default 12).

La soglia è quella configurata in **Admin → SLA** (`risoluzioneMinuti` per
priorità): abbassarla fa partire prima l'escalation. Dettagli in
[[Flussi/Escalation ticket prioritari|Escalation ticket prioritari]].

### Chiusura

Il `PATCH` che porta a `CHIUSO` (o che corregge le ore di un ticket già chiuso)
chiama `generaRapportinoDaTicket`. Vedi [[Flussi/Chiusura e rapportino|Chiusura e rapportino]].

### Leggere le email inviate

Nella timeline della conversazione le email manuali e gli aggiornamenti da nota
mostrano il **testo completo** nella bolla; le email automatiche compaiono come
voci compatte. In entrambi i casi si può aprire `EmailInviataModal`, che mostra
tipo, stato, data, destinatario, oggetto e il **corpo HTML completo** in un
iframe `sandbox` senza script. Il corpo HTML viene da `email_log.corpo`, il testo
semplice da `email_log.corpo_testo` (fallback: estrazione dal template). Non
servono modifiche a DB/API per la visualizzazione; il mittente (`Da`) non è
salvato in `email_log` e non viene mostrato.

### Collegamento all'anagrafica Arca

L'header del ticket mostra un badge `Arca <cd_cf>` se il ticket/ mittente è
collegato a un'anagrafica attiva, altrimenti `Non collegato ad Arca` o
`Cliente locale · non in Arca`. Il pannello **Cliente** della colonna destra è
colorato in tono di attenzione quando il cliente non è collegato ad Arca e
contiene il pulsante **Collega ad anagrafica Arca**: apre
`CollegaAnagraficaModal`, cerca tra i clienti attivi con `arca_cd_cf`
(`GET /api/clienti?q=...&solo_arca=1`) e chiama
`POST /api/tickets/[id]/collega-anagrafica`. Sul ticket vengono aggiornati
`cliente_id` e `cliente = ragione_sociale Arca`; se il ticket ha un'email valida
e l'opzione è selezionata, viene creata anche la corrispondenza in
`clienti_contatti` (con gestione del conflitto se l'email è già collegata a
un'altra anagrafica). Il dettaglio **Dati ERP** usa il collegamento risolto da
`GET /api/clienti/collegamento` e mostra il codice Arca. Dettagli in
[[Aree/Clienti|Clienti]].

### Mittente da ignorare

Nell'header del ticket, accanto a **Rispondi**, c'è **Ignora mittente** (con
conferma in due passi): qualsiasi operatore può aggiungere l'indirizzo del
ticket a `email_mittenti_ignorati` chiamando `POST
/api/tickets/[id]/ignora-mittente`. L'operazione è idempotente (se il mittente o
il suo dominio sono già ignorati lo segnala) e registra
`email.mittente_ignorato_da_ticket`. Le email successive di quel mittente non
creeranno nuovi ticket; il ticket corrente non viene toccato.

### Allegati

- **Tab Allegati** (`components/ticket/TicketAllegati.tsx`, sezione `#allegati`):
  elenco unificato di tutti gli allegati del ticket con origine (email ricevuta,
  email inviata, nota interna, nota tecnica, caricato), data, dimensione,
  contesto e download. Consente l'**upload diretto** (pulsante, drag&drop o
  incolla immagine) nella tabella `allegati_ticket`; upload bloccato sui ticket
  `CHIUSO`. Gli allegati caricati direttamente sono eliminabili solo da admin.
  I file vivono sempre in `uploads/` con le regole MIME/sanitizzazione comuni.

Upload max 10 MB, MIME derivato dall'estensione, salvataggio in
`uploads/<uuid>.<ext>`. Download con MIME ricalcolato e CSP sandbox.
Eliminazione allegati nota (`/api/uploads/[id]`) solo admin; gli allegati
generici (`/api/allegati/[id]`) si eliminano da qualsiasi operatore
autenticato.

- **Composer della conversazione**: sia le email sia le note interne possono
  avere allegati, caricati come temporanei e collegati al messaggio/email al
  salvataggio. Si allegano file con il pulsante, trascinamento o incollando
  un'immagine (Ctrl+V) nell'area di testo.
- **Card Email** del ticket: stesso selettore allegati.
- **Email in uscita**: gli allegati vengono passati a `sendEmail` (SMTP o
  Gmail OAuth) e restano collegati a `email_log`.
- **Email in ingresso**: gli allegati del cliente sono salvati in
  `allegati_messaggi` e mostrati sotto il messaggio nella conversazione; il
  download passa da `/api/tickets/[id]/allegati-email/[allegatoId]`.
- **Note interne**: gli allegati sono in `allegati_file` con
  `entita_tipo='messaggio'` e compaiono nella timeline come quelli delle
  email.

### SLA

Obiettivi per priorità in minuti lavorativi (default: ALTA 60/480, MEDIA
240/1440, BASSA 480/2880). La presa e la risoluzione sono calcolate con
`valutaSla`; "in scadenza" entro 120 minuti. Config solo admin.

### Assegnatari multipli

Un ticket può avere più assegnatari **tutti con lo stesso ruolo**
(`ticket_assegnatari`). La colonna storica `tickets.operatore` /
`operatore_id` resta sincronizzata con il primo assegnatario per compatibilità
con query, template email e dati storici. `PATCH /api/tickets/[id]` accetta
`assegnatari_ids` (insieme completo) e mantiene i campi legacy `operatore` per i
client vecchi; `Prendi in carico` aggiunge l'operatore corrente, `Rilascia` lo
toglie (se restano altri il ticket resta nel loro stato). Tutti gli assegnatari
ricevono notifiche (email in ingresso, cambi stato/priorità, riaperture,
escalation) e il ticket compare in **I miei ticket** per ciascuno di loro.
L'assegnazione diretta è disponibile sia dall'header/command bar del ticket
(pulsante rapido **Assegna** → `components/ticket/AssegnaTicketModal.tsx`) sia
dalle righe di **Ticket in arrivo** in dashboard: si scelgono uno o più
operatori e il PATCH invia `assegnatari_ids` senza obbligare a prendere prima in
carico il ticket; se il ticket non è già `IN_CORSO` viene portato in `IN_CORSO`.
I pulsanti rapidi dell'header e della command bar usano bordo/scuro e ombra
leggera per staccarsi dal fondo chiaro.

### Scadenza

`tickets.data_scadenza` è una data manuale (`YYYY-MM-DD`, solo data), impostata
dalla riga di lavorazione dell'header e mostrata in testata e nelle liste con
evidenza se superata. Non sostituisce lo SLA calcolato.

### Gestore tempo

La sezione **Gestore Tempo** usa `GestoreTempoTicket`: mostra tutte le voci
`voci_tempo` del ticket (anche di altri operatori), il totale delle voci chiuse
e il dettaglio per operatore. Comandi: **Avvia timer**, **Pausa** (chiude e
salva il segmento; poi **Riprendi** ne apre uno nuovo), **Stop e salva**,
eliminazione delle proprie voci chiuse e **Usa totale come tempo effettivo**.
Più operatori possono avere voci aperte sullo stesso ticket. Alla chiusura, se
`tempo_effettivo_minuti` non è inserito a mano, viene valorizzato con la somma
delle voci chiuse (`totaleMinutiTicket` in `lib/tempi.ts`).

### Progetto dal ticket

La card **Progetto** nella rail mostra i progetti collegati
(`progetti_tickets`) e permette di creare un progetto direttamente dal ticket
con una modale precompilata (nome, descrizione, cliente, priorità, responsabile,
date, note). `POST /api/tickets/[id]/progetti` crea progetto e collegamento in
un'unica operazione; in caso di errore il progetto non resta orfano. Dalla
stessa card si può anche collegare il ticket a un progetto esistente.

### Ticket chiusi in dashboard

Nella dashboard il pannello **I miei ticket** ha il filtro locale
**Aperti / Chiusi / Tutti** (`?includi_chiusi=1` per “Tutti”); i ticket chiusi
restano apribili e mostrano la card Chiusura.

## Permessi

- Lettura e modifica: qualsiasi operatore autenticato (nessun filtro di
  ownership sul dettaglio). Gli assegnatari multipli sono gestibili da qualsiasi
  operatore autenticato.
- Lista default non-admin: propri ticket (come assegnatario, anche tra più
  assegnatari) + `NUOVO` non assegnati.
- `DELETE` ticket: qualsiasi operatore autenticato (fase di test), con vincolo
  Arca; `DELETE` nota/allegato e configurazione SLA: solo admin.
- Creazione broadcast notification: solo admin.

## Punti d'attenzione

> [!warning] Comportamenti non ovvi
> - Un ticket chiuso **non è immutabile lato API**: la UI nasconde i form, ma
>   `PATCH` accetta modifiche e può riaprirlo.
> - `PATCH/DELETE` di una nota usano solo `noteId` e **non verificano** che la
>   nota appartenga al ticket nell'URL.
> - Un non-admin che passa `operatore=TUTTI` vede i ticket di tutti: il default
>   è "miei + non assegnati", ma il parametro esplicito apre.
> - Il canale `telefono` viene impostato dal server MCP del centralino, che
>   scrive il numero del chiamante in `tickets.telefono_chiamante`; il canale
>   non è ancora mostrato come badge nella UI.
> - `tickets_storico_stati` è scritto ma non esposto in UI/API: serve al tasso
>   di riapertura del cruscotto.
> - Gli allegati dei messaggi (`allegati_messaggi` per le email in ingresso e
>   `allegati_file` per le note interne) si scaricano da
>   `/api/tickets/[id]/allegati-email/[allegatoId]`; anche le email in uscita
>   possono avere allegati.
> - Alla chiusura `tempo_stimato_minuti` è calcolato da `data_inizio_lavoro` e
>   adesso, non dalle voci del cronometro; `tempo_effettivo_minuti` viene invece
>   valorizzato dalla somma delle voci chiuse se manca un valore manuale. Il
>   rapportino privilegia `tempo_effettivo`, poi le voci, poi lo stimato.
> - `tickets.operatore` / `operatore_id` sono un valore legacy sincronizzato con
>   il primo assegnatario: non rappresentano più l'unico assegnatario.
> - Il rapportino si genera solo per `CHIUSO`, non per `RISOLTO`.
> - La conversazione mostra la timeline unificata; la vecchia card **Email** è
>   stata rimossa e sostituita dalle voci email nella conversazione.
> - Gli aggiornamenti generano notifiche in **`/notifiche`**; la riga in
>   dashboard mostra il pallino "Aggiornato" finché il ticket non viene aperto
>   (o la notifica non viene segnata letta). Le risposte del cliente non lette
>   mostrano il badge dedicato **Risposta cliente** e sono filtrabili dal chip
>   **Risposte cliente** dei pannelli dashboard.

## Collegamenti

- [[Flussi/Email a ticket|Email a ticket]] · [[Flussi/Conversazione ticket|Conversazione ticket]] · [[Flussi/Email in attesa e thread|Email in attesa e thread]] · [[Integrazioni/Centralino e numero chiamante|Centralino e numero chiamante]] · [[Flussi/Tracciamento ticket e email al cliente|Tracciamento ticket e email al cliente]] · [[Flussi/Escalation ticket prioritari|Escalation ticket prioritari]] · [[Flussi/Chiusura e rapportino|Chiusura e rapportino]]
- [[Aree/Report ore|Report ore]] · [[Aree/Rapportini|Rapportini]]
- [[Architettura/Sicurezza e segreti|Sicurezza e segreti]] · [[Modello dati/Panoramica e ER|Modello dati]]
