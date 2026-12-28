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
verificato_al_commit: bc13d17
created: 2026-12-14
---

# Notifiche e comunicazioni

Centro unico degli **aggiornamenti dell'operatore loggato**: aggiornamenti ticket,
richieste di contatto generiche, menzioni nelle note e messaggi interni tra
operatori. La pagina è `/notifiche` (non "Posta in arrivo", che è già `/inbox`
per il triage email). L'area Notifiche ha due tab: **Notifiche** e **Richieste
di contatto** (`/richieste-contatto`); quest'ultima raccoglie le chiamate
generiche senza richiesta specifica, fuori dai ticket
([[Aree/Richieste di contatto|Richieste di contatto]]).

## Pagina Notifiche

Pagina a tutta larghezza con una riga di KPI e tre colonne:

- **KPI** (card piccole): **Non lette** (totale), **Messaggi**, **Menzioni**,
  **Ticket**, **Richieste** (di contatto). I conteggi escludono i messaggi
  scritti dall'operatore.
- **Sinistra — Notifiche**: tutte le notifiche ricevute (sistema, ticket,
  menzioni, messaggi) con filtro **Tutte / Non lette**, “Segna tutte” e
  caricamento progressivo (“Carica altre”, 100 alla volta). Click su un
  messaggio → apre il thread nel pannello Chat; su menzione/ticket → ticket.
  Le notifiche **Email da verificare** (`tipo='triage'`, collegate a
  `email_inbox_id`) aprono il **dettaglio email** con gli stessi comandi della
  Posta in arrivo: **Crea ticket**, **Aggancia a ticket**, **Ignora** (e
  **Recupera** se già ignorata), riusando `InboxDettaglio` e
  `POST /api/inbox/[id]/azione`. Deep link `?email=<id>`; per le notifiche
  storiche senza collegamento si apre `/inbox?stato=da_verificare`.
- **Centro — Urgenti, Menzioni e Ticket**: in cima compare il riquadro chiuso
  **Ticket urgenti non ancora lavorati** (se presenti): ticket `ALTA` aperti,
  miei o non assegnati; al clic si apre un **pop-up** con l'elenco e ogni riga
  apre il ticket (stesso componente della dashboard, `TicketUrgentiBanner`).
  Sotto, Menzioni (ultime 8, anche lette, con pallino per le non lette) e
  Ticket (una riga per ticket, l'ultimo aggiornamento). Il pannello **Ticket**
  contiene solo le notifiche ticket e ha i filtri **Nuovi / Assegnati / Team**:
  - `Nuovi` mostra le notifiche dei nuovi ticket arrivati (`tipo='nuovo_ticket'`);
  - `Assegnati` (default) mostra le notifiche dei ticket presi in carico
    dall'operatore loggato (`tickets.operatore_id`, fallback sul nome per i
    dati storici);
  - `Team` mostra tutte le notifiche dei ticket non eliminati del team,
    compresi gli eventuali ticket non ancora assegnati;
  - in tutti i casi sono escluse le notifiche generate dalle azioni
    dell'operatore stesso; il contatore `conteggi.ticket` e il KPI Ticket
    seguono lo scope selezionato.
- **Destra — Chat**: elenco delle conversazioni interne (controparte/comunicato,
  ultimo messaggio, non letti) e **+ Nuova chat**. Il thread e il form di nuova
  chat si aprono dentro lo stesso pannello, senza cambio pagina. L'oggetto di
  una nuova chat è automatico (“Chat con <nome>”, “Comunicato a tutti” per il
  broadcast admin). Deep link `?thread=<id>` supportato.
- I pannelli hanno altezza fissa su desktop e scroll interno; su mobile si
  impilano.

## Flusso

