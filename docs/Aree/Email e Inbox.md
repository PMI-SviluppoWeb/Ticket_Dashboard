---
title: Email e Inbox
aliases:
  - Email
  - Inbox
  - Posta in arrivo
tags:
  - area/email
verificato_al_commit: 8f45d96
created: 2026-11-25
---

# Email e Inbox

Ricezione multi-casella (IMAP e Gmail OAuth), triage automatico, coda umana
"Da verificare", aggancio ai ticket.

## Pagine e componenti

| Cosa | Dove |
| --- | --- |
| Posta (client email) | `app/inbox/page.tsx` |
| Lista e dettaglio Posta | `components/email/EmailDettaglio.tsx` |
| Composer nuovo/risposta | `components/email/ComposerEmailModal.tsx` |
| Dettaglio email modale (dashboard/notifiche) | `components/InboxDettaglio.tsx` |
| Configurazione caselle | `app/admin/email/page.tsx` + alias `/caselle` |
| Accessi per operatore | `components/caselle/AccessiCasellaPanel.tsx` |

### Client Posta

La pagina `/inbox` è un client email a due colonne:

- **Sinistra**: selettore casella (Tutte / singola, ricordato in
  `localStorage`), cartelle **In arrivo / Da verificare / Ticket / Gestite /
  Ignorate / Inviati / Errori** con contatori, ricerca, lista con **una riga per
  email** (mittente/destinatario, oggetto, anteprima, data, badge stato,
  casella, allegati, numero ticket), checkbox per selezione multipla e **Nuova
  email**. In **In arrivo** compaiono tutte le email non ignorate e non gestite
  (incluse quelle già diventate ticket, con badge **Ticket**).
- **Destra**: dettaglio con corpo **completo** (nessun taglio di citazioni:
  `analizzaCorpoEmail` non viene più applicato qui), eventuale vista HTML in
  iframe sandboxato, allegati, conversazione con anche le risposte inviate,
  dettagli triage, azioni **Crea ticket / Aggancia / Ignora / Recupera / Segna
  gestita / Ripristina / Rispondi**.
- **Segna gestita** (lista, bulk o dettaglio) imposta `email_inbox.gestita_il` e
  `gestito_da`: l'email sparisce da In arrivo e finisce in **Gestite**;
  **Ripristina** la riporta in In arrivo. Non cambia lo stato del triage.
- **Rispondi / Nuova email** aprono `ComposerEmailModal` (casella mittente,
  destinatario, oggetto, testo, allegati via upload temporaneo). L'invio passa
  da `POST /api/email/invia`, salva in `email_uscita` (cartella **Inviati**),
  usa lo stesso threading (`In-Reply-To`/`References`) e, se l'email origina da
  un ticket, registra anche in `email_log`. Rispondendo si può segnare
  automaticamente l'originale come gestita.
- Link legacy `?stato=da_verificare|processata|ignorata` continuano a funzionare
  e aprono la cartella corrispondente.

Le notifiche **Email da verificare** del centro notifiche sono collegate alla
riga `email_inbox` (`notifications.email_inbox_id`) e aprono lo stesso
`InboxDettaglio` con i comandi **Crea ticket / Aggancia / Ignora / Recupera**;
dettagli in [[Flussi/Notifiche e comunicazioni|Notifiche e comunicazioni]].

## API

| Route | Metodi |
| --- | --- |
| `/api/hooks/email` | POST (webhook worker) |
| `/api/inbox` | GET lista: legacy `?stato=` oppure client `?cartella=arrivo|da_verificare|ticket|gestite|ignorate|errori|inviati` + `casella_id`, `q`, `pagina`, `limit` |
| `/api/inbox/[id]` | GET dettaglio con corpo completo, thread e risposte inviate (accetta anche id di `email_uscita`) |
| `/api/inbox/[id]/azione` | POST `crea_ticket`, `aggancia`, `ignora`, `recupera` (thread), `gestisci`, `ripristina` (singola email) |
| `/api/email/invia` | POST invio nuovo messaggio o risposta dal client Posta |
| `/api/inbox/allegati/[id]` | GET download allegato di un'email in coda |
| `/api/caselle` + `[id]` | CRUD caselle (admin) |
| `/api/caselle/[id]/test`, `/poll`, `/accessi` | admin |
| `/api/caselle/visibili`, `/scopri` | visibili: tutti; scopri: admin |
| `/api/gmail/connect`, `/api/gmail/callback` | OAuth |
| `/api/impostazioni/email-interni` | admin |
| `/api/impostazioni/email-ignorati` | admin; elenco mittenti che non creano ticket |

