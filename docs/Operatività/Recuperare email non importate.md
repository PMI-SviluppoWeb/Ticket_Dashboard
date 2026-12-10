---
title: Recuperare email non importate
aliases:
  - Email non importate
  - Cursore IMAP
  - Recupero email
tags:
  - operativita
  - email
  - imap
verificato_al_commit: 842ec94
created: 2026-11-30
---

# Recuperare email non importate

Quando un'email è nella casella ma non compare nell'app (né in “Da verificare”,
né in “Ignorate”, né tra i ticket), il problema è quasi sempre nel **cursore
IMAP** o nella **casella non assegnata** all'operatore.

## Diagnosi rapida

```bash
# dal repo o dentro il container
npm run diagnostica-cursori
# oppure
docker exec ticket-dashboard tsx scripts/diagnostica-cursori.ts
```

Lo script (sola lettura) mostra per ogni casella:

- UIDVALIDITY salvata nel DB e quella reale del server;
- cursore salvato (`caselle_email.ultimo_uid`);
- massimo UID presente in INBOX;
- quante email hanno UID maggiore del cursore.

### Cursore oltre il massimo

Se vedi:

```text
cursore salvato: 1820
max UID casella: 1757
UID > cursore:   0
```

il worker cerca solo UID > 1820 in una casella che si ferma a 1757: **non
importerà mai più nulla**. È il caso che ha bloccato la casella
`assistenza@pmisoftware.it` il 30/11/2026.

Cause possibili:

- casella ripristinata da backup con UID più bassi;
- due worker (locale + produzione) che scrivono lo stesso cursore sul DB
  condiviso;
- valore del cursore modificato a mano o da un vecchio test.

> [!important] Un solo worker per casella
> Non avviare `npm run worker` o `npm run poll-mail` sul PC locale contro le
> caselle di produzione: il DB Turso è condiviso e i due worker possono
> sovrascriversi il cursore. In locale usare caselle/database di test.

## Recupero

### 1. Scegli il punto di ripartenza

Il cursore va impostato all'UID **dell'ultima email già importata** (non a 0:
0 fa scattare il “primo poll” e salta tutto).

Per recuperare solo le email più recenti:

```bash
npm run cursore:riallinea -- \
  --email assistenza@pmisoftware.it --uid 1751
# dry-run: mostra solo i valori

npm run cursore:riallinea -- \
  --email assistenza@pmisoftware.it --uid 1751 --conferma
```

Per un recupero completo serve l'UID subito prima della prima email mancante.
Nell'incidente del 30/11:

- ultima email importata: UID **1751** (l.murat, 30/11 07:56);
- email mancanti dal 25/11: UID **1699-1757**;
- per recuperarle tutte il cursore andava impostato a **1698**.

> [!warning] Backfill e autorisposte
> Riprocessare email vecchie può creare ticket e inviare autorisposte tardive.
> Per un backfill ampio disabilita prima le email automatiche:
> `EMAIL_AUTOMATICHE_DISATTIVATE=true` in `/opt/secrets/ticket-dashboard.env`,
> ricrea il container, esegui il recupero, poi rimuovi la variabile e ricrea
> di nuovo. Le email manuali restano attive.

### 2. Fai partire un poll

```bash
docker exec ticket-dashboard tsx scripts/poll-mail.ts
```

Oppure riavvia il container: `docker compose restart ticket-dashboard`.
Il worker normale polla ogni `IMAP_POLL_INTERVAL_MS` (default 120 s, in Docker
`300000` = 5 min).

### 3. Verifica

```bash
# cursore aggiornato
docker exec ticket-dashboard tsx scripts/diagnostica-cursori.ts
```

Poi nell'app:

- le email devono comparire in **Da verificare**, **Ticket** o **Ignorate**;
- se il mittente è un cliente noto, non deve sparire in silenzio;
- controlla `email_inbox` e `tickets` con `canale='email'`.

## Una email in errore non ferma più la casella

