---
title: Autenticazione e ruoli
aliases:
  - Auth
  - Ruoli
tags:
  - architettura
  - sicurezza
verificato_al_commit: e21791c
created: 2026-11-25
---

# Autenticazione e ruoli

## Modello

- Due ruoli: **`admin`** e **`operatore`** (`lib/auth.ts`, CHECK in `lib/db.ts`).
- Sessione = **JWT HS256** firmato con `JWT_SECRET`, salvato nel cookie
  `session` (`httpOnly`, `sameSite=lax`, `secure` su HTTPS, 7 giorni).
- Le pagine sono protette dal **middleware**; le API fanno un controllo più
  forte con `richiediOperatore()`.

## Flusso di login

1. `POST /api/auth/login` valida email/password.
2. Rate limit: 5 tentativi falliti per `email|IP`, blocco 15 minuti
   (tabella `tentativi_login`).
3. Password verificata con **PBKDF2-SHA256 600.000 iterazioni**; hash legacy a
   100k vengono ricalcolati al login.
4. Creato il JWT con `operatorId`, `email`, `ruolo`, `versione_sessione`.
5. Redirect: admin → `/direzione`, operatore → `/`; il parametro `redirect` è
   sanitizzato contro open redirect (`lib/redirect.ts`).

## Registrazione pubblica

1. Chi non ha un account apre `/registrati` (link dalla pagina di login) e
   inserisce nome, email e password (conferma password lato client).
2. `POST /api/auth/registrazione` valida i dati con `lib/registrazione.ts`
   (nome 2–100 caratteri, email valida e normalizzata in minuscolo, password
   8–500 caratteri), rifiuta email già registrate (`409`) e crea **sempre** un
   account con ruolo `operatore` e `attivo = 1`.
3. La route imposta subito la sessione (`createSession`) e restituisce
   l'operatore: la pagina porta alla dashboard operatore (`/`), rispettando
   l'eventuale `?redirect=` sanitizzato.
4. La registrazione viene tracciata nel registro attività con azione
   `operatore.registrato` e canale `registrazione_pubblica`.
5. Rate limit in memoria: 20 tentativi/ora per IP (stessa finestra per tutte le
   richieste dallo stesso indirizzo). La route pubblica rifiuta corpi oltre
   8 KB prima di leggerli (`lib/http-guard.ts`).

> [!info] Admin e operatori
> Gli admin **non** possono autoregistrarsi: il ruolo è forzato a `operatore`.
> Un admin continua a creare/modificare account dal pannello (`/admin`) via
> `POST /api/auth/register`, che richiede sessione admin e può assegnare anche
> il ruolo `admin`.

## Middleware (`middleware.ts`)

- Elenco **esplicito** di path pubblici: login, registrazione, questionario,
  webhook email, callback Gmail, `/api/auth/*`.
- `/api/esterni/*` è pubblico a livello middleware: l'autenticazione è la
  **chiave API** (vedi [[Flussi/API macchina Hermes|API macchina Hermes]]).
- Tutto il resto: senza cookie valido → API `401`, pagine redirect a `/login`.
- Non emette più header fidati `x-operator-*`: ogni route rilegge la sessione
  dal database.

## `richiediOperatore()` (`lib/auth.ts`)

È il guard delle API. Oltre a verificare la firma del JWT:

1. rilegge l'operatore dal DB;
2. rifiuta se `attivo = 0`;
3. confronta `versione_sessione` (revoca immediata al cambio password o alla
   disattivazione);
4. accetta `{ ruolo: "admin" }` per le route riservate.

## Ruoli e visibilità

- La navigazione è ad **aree** (`lib/nav.ts`): Direzione, Clienti, Report,
  Admin sono `adminOnly`.
- La sidebar mostra solo le aree visibili (`areeVisibili`).
- Lato API le aree riservate ricontrollano il ruolo: non basta nascondere la UI.
- Un operatore può comunque aprire la scheda `/clienti/[id]` (serve dai
  ticket), ma i tab commerciali/questionari sono riservati all'admin.

## Cosa è pubblico

| Path | Protezione |
| --- | --- |
| `/login`, `/registrati`, `/api/auth/*` | nessuna sessione (login/registrazione) |
| `/questionario`, `/api/questionario` | token del questionario + scadenza + rate limit |
| `/traccia/<token>`, `/api/tracking` | token del ticket + rate limit |
| `/api/hooks/email` | header `x-webhook-secret` (fail-closed in produzione) |
| `/api/gmail/callback` | `state` + PKCE con cookie HttpOnly |
| `/api/esterni/v1/*` | `Authorization: Bearer <chiave API>` + ambiti |

## Punti d'attenzione

> [!info] CORS
> L'app è same-origin: di default il middleware non emette header CORS. Le
> origini cross-origin ammesse si dichiarano con la variabile `ALLOWED_ORIGINS`
> (lista separata da virgole). La vecchia lista hardcoded sulla porta 3000 è
> stata rimossa: era sbagliata (l'app gira su 3001) e mascherava l'assenza di un
> vero bisogno.

> [!warning] Pagine server e sessione
> Il middleware verifica firma e scadenza del JWT, ma **non** `attivo` e
> `versione_sessione` (lo fa solo `richiediOperatore` nelle API). La pagina
> server `/rapportini/[id]` legge il DB affidandosi al solo middleware.

> [!info] `requireAuth` / `requireAdmin`
> Sono definiti in `lib/auth.ts` ma non usati nelle pagine: la protezione è
> middleware + `useOperatore` lato client.

## Collegamenti

- [[Architettura/Sicurezza e segreti|Sicurezza e segreti]]
- [[Aree/Admin|Admin]] — gestione operatori
- [[Riferimenti/API|API]]