## Dati e logica

- `lib/imap-worker.ts` — polling IMAP, cursore UID, backoff, webhook.
- `lib/gmail-worker.ts` — polling Gmail, segna letto solo dopo il webhook.
- `lib/gmail-oauth.ts` — OAuth PKCE, refresh token, Gmail API, invio MIME.
- `lib/caselle.ts` — CRUD caselle, credenziali cifrate, visibilità.
- `lib/email-classifier.ts` — regole deterministiche + triage AI + fallback.
- `lib/threading.ts`, `lib/email-headers.ts` — aggancio risposte (header,
  catena del thread, token, fallback oggetto) e calcolo di `thread_root_id`.
- `lib/inbox-thread.ts`, `lib/allegati-inbox.ts` — thread in coda "Da
  verificare", dettaglio conversazione, suggerimento ticket e allegati in
  attesa. Dettagli in [[Flussi/Email in attesa e thread|Email in attesa e thread]].
- I messaggi creati da email salvano `messages.email_message_id`: la
  conversazione del ticket usa il join su `email_inbox` per mostrare oggetto,
  mittente, data reale e allegati.
- `lib/email-interni*.ts` — mittenti interni.
- Tabelle: `email_inbox`, `caselle_email`, `caselle_operatori`, `tickets`,
  `messages`, `allegati_messaggi`, `allegati_inbox`, `email_log`,
  `email_uscita` (email inviate dal client Posta), `impostazioni`.

## Da quale indirizzo partono le email al cliente

Per gli **invii manuali dal ticket** (composer della conversazione, card
Email, dialog "Invia aggiornamento al cliente") l'operatore sceglie il mittente
dal selettore **Da:**. Le opzioni sono le caselle abilitate che l'operatore può
vedere (`caselle_operatori`, configurate in **Admin → Email → Accessi**); gli
admin vedono tutte le caselle.

La scelta iniziale e il fallback lato server (`scegliCasellaInvio` in
`lib/caselle.ts`) seguono questo ordine:

1. **Casella scelta dall'operatore** nel ticket (deve essere abilitata e
   visibile all'operatore).
2. **Casella personale dell'operatore**: una casella visibile il cui indirizzo
   coincide con l'email dell'account (es. `sviluppoweb@pmisoftware.it` per
   l'operatore Mirko Pandolfi). È la scelta predefinita del selettore.
3. **Casella che ha ricevuto la mail del ticket** (`casella_id` in
   `email_inbox`): usata se l'operatore non ha una casella personale visibile.
4. **Casella predefinita** configurata in **Admin → Caselle Email**
   (`caselle_email.predefinita`): usata per i ticket creati a mano (UI,
   telefono, WhatsApp).
5. **SMTP globale dell'env** (`SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/
   `SMTP_PASS`): fallback retrocompatibile se nessuna casella del DB è
   applicabile. Il mittente mostrato è `EMAIL_FROM` (o `SMTP_USER` se manca).

Le email automatiche (autoriposte, conferme, notifiche di stato) continuano a
usare la casella che ha ricevuto la mail del ticket o la predefinita.

Per le caselle **IMAP**, dopo l'invio SMTP l'app salva una copia del messaggio
nella cartella **Inviati** via `IMAP APPEND` (`salvaCopiaInInviati` in
`lib/email.ts`): così l'email compare anche nella webmail dell'operatore. Se
l'APPEND fallisce, l'invio resta valido e l'errore viene solo loggato.

Se la casella risolta è di tipo **Gmail OAuth**, l'invio non usa SMTP ma la
Gmail API con il refresh token di quell'account.

> [!warning] `From` e autenticazione devono coincidere
> Con SMTP l'indirizzo autenticato (`SMTP_USER`) deve poter spedire come
> `EMAIL_FROM`: molti provider rifiutano o riscrivono un `From` diverso.
> Nell'env attuale coincidono (`sviluppoweb@pmisoftware.it`).

Per vedere da quale indirizzo è partita davvero una mail: il selettore **Da:**
mostra la casella scelta prima dell'invio; il log in **dettaglio ticket → Email**
e la tabella `email_log` riportano destinatario e oggetto, mentre la copia nella
cartella **Inviati** della casella mittente conferma l'avvenuto invio. Dal
ticket, cliccando una voce in timeline o nella card Email, si apre
`EmailInviataModal` con il corpo HTML completo del messaggio in un iframe
sandboxato.