Fino al 10/12/2026 il poll si interrompeva al **primo UID fallito**: una sola
email "avvelenata" (provider AI lento, webhook in timeout, allegato anomalo)
bloccava tutte le successive. Incidente reale: `assistenza@pmisoftware.it`
ferma a UID **1588**; la prima non processata era la **1589** ("errore in
import dati da gold" di `colucci.lina@ribasud.it`) e la email di test
(UID **1607**) restava dietro, senza comparire in nessuna tab.

Ora:

- il webhook ha un timeout (**45 s**) e il triage AI ne ha uno più breve
  (**15 s**, con fallback prudente);
- un UID in errore viene loggato e **si passa alla email successiva**;
- il cursore non supera l'UID in errore: quella email viene ritentata a ogni
  ciclo finché non passa; le successive, già importate, vengono deduplicate
  dal webhook.

Per capire quale email è ferma:

```bash
npm run diagnostica-cursori
# oppure
docker exec ticket-dashboard tsx scripts/diagnostica-cursori.ts
```

Oltre a cursore e max UID, ora stampa le **prime email non processate** con
UID, data, mittente e oggetto.

## Email valide ma nessun ticket: contatore ticket

Se le email classificate “ticket” non compaiono né in Posta in arrivo né tra i
ticket, controlla `impostazioni.contatore_ticket`. Se è **dietro** rispetto al
massimo `TICK-xxxxxx` esistente (ticket creati da script/import/test diretto),
il prossimo INSERT prova a riusare un numero e fallisce sul vincolo UNIQUE: il
ticket non viene creato e il webhook va in errore. Le email “da verificare” o
“ignorate” invece passano, perché non creano un ticket.

Diagnosi e recupero:

```bash
# dry-run: mostra contatore e massimo numero
npm run contatore:riallinea

# scrive il contatore al massimo esistente
npm run contatore:riallinea -- --conferma
```

Dopo il riallineamento il worker ritenta le email ferme e crea i ticket.
`createTicket` ora porta comunque il contatore almeno al massimo esistente, così
un ticket creato fuori sequenza non blocca più i successivi.

## Cursore e UIDVALIDITY

Il worker salva `ultimo_uid` e `uid_validita` in `caselle_email`.

- **UIDVALIDITY diversa**: gli UID non sono confrontabili; il worker azzera il
  cursore e al primo poll si riallinea al massimo. Le email precedenti possono
  essere saltate: recupero manuale.
- **UID fallito**: il worker processa comunque le email successive, ma il
  cursore resta **prima** dell'UID in errore: al ciclo successivo lo ritenta.
  Cerca `Errore elaborazione UID` nei log. Webhook e triage AI hanno un
  timeout, quindi non possono più bloccare la casella all'infinito.
- **Email lette**: non vengono filtrate. Il worker cerca tutti gli UID >
  cursore, anche se già `\Seen` da webmail/Outlook.
- **Cartella**: il worker legge solo `INBOX`. Email in Spam/Archivio non
  vengono importate.

## Casella non visibile all'operatore

Un'email può essere stata importata ma non visibile perché la casella non è
assegnata all'operatore (`caselle_operatori`). L'admin vede tutte le caselle;
un operatore vede solo le proprie. Assegna la casella da
**Admin → Email → Accessi**.

## Cliente noto ma mittente diverso

Un cliente può scrivere da `commerciale@`, `amministrazione@` o un altro alias
diverso dall'email in anagrafica. Per non perdere la richiesta:

- `trovaCliente` prova prima l'email esatta e poi il **dominio**, ma solo se il
  dominio corrisponde a **un solo** cliente attivo e non è un provider
  personale (Gmail, Libero, Tiscali, ecc.);
- la parola `commerciale` nel mittente **non** basta più per classificare
  l'email come marketing.

Le email già finite in “Ignorate” prima di questa correzione non cambiano da
sole: apri **Ignorate**, usa **Recupera** e poi **Crea ticket** se è una
richiesta vera. Esempio: `commerciale@poliespanso.it` del 30/11.

## Prevenzione

- Lo script `diagnostica-cursori` va eseguito quando le email “non arrivano”.
- Il worker ora rileva un cursore oltre il massimo, lo riallinea e scrive un
  warning nei log; le email non importate restano da recuperare manualmente.
- Un solo worker per casella (produzione **oppure** locale, non entrambi).
- Controllare i log: `docker compose logs --since 3h ticket-dashboard | grep -Ei 'IMAP|High water|Errore'`.

## Collegamenti

- [[Aree/Email e Inbox|Email e Inbox]]
- [[Operatività/Proxmox e container|Proxmox e container]]
- [[Operatività/Troubleshooting|Troubleshooting]]
- [[Flussi/Email a ticket|Email a ticket]]