| Evento | Cosa succede |
| --- | --- |
| Nuova email su ticket esistente | `insertMessage` aggiorna l'ultima attività (`touchTicket`); notifica a tutti gli assegnatari (o admin se non assegnato); il ticket risale in dashboard |
| Nuova email in attesa di verifica | notifica `Email da verificare` (`tipo='triage'`, `email_inbox_id`) agli operatori con accesso alla casella + admin; click → dettaglio email con azioni di triage |
| Chiamata generica senza descrizione | MCP Ticket inserisce `richieste_contatto` + notifica broadcast `categoria='richiesta_contatto'` (`tipo='nuova_richiesta_contatto'`, `richiesta_contatto_id`); click → `/richieste-contatto`; la card in dashboard mostra le prime da gestire |
| Cambio stato/priorità/assegnatari | una notifica consolidata per salvataggio a tutti gli assegnatari (o admin), mai all'autore |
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
- Le notifiche di risposta cliente (`tipo='aggiornamento_ticket'` o
  `'riapertura'`) non lette accendono il badge **Risposta cliente** in
  dashboard (`ha_risposta_cliente`), con data/ora dell'ultima risposta; gli
  aggiornamenti generati dagli operatori (`ticket_aggiornato`) restano sul solo
  pallino generico. Il filtro `?risposta_cliente=1` mostra solo i ticket con
  risposte cliente non lette.

## Categorie e destinatari

- `sistema`: notifiche generali.
- `ticket`: aggiornamenti ticket / riaperture / email in ingresso.
- `menzione`: qualcuno ti ha menzionato in una nota.
- `messaggio`: messaggio interno.
- `richiesta_contatto`: nuova richiesta di contatto generica (es. chiamata
  senza richiesta specifica). La lettura è per operatore; lo stato
  `DA_GESTIRE` / `GESTITA` della richiesta è invece condiviso.

Destinatari predefiniti per gli aggiornamenti ticket: **tutti gli assegnatari**
(`ticket_assegnatari`); se il ticket non è assegnato, **tutti gli admin attivi**.
Se non esiste un admin, la notifica diventa broadcast (`destinatario_id NULL`).
Le notifiche `Email da verificare` vanno agli operatori con accesso alla casella
(`caselle_operatori`) più gli admin.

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
- Il thread si apre dal pannello Chat di `/notifiche` e da `?thread=<id>`.
- Aprire un thread segna letti tutti i suoi messaggi.

## Lettura e badge

- La lettura è **per operatore** (`notifications_lette`), non globale.
- Il badge in sidebar/campanella è il conteggio delle non lette, esclusi i
  messaggi scritti dall'operatore.
- `NotificheProvider` (`components/NotificheProvider.tsx`) fa un solo polling
  ogni 30 s e alimenta campanella, badge e pagina; il polling continua anche a
  scheda in background così pop-up e pallino sulla scheda compaiono mentre si
  guarda un'altra pagina del browser. Quando arrivano nuove notifiche mostra
  **pop-up in-app globali** (chiudibili, cliccabili per aprire ticket/thread) e
  aggiorna titolo e favicon della scheda con pallino e conteggio non letti; in
  Electron invia anche toast/badge desktop.

## API

| Route | Metodi | Note |
| --- | --- | --- |
| `/api/notifications/panoramica` | GET | una richiesta per pagina Notifiche: `conteggi`, `notifiche` (filtro `filtro=tutte|non_lette`), `menzioni`, `ticket` (deduplicati, filtro `ticket_scope=nuovi|assegnati|team`, default `assegnati`), `ticket_urgenti`, `chat` (riepilogo thread) |
| `/api/notifications` | GET, PATCH, POST | GET filtra `categoria`, `solo_non_lette`, `ticket_id`, `thread_id`, `includi_inviati`, paginazione; PATCH segna tutte (o per ticket/thread); POST broadcast admin |
| `/api/notifications/[id]` | PATCH | segna letta una notifica |
| `/api/messaggi` | POST | invio 1:1 o broadcast (admin) |
| `/api/messaggi/[threadId]` | GET | thread + mark read |
| `/api/tickets/[id]/messages` | POST | messaggio interno, `menzioni` opzionali |
| `/api/tickets/[id]/notes` | POST | nota tecnica, `menzioni` opzionali |
| `/api/richieste-contatto` | GET | elenco e conteggi delle richieste di contatto (`stato=da_gestire|gestite`, `limit`, `offset`) |
| `/api/richieste-contatto/[id]` | PATCH | cambia stato tra `DA_GESTIRE` e `GESTITA` |

## Dati

- `notifications`: `categoria`, `mittente_id`, `mittente_nome`, `thread_id`,
  `email_inbox_id`, `richiesta_contatto_id` (oltre a `titolo`, `messaggio`,
  `ticket_id`, `tipo`, `destinatario_id`).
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