## Intervalli di polling

Configurabili da **Admin → Email → Polling del worker** (solo admin). I valori
sono in minuti, vengono salvati in `impostazioni.worker_polling` e il worker li
legge a ogni ciclo: si applicano entro ~1 minuto, senza riavviare il container.

| Worker | Default |
| --- | --- |
| IMAP | 5 min |
| Gmail | 5 min |
| Calendari esterni | 15 min |
| Sync clienti | 360 min (6 h) |
| Escalation ticket | 15 min |

Le variabili `IMAP_POLL_INTERVAL_MS`, `GMAIL_POLL_INTERVAL_MS`,
`CALENDARIO_POLL_INTERVAL_MS`, `SYNC_CLIENTI_INTERVAL_MS`,
`ESCALATION_POLL_INTERVAL_MS` restano solo come **fallback** (DB non ancora
inizializzato o nuova installazione). In Docker i valori del `environment` di
`docker-compose.yml` fanno da fallback finché non si salva un valore dal
pannello.

## Flussi

### IMAP

Ogni ciclo legge le caselle `tipo='imap'`, si connette, imposta un cursore UID
persistente al primo poll e processa solo gli UID successivi. Marca `\Seen`
dopo l'elaborazione e **non avanza oltre un UID fallito** (lo ritenta).
Supporta UIDVALIDITY, backoff e riconnessione.

### Gmail

Legge le caselle `tipo='gmail'` con `is:unread after:<epoch>`, scarica
`format=raw`, parsa con PostalMime, POSTa al webhook e **solo dopo il successo**
rimuove `UNREAD`.

### Webhook (`app/api/hooks/email/route.ts`)

1. Verifica `x-webhook-secret` (timing-safe, fail-closed in produzione).
2. Deduplica su `email_inbox.message_id`; una riga `errore` può essere ritentata.
3. Mittenti interni: se nel thread di un ticket aggiungono un messaggio
   `assistant`, altrimenti vengono ignorati e registrati.
4. Threading (`risolviThread`): `Message-ID` in `email_log`/`email_inbox`, poi
   la catena del thread, poi il token `[TICK-xxxx]` se il mittente è del ticket;
   infine il fallback per oggetto normalizzato, solo se il candidato è unico.
5. Una risposta con thread non riconosciuto **non** crea un ticket nuovo e non
   passa dall'AI: va in "Da verificare" agganciata a `thread_root_id` (con
   `ticket_suggerito_id` ereditato dalla radice se presente). La coda mostra un
   thread unico con conteggio messaggi e gli allegati sono in `allegati_inbox`
   fino alla decisione umana. Dettagli in [[Flussi/Email in attesa e thread|Email in attesa e thread]].
6. Risposta su ticket esistente: aggiorna l'ultima attività (`touchTicket`) e
   crea una notifica in-app per l'assegnatario (o per gli admin se non
   assegnato). Una risposta su ticket chiuso/risolto lo riapre a `IN_CORSO` con
   la notifica di riapertura. Vedi [[Flussi/Notifiche e comunicazioni|Notifiche e comunicazioni]].
7. Triage: regole sugli header, poi AI su OpenRouter con JSON validato e
   fallback prudente; decisione `ticket | da_verificare | ignora` in base alla
   soglia della casella.
8. Un cliente in anagrafica non viene mai scartato in silenzio: da "ignora"
   passa a "da_verificare".
9. Creazione ticket `canale=email` con primo messaggio = corpo email, allegati
   in `allegati_messaggi`, notifica e autorisposta nello stesso thread.

### Azioni umane

| Azione | Effetto |
| --- | --- |
| `crea_ticket` | crea ticket canale email dall'intero thread, priorità MEDIA, note con esito AI, allegati spostati in `allegati_messaggi` |
| `aggancia` | aggiunge tutti i messaggi del thread al ticket scelto (id o `TICK-…`), sposta gli allegati e riapre se chiuso |
| `ignora` | ignora tutte le email non collegate del thread, correzione umana |
| `recupera` | riporta a `da_verificare` le email ignorate del thread |

### Caselle

Password/refresh token cifrati AES-GCM e mai esposti dall'API. Una sola casella
predefinita. Gmail si collega via OAuth PKCE con `prompt=consent` per ottenere
sempre un refresh token.

## Permessi

- Inbox: operatore solo per le caselle assegnate; admin tutto. Le email storiche
  senza `casella_id` sono visibili solo all'admin. Il dettaglio non accessibile
  risponde `404`.
