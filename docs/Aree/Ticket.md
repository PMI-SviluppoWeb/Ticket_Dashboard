---
title: Ticket
aliases:
  - Ticket
  - Assistenza
tags:
  - area/ticket
verificato_al_commit: d95ed16
created: 2026-11-25
---

# Ticket

Il cuore dell'app: gestione completa del ticket di assistenza, dalla creazione
alla chiusura con rapportino.

## Pagine e componenti

| Cosa | Dove |
| --- | --- |
| Dettaglio pagina | `app/tickets/[id]/page.tsx` → `components/TicketPage.tsx` |
| Header sticky | `components/ticket/TicketHeader.tsx` |
| Command bar sticky | `components/ticket/TicketCommandBar.tsx` |
| Conversazione | `components/ticket/TicketConversazione.tsx` |
| Timeline attività | `components/ticket/TicketAttivita.tsx` |
| Chiusura (ticket chiusi) | `components/ticket/TicketChiusura.tsx` |
| Card richiudibile | `components/ticket/Sezione.tsx` |
| Modali | `components/ui/Modal.tsx` |
| Assistente AI | `components/AssistenteTicket.tsx` (modalità `embedded`) |
| SLA admin | `app/admin/sla/page.tsx` |

## Layout del dettaglio

Il dettaglio è diviso in **header sticky + colonna principale + rail**:

- **Header**: numero, titolo, stato, priorità, SLA, azioni (`Rispondi`,
  `Chiudi ticket`, `Riapri ticket`, **Elimina** con conferma, menu `⋯` con
  dettagli sistema). La modifica di **stato / priorità / operatore** sta qui,
  con un solo `Salva`.
- **Layout (reference 2026-12)**: griglia unica a 12 colonne su desktop e una
  colonna su mobile. In alto **Info Cliente** (sinistra) e **Gestore Tempo**
  (destra); sotto **Conversazione** (8/12) e **Nuovo Messaggio** (4/12); poi a
  tutta larghezza **Note Tecniche / Lavoro Svolto** e **Cronologia del Ticket**;
  in fondo l'**Assistente AI** chiuso di default. Il vecchio `Registro Email`
  resta disponibile in fondo, chiuso di default.
- **Info Cliente**: chiusa di default; si apre dal titolo della card. Contiene
  contatti modificabili, stato collegamento Arca (colorato in attenzione se non
  collegato), `Apri scheda cliente` e `Dati ERP`.
- **Gestore Tempo**: chiusa di default; nell'header compatto mostra già il
  pulsante **Avvia timer** (o **Ferma** con cronometro live se in corso) anche a
  sezione chiusa. Aperta contiene timer, inizio lavoro e durata apertura; per i
  ticket chiusi al suo posto compare la card **Chiusura**.
- **Nuovo Messaggio** (`components/ticket/TicketComposer.tsx`): card dedicata
  nella colonna destra con due modalità: **Email al cliente** (default, invio
  reale via SMTP/Gmail API, casella `Da:`, allegati/copia-incolla) e **Nota
  interna** (menzioni). Sui ticket chiusi mostra un avviso e non invia.