- **Impostazioni caselle** (`/caselle`, alias `/admin/email`): accessibili a
  tutti gli operatori. Qualsiasi operatore può creare una casella (IMAP o Gmail
  OAuth), testarla, usarla e viene assegnato automaticamente ad essa. Modifica,
  abilitazione ed eliminazione restano al creatore (`caselle_email.creata_da`) o
  all'admin; le caselle storiche senza `creata_da` sono gestibili solo
  dall'admin.
- Accessi per altri operatori (`/accessi`), mittenti interni/ignorati e
  intervalli polling restano **solo admin**.
- `/api/caselle/scopri`, `/api/caselle/[id]/test`, `/api/caselle/poll` sono
  disponibili agli operatori (test solo per le caselle proprie o admin).
- `/api/caselle/visibili`: tutti, senza host/credenziali.

## Mittenti da ignorare

In **Admin → Email → Mittenti da ignorare** (chiave `impostazioni`
`email_mittenti_ignorati`, API `/api/impostazioni/email-ignorati`) si
configurano indirizzi o domini (`@dominio`) le cui email non devono creare
ticket, ad esempio report automatici del server. Il webhook
`/api/hooks/email` li intercetta prima di threading e triage: salva la riga in
`email_inbox` come `ignorata` / `stato_triage='ignora'` con motivo
"Mittente nell'elenco da ignorare..." e registra `email.mittente_ignorato`,
senza autorisposta né notifica. Le email restano visibili in **Posta in arrivo →
Ignorate**. La verifica è fail-open: se la configurazione non è leggibile, il
triage normale prosegue.

Oltre che da **Admin → Email**, l'elenco si aggiorna dal ticket: il pulsante
**Ignora mittente** nell'header chiama `POST /api/tickets/[id]/ignora-mittente`
(disponibile a qualsiasi operatore) e aggiunge l'indirizzo del ticket alla
stessa impostazione, in modo idempotente.

## Punti d'attenzione

> [!warning] Limiti noti
> - `triage_osservazione` è salvato e restituito ma **non partecipa alla
>   decisione**: l'esito AI vale sempre.
> - Esistono due colonne di stato: `email_inbox.stato` (vincolo storico) e
>   `stato_triage` (usato dalla UI con fallback).
> - Gli allegati email sono salvati in `allegati_inbox` finché l'email è in coda
>   (scaricabili da `/api/inbox/allegati/[id]`) e vengono spostati in
>   `allegati_messaggi` quando si crea/aggancia il ticket. Dal ticket si scaricano
>   da `/api/tickets/[id]/allegati-email/[allegatoId]`. Il volume `uploads/`
>   deve essere scrivibile dall'utente `app` (uid 100, gid 101) del container,
>   altrimenti il salvataggio fallisce con `EACCES` (gestito dal workflow di
>   deploy).
> - L'IMAP cerca tutti gli UID > cursore, non solo i non letti: così non perde
>   mail lette da altri client.
> - Un cliente noto viene riconosciuto anche per **dominio** (es.
>   `commerciale@cliente.it` con `info@cliente.it` in anagrafica), ma solo se il
>   dominio è univoco e non è un provider personale.
> - Il rate limit di questionario/API macchina è in memoria; solo il login è su DB.
> - CORS: il middleware consente `localhost:3000`, l'app gira su `3001`.
> - Le risposte non riconosciute restano in "Da verificare" con
>   `ticket_suggerito_id`: non c'è recupero retroattivo delle email già orfane.
> - Indici di threading: `email_inbox(in_reply_to)` e `email_log(message_id)`.

## Cursore IMAP

Il worker legge solo gli UID **maggiori** del cursore salvato in
`caselle_email.ultimo_uid`. Se il cursore finisce **oltre il massimo UID**
della casella (ripristino da backup, due worker che si sovrascrivono, valore
manuale), il worker non importa più nulla.

Diagnosi e recupero: [[Operatività/Recuperare email non importate|Recuperare email non importate]].

> [!warning] Un solo worker per casella
> Non avviare `npm run worker`/`poll-mail` in locale contro le caselle di
> produzione: il DB Turso è condiviso e il cursore può essere sovrascritto.

## Collegamenti

- [[Flussi/Email a ticket|Email a ticket]]
- [[Aree/Ticket|Ticket]] · [[Aree/Admin|Admin]]
- [[Architettura/Runtime e processi|Runtime e processi]] · [[Architettura/Sicurezza e segreti|Sicurezza e segreti]]