- **Conversazione**: la **Richiesta originale** è un blocco selezionabile
  (chiuso di default se ci sono altri messaggi, aperto se è l'unico). Sopra la
  timeline compare in evidenza, in colore blu distinto dalle email/note
  dell'operatore (scuro), l'**Ultimo messaggio dal cliente**. La timeline è
  ordinata dal più recente, mostra email ricevute, email inviate (`email_log`,
  cliccabili per il corpo completo) e note interne; sono presenti il contatore
  delle conversazioni, la paginazione (Prec/Succ, 1/3/5 per pagina) e il
  selettore `Vai a` per aprire una singola conversazione. Allegati scaricabili
  dal ticket. Vedi [[Flussi/Notifiche e comunicazioni|Notifiche e comunicazioni]].
- **Note Tecniche / Lavoro Svolto**: card a tutta larghezza con due segmenti:
  *Interne* (nota libera) e *Tecniche* (form + elenco + allegati); il form si
  apre solo su richiesta.
- **Cronologia del Ticket**: timeline degli eventi a tutta larghezza in fondo.
- **Command bar sticky**: compare quando l'header esce dallo schermo; sub-nav
  (Cliente, Conversazione, Nuovo messaggio, Note tecniche, Cronologia) e azioni
  rapide (`Prendi in carico`, `Rispondi`, `Chiudi`/`Riapri`).

**Ticket chiuso**: header in sola lettura con `Riapri ticket`; il rail mostra
la card **Chiusura** (data, tempo effettivo, rapportino e stato invio Arca) al
posto di Lavorazione; composer, form note ed email restano disponibili solo in
lettura o nascosti. I contatti si possono ancora correggere.

## Salvataggi

Sono separati di proposito:

| Azione | Campi |
| --- | --- |
| Salva (header) | stato, priorità, operatore |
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
| `/api/tickets/[id]/ignora-mittente` | POST | aggiunge il mittente del ticket alla lista da ignorare (qualsiasi operatore) |
| `/api/tickets/[id]/collega-anagrafica` | POST | collega il ticket a un'anagrafica Arca e ricorda il mittente (qualsiasi operatore) |
| `/api/allegati`, `/api/allegati/[id]` | GET, POST, DELETE | allegati generici: bozze, progetti, attivit` |
| `/api/tracking` | GET | scheda pubblica del ticket da token (nessuna sessione) |
| `/api/tickets/[id]/assistente` | POST | riassunto/bozza/nota + ticket simili |
| `/api/uploads`, `/api/uploads/[id]` | POST, GET, DELETE | allegati |
| `/api/tempi*` | GET, POST, PATCH, DELETE | cronometro |

## Dati e logica

- `lib/tickets.ts` — CRUD, numerazione `TICK-%06d`, storico stati, contatti,
  eliminazione. Il contatore viene sempre portato almeno al massimo numero
  esistente, così un ticket creato fuori sequenza non blocca i successivi.
- `lib/sla.ts` — calcolo SLA su **minuti lavorativi** (orario, pausa, festivi).
- `lib/sla-config.ts` — configurazione in `impostazioni.sla_config`.
- `lib/allegati.ts` — whitelist MIME, nomi sanitizzati.
- `lib/email.ts` + `lib/email-templates.ts` + `lib/email-log.ts` — invio e log.
- `lib/tracking.ts` — token del link pubblico, timeline e proiezione sicura.
- `lib/rapportini.ts` — generazione alla chiusura.
- Tabelle: `tickets`, `messages`, `technical_notes`, `allegati`,
  `tickets_storico_stati`, `email_log`, `voci_tempo`, `rapportini`,
  `notifications`, `registro_attivita`.

## Flussi

### Creazione

`POST /api/tickets` valida cliente/sommario/descrizione, estrae email e telefono
dal testo (`lib/contatti.ts`), genera id e numero. `createTicket` fa un batch:
contatore + ticket + primo messaggio + storico. Poi notifica e, se c'è
un'email valida, autorisposta (registrata in `email_log`).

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

Nella timeline della conversazione e nella card **Email** del ticket ogni email
inviata (manuale e automatica) è cliccabile e apre `EmailInviataModal`: mostra
tipo, stato, data, destinatario, oggetto e il **corpo HTML completo** in un
iframe `sandbox` senza script. La timeline mostra anche un'anteprima testuale
delle email automatiche. Il corpo viene da `email_log.corpo`, già restituito
da `GET /api/tickets/[id]/email`; non servono modifiche a DB/API. Il mittente
(`Da`) non è salvato in `email_log` e non viene mostrato.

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

## Permessi

- Lettura e modifica: qualsiasi operatore autenticato (nessun filtro di
  ownership sul dettaglio).
- Lista default non-admin: propri ticket + `NUOVO` non assegnati.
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
> - Il canale `telefono` è ammesso dal tipo ma non viene mai impostato; la UI
>   non mostra il canale.
> - `tickets_storico_stati` è scritto ma non esposto in UI/API: serve al tasso
>   di riapertura del cruscotto.
> - Gli allegati dei messaggi (`allegati_messaggi` per le email in ingresso e
>   `allegati_file` per le note interne) si scaricano da
>   `/api/tickets/[id]/allegati-email/[allegatoId]`; anche le email in uscita
>   possono avere allegati.
> - Alla chiusura `tempo_stimato_minuti` è calcolato da `data_inizio_lavoro` e
>   adesso, non dalle voci del cronometro; il rapportino privilegia
>   `tempo_effettivo`, poi le voci, poi lo stimato.
> - Il rapportino si genera solo per `CHIUSO`, non per `RISOLTO`.
> - La conversazione mostra la timeline unificata; nella rail resta anche la
>   card **Email** come registro rapido degli invii.
> - Gli aggiornamenti generano notifiche in **`/notifiche`**; la riga in
>   dashboard mostra il pallino "Aggiornato" finché il ticket non viene aperto
>   (o la notifica non viene segnata letta).

## Collegamenti

- [[Flussi/Email a ticket|Email a ticket]] · [[Flussi/Tracciamento ticket e email al cliente|Tracciamento ticket e email al cliente]] · [[Flussi/Escalation ticket prioritari|Escalation ticket prioritari]] · [[Flussi/Chiusura e rapportino|Chiusura e rapportino]]
- [[Aree/Report ore|Report ore]] · [[Aree/Rapportini|Rapportini]]
- [[Architettura/Sicurezza e segreti|Sicurezza e segreti]] · [[Modello dati/Panoramica e ER|Modello dati]]
