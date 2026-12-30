import { type InArgs, type Client } from "@libsql/client";
import "server-only";
import { getTursoClient } from "./turso-client";
import { dataOraMs } from "./tempo";
import { calcolaRadiciThread } from "./email-headers";

// Client condiviso con l'IMAP worker: la creazione vive in lib/turso-client.ts
// (senza "server-only"), qui resta solo l'inoltro.
function getClient(): Client {
  return getTursoClient();
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS operatori (
  id             TEXT PRIMARY KEY,
  nome           TEXT NOT NULL,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  ruolo          TEXT NOT NULL DEFAULT 'operatore' CHECK (ruolo IN ('admin','operatore')),
  attivo         INTEGER NOT NULL DEFAULT 1 CHECK (attivo IN (0,1)),
  data_creazione TEXT NOT NULL,
  ultimo_accesso TEXT
);

CREATE INDEX IF NOT EXISTS idx_operatori_email ON operatori (email);
CREATE INDEX IF NOT EXISTS idx_operatori_attivo ON operatori (attivo);

CREATE TABLE IF NOT EXISTS tickets (
  id                   TEXT PRIMARY KEY,
  numero               TEXT NOT NULL UNIQUE,
  cliente              TEXT NOT NULL,
  contatto             TEXT NOT NULL,
  telefono             TEXT,
  telefono_chiamante   TEXT,
  email                TEXT,
  modulo_software      TEXT NOT NULL,
  sommario_problema    TEXT NOT NULL,
  descrizione_dettagliata TEXT NOT NULL,
  priorita             TEXT NOT NULL CHECK (priorita IN ('BASSA','MEDIA','ALTA')),
  stato                TEXT NOT NULL DEFAULT 'NUOVO'
                       CHECK (stato IN ('NUOVO','IN_CORSO','RISOLTO','CHIUSO')),
  note                 TEXT,
  operatore            TEXT,
  data_creazione       TEXT NOT NULL,
  data_aggiornamento   TEXT NOT NULL,
  data_chiusura        TEXT,
  data_inizio_lavoro   TEXT,
  tempo_stimato_minuti INTEGER,
  tempo_effettivo_minuti INTEGER,
  tracking_token       TEXT
);

CREATE INDEX IF NOT EXISTS idx_tickets_stato     ON tickets (stato);
CREATE INDEX IF NOT EXISTS idx_tickets_priorita  ON tickets (priorita);
CREATE INDEX IF NOT EXISTS idx_tickets_data      ON tickets (data_creazione);
CREATE INDEX IF NOT EXISTS idx_tickets_operatore ON tickets (operatore);

-- Assegnatari multipli del ticket (tutti con lo stesso ruolo). La colonna
-- storica tickets.operatore/operatore_id resta sincronizzata con il primo
-- assegnatario per compatibilita' con query e template esistenti.
CREATE TABLE IF NOT EXISTS ticket_assegnatari (
  ticket_id      TEXT NOT NULL,
  operatore_id   TEXT NOT NULL,
  data_creazione TEXT NOT NULL,
  PRIMARY KEY (ticket_id, operatore_id)
);

CREATE INDEX IF NOT EXISTS idx_ticket_assegnatari_operatore
  ON ticket_assegnatari (operatore_id);

CREATE TABLE IF NOT EXISTS messages (
  id             TEXT PRIMARY KEY,
  ticket_id      TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  ruolo          TEXT NOT NULL CHECK (ruolo IN ('user','assistant')),
  contenuto      TEXT NOT NULL,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_ticket ON messages (ticket_id);

CREATE TABLE IF NOT EXISTS technical_notes (
  id             TEXT PRIMARY KEY,
  ticket_id      TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  titolo         TEXT NOT NULL,
  problema       TEXT NOT NULL,
  soluzione      TEXT NOT NULL,
  operatore      TEXT,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_technical_notes_ticket ON technical_notes (ticket_id);

CREATE TABLE IF NOT EXISTS knowledge_docs (
  id             TEXT PRIMARY KEY,
  nome_file      TEXT NOT NULL,
  dimensione     INTEGER NOT NULL,
  pagine         INTEGER,
  testo          TEXT NOT NULL,
  links          TEXT DEFAULT '[]',
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_knowledge_docs_nome ON knowledge_docs (nome_file);

CREATE TABLE IF NOT EXISTS knowledge_links (
  id             TEXT PRIMARY KEY,
  titolo         TEXT NOT NULL,
  url            TEXT NOT NULL,
  descrizione    TEXT,
  categoria      TEXT DEFAULT 'generale',
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_knowledge_links_categoria ON knowledge_links (categoria);

CREATE TABLE IF NOT EXISTS allegati (
  id               TEXT PRIMARY KEY,
  note_tecnica_id  TEXT NOT NULL REFERENCES technical_notes(id) ON DELETE CASCADE,
  ticket_id        TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  nome_file        TEXT NOT NULL,
  nome_originale   TEXT NOT NULL,
  dimensione       INTEGER NOT NULL,
  tipo_mime        TEXT NOT NULL,
  data_creazione   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_allegati_note ON allegati (note_tecnica_id);
CREATE INDEX IF NOT EXISTS idx_allegati_ticket ON allegati (ticket_id);

CREATE TABLE IF NOT EXISTS notifications (
  id             TEXT PRIMARY KEY,
  titolo         TEXT NOT NULL,
  messaggio      TEXT NOT NULL,
  ticket_id      TEXT,
  tipo           TEXT NOT NULL DEFAULT 'info',
  letta          INTEGER NOT NULL DEFAULT 0 CHECK (letta IN (0,1)),
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_letta ON notifications (letta);
CREATE INDEX IF NOT EXISTS idx_notifications_data  ON notifications (data_creazione);

-- Richieste di contatto generiche (es. chiamata al centralino senza una
-- richiesta specifica). Restano fuori dai ticket: sono avvisi con uno stato
-- condiviso tra operatori. ticket_origine_id conserva il vecchio ticket
-- quando la riga nasce dalla migrazione dei ticket "Generico".
CREATE TABLE IF NOT EXISTS richieste_contatto (
  id                 TEXT PRIMARY KEY,
  canale             TEXT NOT NULL DEFAULT 'telefono',
  telefono           TEXT,
  nome               TEXT,
  messaggio          TEXT,
  origine            TEXT NOT NULL,
  riferimento        TEXT,
  stato              TEXT NOT NULL DEFAULT 'DA_GESTIRE'
                     CHECK (stato IN ('DA_GESTIRE','GESTITA')),
  gestito_da         TEXT,
  gestito_il         TEXT,
  cliente_id         TEXT,
  ticket_id          TEXT,
  ticket_origine_id  TEXT,
  creato_il          TEXT NOT NULL,
  aggiornato_il      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_richieste_contatto_stato
  ON richieste_contatto (stato, creato_il DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_richieste_contatto_riferimento
  ON richieste_contatto (origine, riferimento)
  WHERE riferimento IS NOT NULL;

CREATE TABLE IF NOT EXISTS email_log (
  id             TEXT PRIMARY KEY,
  ticket_id      TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  tipo           TEXT NOT NULL,
  destinatario   TEXT NOT NULL,
  oggetto        TEXT NOT NULL,
  corpo          TEXT NOT NULL,
  corpo_testo    TEXT,
  stato          TEXT NOT NULL DEFAULT 'inviata' CHECK (stato IN ('inviata','errore')),
  errore         TEXT,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_log_ticket ON email_log (ticket_id);
CREATE INDEX IF NOT EXISTS idx_email_log_tipo   ON email_log (tipo);

-- Email inviate dal client Posta (non necessariamente legate a un ticket).
-- Una riga per messaggio inviato: alimenta la cartella Inviati e il thread
-- nella vista a destra. I riferimenti RFC permettono di ricostruire le
-- conversazioni anche per le risposte ricevute successivamente.
CREATE TABLE IF NOT EXISTS email_uscita (
  id             TEXT PRIMARY KEY,
  casella_id     TEXT,
  operatore_id   TEXT,
  destinatario   TEXT NOT NULL,
  oggetto        TEXT NOT NULL,
  corpo_testo    TEXT,
  corpo_html     TEXT,
  thread_root_id TEXT,
  in_reply_to    TEXT,
  riferimenti    TEXT,
  message_id     TEXT,
  ticket_id      TEXT,
  stato          TEXT NOT NULL DEFAULT 'inviata' CHECK (stato IN ('inviata','errore')),
  errore         TEXT,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_uscita_casella
  ON email_uscita (casella_id, data_creazione DESC);
CREATE INDEX IF NOT EXISTS idx_email_uscita_thread
  ON email_uscita (thread_root_id);

CREATE TABLE IF NOT EXISTS clienti (
  id               TEXT PRIMARY KEY,
  ragione_sociale  TEXT NOT NULL,
  nome_contatto    TEXT,
  email            TEXT,
  telefono         TEXT,
  indirizzo        TEXT,
  citta            TEXT,
  provincia        TEXT,
  cap              TEXT,
  partita_iva      TEXT,
  -- Codice anagrafica Arca (cd_cf, es. C001579). L'id della riga e' id_cf:
  -- CreateDocEng vuole invece il codice, quindi va conservato a parte.
  arca_cd_cf       TEXT,
  note             TEXT,
  attivo           INTEGER NOT NULL DEFAULT 1 CHECK (attivo IN (0,1)),
  data_creazione   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clienti_ragione_sociale ON clienti (ragione_sociale);
CREATE INDEX IF NOT EXISTS idx_clienti_citta           ON clienti (citta);

-- Corrispondenze locali contatto email -> anagrafica Arca (clienti.id).
-- Non si scrive mai su Arca: serve a riconoscere i ticket che arrivano da
-- indirizzi di operatori/contatti non presenti nell'anagrafica dell'ERP.
CREATE TABLE IF NOT EXISTS clienti_contatti (
  id                 TEXT PRIMARY KEY,
  cliente_id         TEXT NOT NULL,
  email              TEXT NOT NULL,
  nome               TEXT,
  note               TEXT,
  data_creazione     TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_clienti_contatti_email   ON clienti_contatti (email);
CREATE INDEX IF NOT EXISTS idx_clienti_contatti_cliente ON clienti_contatti (cliente_id);

-- Corrispondenze locali numero di telefono -> anagrafica. Come per le email,
-- non viene scritto nulla su Arca. telefono_chiave e' la forma canonica usata
-- per riconoscere lo stesso numero scritto con/senza +39 o 0039.
CREATE TABLE IF NOT EXISTS clienti_telefoni (
  id                 TEXT PRIMARY KEY,
  cliente_id         TEXT NOT NULL,
  telefono           TEXT NOT NULL,
  telefono_chiave    TEXT NOT NULL,
  note               TEXT,
  data_creazione     TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_clienti_telefoni_chiave ON clienti_telefoni (telefono_chiave);
CREATE INDEX IF NOT EXISTS idx_clienti_telefoni_cliente ON clienti_telefoni (cliente_id);

-- Scheda commerciale del cliente: dati LOCALI (referenti, stato, priorita').
-- L'anagrafica resta quella sincronizzata da Arca: qui non si scrive nulla.
CREATE TABLE IF NOT EXISTS clienti_commerciale (
  cliente_id             TEXT PRIMARY KEY,
  referente_tecnico      TEXT,
  referente_decisionale  TEXT,
  email_decisionale      TEXT,
  telefono_decisionale   TEXT,
  stato_cliente          TEXT NOT NULL DEFAULT 'attivo'
                         CHECK (stato_cliente IN ('attivo','prospect','a_rischio','perso')),
  settore                TEXT,
  dimensione_aziendale   TEXT,
  priorita_commerciale   TEXT NOT NULL DEFAULT 'media'
                         CHECK (priorita_commerciale IN ('alta','media','bassa')),
  note_commerciali       TEXT,
  data_aggiornamento     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clienti_commerciale_stato
  ON clienti_commerciale (stato_cliente, priorita_commerciale);

-- Questionari inviati ai clienti. Il token NON si salva in chiaro: nel DB
-- resta solo l'hash SHA-256, il link completo viene mostrato una volta.
CREATE TABLE IF NOT EXISTS questionari (
  id                TEXT PRIMARY KEY,
  cliente_id        TEXT NOT NULL,
  token_hash        TEXT NOT NULL UNIQUE,
  stato             TEXT NOT NULL DEFAULT 'creato'
                    CHECK (stato IN ('creato','inviato','compilato','scaduto','annullato')),
  titolo            TEXT NOT NULL,
  messaggio         TEXT,
  destinatario      TEXT,
  scadenza          TEXT,
  inviato_il        TEXT,
  compilato_il      TEXT,
  esito_invio       TEXT,
  errore_invio      TEXT,
  creato_da         TEXT,
  data_creazione    TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_questionari_cliente
  ON questionari (cliente_id, data_creazione DESC);
CREATE INDEX IF NOT EXISTS idx_questionari_stato
  ON questionari (stato, data_creazione DESC);

-- Risposte del questionario: JSON completo + colonne chiave per l'analisi.
CREATE TABLE IF NOT EXISTS questionari_risposte (
  questionario_id   TEXT PRIMARY KEY,
  cliente_id        TEXT NOT NULL,
  risposte          TEXT NOT NULL,
  n_computer        INTEGER,
  n_server          INTEGER,
  arca_versione     TEXT,
  arca_licenze      INTEGER,
  n_software        INTEGER,
  nps               INTEGER,
  consenso_privacy  INTEGER NOT NULL DEFAULT 0,
  data_compilazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_questionari_risposte_cliente
  ON questionari_risposte (cliente_id, data_compilazione DESC);

CREATE TABLE IF NOT EXISTS email_inbox (
  id             TEXT PRIMARY KEY,
  message_id     TEXT NOT NULL UNIQUE,
  from_email     TEXT NOT NULL,
  from_nome      TEXT,
  subject        TEXT NOT NULL,
  body_preview   TEXT,
  body_html      TEXT,
  ticket_id      TEXT,
  -- Message-ID della prima email del thread (radice), anche se non ha ancora
  -- un ticket: raggruppa le risposte in coda "Da verificare".
  thread_root_id TEXT,
  -- Casella che ha ricevuto il messaggio (FK soft: la casella può essere
  -- eliminata, la colonna resta come storico). Serve a rispondere con lo
  -- stesso account che ha ricevuto la mail.
  casella_id     TEXT,
  stato          TEXT NOT NULL DEFAULT 'processata'
                 CHECK (stato IN ('processata','errore','ignorata')),
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_inbox_message_id ON email_inbox (message_id);
CREATE INDEX IF NOT EXISTS idx_email_inbox_ticket     ON email_inbox (ticket_id);
CREATE INDEX IF NOT EXISTS idx_email_inbox_stato      ON email_inbox (stato);

-- Allegati delle email in coda (Da verificare / Ignorate): il file vive in
-- uploads/ e viene collegato a allegati_messaggi quando si crea/aggancia il
-- ticket. Senza questa tabella gli allegati andrebbero persi.
CREATE TABLE IF NOT EXISTS allegati_inbox (
  id             TEXT PRIMARY KEY,
  message_id     TEXT NOT NULL,
  nome_file      TEXT NOT NULL,
  nome_originale TEXT NOT NULL,
  dimensione     INTEGER NOT NULL,
  tipo_mime      TEXT NOT NULL,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_allegati_inbox_message ON allegati_inbox (message_id);
-- NOTA: l'indice su casella_id NON sta qui: su un DB esistente la colonna
-- casella_id non esiste ancora a questo punto (CREATE TABLE IF NOT EXISTS e'
-- un no-op) e l'indice fallirebbe, bloccando executeMultiple prima della
-- creazione di caselle_email. Viene creato DOPO l'ALTER, nel blocco
-- incondizionato di initSchema().

-- Caselle email collegate all'app: ogni riga e' un account IMAP+SMTP che
-- l'IMAP worker polla per creare ticket, oppure un account Gmail collegato
-- via OAuth 2.0 (tipo='gmail', nessuna password: refresh token CIFRATO con
-- ENCRYPTION_KEY in oauth_refresh_token_cifrata, lib/cifratura.ts).
-- predefinita = account mittente per le uscite non collegate a una mail
-- in entrata (ticket creati manualmente). Gli admin garantiscono che sia
-- al massimo una riga predefinita=1.
CREATE TABLE IF NOT EXISTS caselle_email (
  id                TEXT PRIMARY KEY,
  etichetta         TEXT NOT NULL,
  indirizzo         TEXT NOT NULL UNIQUE,
  tipo              TEXT NOT NULL DEFAULT 'imap' CHECK (tipo IN ('imap','gmail')),
  imap_host         TEXT NOT NULL,
  imap_port         INTEGER NOT NULL DEFAULT 993,
  imap_secure       INTEGER NOT NULL DEFAULT 1 CHECK (imap_secure IN (0,1)),
  smtp_host         TEXT NOT NULL,
  smtp_port         INTEGER NOT NULL DEFAULT 587,
  smtp_secure       INTEGER NOT NULL DEFAULT 0 CHECK (smtp_secure IN (0,1)),
  utente            TEXT NOT NULL,
  password_cifrata  TEXT NOT NULL,
  -- Solo per tipo='gmail': refresh token OAuth cifrato (mai in chiaro).
  oauth_refresh_token_cifrata TEXT,
  -- Solo per tipo='gmail': epoch secondi del collegamento. Funge da high
  -- water mark: la query di polling usa "is:unread after:<questo valore>"
  -- per non importare le email gia' presenti nella casella.
  gmail_da_epoch    INTEGER,
  abilitata         INTEGER NOT NULL DEFAULT 1 CHECK (abilitata IN (0,1)),
  predefinita       INTEGER NOT NULL DEFAULT 0 CHECK (predefinita IN (0,1)),
  data_creazione    TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_caselle_email_abilitata ON caselle_email (abilitata);

-- Accesso degli operatori alle singole caselle. La presenza della riga vale
-- come autorizzazione: un operatore vede le email SOLO delle caselle qui
-- elencate. Gli amministratori non passano da questa tabella e vedono tutto.
CREATE TABLE IF NOT EXISTS caselle_operatori (
  casella_id     TEXT NOT NULL,
  operatore_id   TEXT NOT NULL,
  data_creazione TEXT NOT NULL,
  PRIMARY KEY (casella_id, operatore_id)
);

CREATE INDEX IF NOT EXISTS idx_caselle_operatori_operatore
  ON caselle_operatori (operatore_id);

CREATE TABLE IF NOT EXISTS progetti (
  id                 TEXT PRIMARY KEY,
  codice             TEXT NOT NULL UNIQUE,
  nome               TEXT NOT NULL,
  descrizione        TEXT,
  cliente_id         TEXT NOT NULL,
  stato              TEXT NOT NULL DEFAULT 'PIANIFICATO'
                     CHECK (stato IN ('PIANIFICATO','IN_CORSO','IN_PAUSA','COMPLETATO','ANNULLATO')),
  priorita           TEXT NOT NULL DEFAULT 'MEDIA' CHECK (priorita IN ('BASSA','MEDIA','ALTA')),
  responsabile       TEXT,
  -- Collaboratori oltre al responsabile: array JSON di nomi (lib/persone.ts).
  -- Il responsabile NON si ripete qui: e' il primo nome, nella colonna sopra.
  persone            TEXT NOT NULL DEFAULT '[]',
  data_inizio        TEXT,
  data_fine          TEXT,
  note               TEXT,
  attivo             INTEGER NOT NULL DEFAULT 1 CHECK (attivo IN (0,1)),
  data_creazione     TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_progetti_cliente ON progetti (cliente_id);
CREATE INDEX IF NOT EXISTS idx_progetti_stato   ON progetti (stato);

CREATE TABLE IF NOT EXISTS attivita (
  id                 TEXT PRIMARY KEY,
  progetto_id        TEXT,
  cliente_id         TEXT,
  titolo             TEXT NOT NULL,
  descrizione        TEXT,
  stato              TEXT NOT NULL DEFAULT 'DA_FARE'
                     CHECK (stato IN ('DA_FARE','IN_CORSO','COMPLETATA')),
  priorita           TEXT NOT NULL DEFAULT 'MEDIA' CHECK (priorita IN ('BASSA','MEDIA','ALTA')),
  data_inizio        TEXT,
  data_scadenza      TEXT,
  data_completamento TEXT,
  assegnatario       TEXT,
  -- Collaboratori oltre all'assegnatario: array JSON di nomi (lib/persone.ts).
  -- L'assegnatario NON si ripete qui: Google Calendar e la dashboard leggono
  -- quella colonna, e due elenchi divergerebbero.
  persone            TEXT NOT NULL DEFAULT '[]',
  data_creazione     TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attivita_progetto ON attivita (progetto_id);
CREATE INDEX IF NOT EXISTS idx_attivita_cliente  ON attivita (cliente_id);
CREATE INDEX IF NOT EXISTS idx_attivita_scadenza ON attivita (data_scadenza);
CREATE INDEX IF NOT EXISTS idx_attivita_stato    ON attivita (stato);

-- Etichette personalizzate del calendario. Il colore e' un hex libero
-- scelto dall'utente: la leggibilita' sui chip piccoli e' garantita dal
-- calcolo della luminanza lato client (testo bianco/nero), non da una
-- lista di token.
CREATE TABLE IF NOT EXISTS etichette (
  id             TEXT PRIMARY KEY,
  nome           TEXT NOT NULL UNIQUE,
  colore         TEXT NOT NULL DEFAULT '#6B7280',
  data_creazione TEXT NOT NULL
);

-- Assegnazione N:N tra attivita' ed etichette. Senza foreign key
-- applicate (coerente col resto del DB): la pulizia orfani la fa la
-- DELETE dell'etichetta.
CREATE TABLE IF NOT EXISTS attivita_etichette (
  attivita_id   TEXT NOT NULL,
  etichetta_id  TEXT NOT NULL,
  PRIMARY KEY (attivita_id, etichetta_id)
);

CREATE INDEX IF NOT EXISTS idx_attivita_etichette_etichetta ON attivita_etichette (etichetta_id);

CREATE TABLE IF NOT EXISTS progetti_tickets (
  id             TEXT PRIMARY KEY,
  progetto_id    TEXT NOT NULL,
  ticket_id      TEXT NOT NULL,
  data_creazione TEXT NOT NULL,
  UNIQUE (progetto_id, ticket_id)
);

CREATE INDEX IF NOT EXISTS idx_progetti_tickets_progetto ON progetti_tickets (progetto_id);
CREATE INDEX IF NOT EXISTS idx_progetti_tickets_ticket   ON progetti_tickets (ticket_id);

CREATE TABLE IF NOT EXISTS impostazioni (
  chiave             TEXT PRIMARY KEY,
  valore             TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attivita_google (
  attivita_id        TEXT PRIMARY KEY,
  calendar_id        TEXT NOT NULL,
  event_id           TEXT NOT NULL,
  stato              TEXT NOT NULL DEFAULT 'PENDENTE'
                     CHECK (stato IN ('PENDENTE','SINCRONIZZATO','ERRORE','DA_CANCELLARE')),
  tentativi          INTEGER NOT NULL DEFAULT 0,
  ultimo_errore      TEXT,
  data_sync          TEXT,
  data_creazione     TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attivita_google_stato    ON attivita_google (stato);
CREATE INDEX IF NOT EXISTS idx_attivita_google_calendar ON attivita_google (calendar_id);

-- Calendari esterni collegati (fase 1: feed ICS in sola lettura).
-- Una riga per calendario importato. L'app resta la fonte di verita' per le
-- attivita': queste righe NON partecipano alla sync in uscita verso Google.
-- La colonna feed_url_cifrato contiene l'URL segreto del feed cifrato
-- (lib/cifratura.ts): un URL iCal segreto e' a tutti gli effetti una credenziale.
CREATE TABLE IF NOT EXISTS calendari_sorgente (
  id                  TEXT PRIMARY KEY,
  nome                TEXT NOT NULL,
  tipo                TEXT NOT NULL DEFAULT 'ics'
                      CHECK (tipo IN ('ics','google_service_account','google_oauth')),
  feed_url_cifrato    TEXT,
  calendar_id         TEXT,
  subject_email       TEXT,
  sync_token          TEXT,
  oauth_refresh_token_cifrato TEXT,
  owner_operatore_id  TEXT,
  colore              TEXT NOT NULL DEFAULT '#6B7280',
  direzione           TEXT NOT NULL DEFAULT 'import'
                      CHECK (direzione IN ('import','export','bidirezionale')),
  abilitato           INTEGER NOT NULL DEFAULT 1 CHECK (abilitato IN (0,1)),
  timezone            TEXT NOT NULL DEFAULT 'Europe/Rome',
  ultimo_sync         TEXT,
  ultimo_errore       TEXT,
  data_creazione      TEXT NOT NULL,
  data_aggiornamento  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_calendari_sorgente_abilitato
  ON calendari_sorgente (abilitato);
CREATE INDEX IF NOT EXISTS idx_calendari_sorgente_owner
  ON calendari_sorgente (owner_operatore_id);

-- Eventi importati dai calendari esterni. NON sono attivita': vivono in una
-- tabella separata per non entrare nella sync Google in uscita (nessun loop) e
-- per poter essere cancellati/risincronizzati senza toccare il dominio.
-- data_inizio/data_scadenza sono gia' naive nel fuso di Europe/Rome, cosi'
-- la query del calendario resta la stessa; inizio_utc/fine_utc conservano
-- l'istante esatto per il futuro write-back.
-- sync_batch marca gli eventi visti nell'ultimo import: quelli con batch
-- diverso sono spariti dal feed e vengono rimossi.
CREATE TABLE IF NOT EXISTS eventi_esterni (
  id                  TEXT PRIMARY KEY,
  sorgente_id         TEXT NOT NULL,
  external_event_id   TEXT NOT NULL,
  ical_uid            TEXT,
  titolo              TEXT NOT NULL,
  descrizione         TEXT,
  luogo               TEXT,
  data_inizio         TEXT NOT NULL,
  data_scadenza       TEXT NOT NULL,
  tutto_il_giorno     INTEGER NOT NULL DEFAULT 0 CHECK (tutto_il_giorno IN (0,1)),
  timezone            TEXT NOT NULL DEFAULT 'Europe/Rome',
  inizio_utc          TEXT,
  fine_utc            TEXT,
  owner_operatore_id  TEXT,
  stato               TEXT NOT NULL DEFAULT 'confirmed',
  serie_id            TEXT,
  etag                TEXT,
  raw                 TEXT,
  sync_batch          TEXT,
  data_creazione      TEXT NOT NULL,
  data_aggiornamento  TEXT NOT NULL,
  UNIQUE (sorgente_id, external_event_id)
);

CREATE INDEX IF NOT EXISTS idx_eventi_esterni_sorgente_scadenza
  ON eventi_esterni (sorgente_id, data_scadenza);
CREATE INDEX IF NOT EXISTS idx_eventi_esterni_scadenza
  ON eventi_esterni (data_scadenza);

-- Tempi di lavorazione. Una voce appartiene a UNA cosa: un'attivita' (task di
-- progetto o evento sciolto), un ticket, oppure nessuna delle due (tempo
-- "generico", registrato dall'header quando non si e' scelto un bersaglio).
--
-- Non c'e' una FK verso attivita/tickets: le due tabelle hanno gia' cancellato
-- righe in passato (cascate) e il DB non applica le foreign key. Il bersaglio
-- vivo si risolve in lettura con un LEFT JOIN; una voce orfana resta un tempo
-- registrato e non sparisce dai totali storici.
--
-- "fine" NULL significa voce in corso: e' il cronometro attivo. E' uno stato
-- DERIVATO dalle date, mai una colonna: non puo' andare fuori sincrono.
CREATE TABLE IF NOT EXISTS voci_tempo (
  id                 TEXT PRIMARY KEY,
  attivita_id        TEXT,
  ticket_id          TEXT,
  operatore_id       TEXT NOT NULL,
  operatore          TEXT NOT NULL,
  descrizione        TEXT,
  inizio             TEXT NOT NULL,
  fine               TEXT,
  data_creazione     TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL,
  CHECK (attivita_id IS NULL OR ticket_id IS NULL)
);

-- Il cronometro attivo di un operatore si cerca sempre per operatore aperto.
CREATE INDEX IF NOT EXISTS idx_voci_tempo_operatore ON voci_tempo (operatore_id, fine);
CREATE INDEX IF NOT EXISTS idx_voci_tempo_attivita ON voci_tempo (attivita_id);
CREATE INDEX IF NOT EXISTS idx_voci_tempo_ticket   ON voci_tempo (ticket_id);
CREATE INDEX IF NOT EXISTS idx_voci_tempo_inizio   ON voci_tempo (inizio);

-- Agenti AI: definizione (prompt di sistema, modello, ruolo) e storico
-- delle esecuzioni. La definizione e' volutamente generica: ogni agente
-- e' un system prompt + un modello, i "strumenti" sono un JSON riservato
-- all'evoluzione futura (tool-calling). Le esecuzioni sono il log di
-- visualizzazione in UI (input, output, stato, durata, eventuale ticket
-- o cliente di contesto).
CREATE TABLE IF NOT EXISTS agenti (
  id               TEXT PRIMARY KEY,
  nome             TEXT NOT NULL,
  descrizione      TEXT,
  -- Cosa fa l'agente: assistente (ticket), contenuti (social), clienti (CRM)
  ruolo            TEXT NOT NULL DEFAULT 'assistente'
                   CHECK (ruolo IN ('assistente','contenuti','clienti','custom')),
  modello          TEXT NOT NULL DEFAULT '',
  system_prompt    TEXT NOT NULL,
  -- Istruzioni operative predefinite ("cosa deve fare"): il comportamento
  -- (system_prompt) dice COME rispondere, queste dicono COSA fare quando
  -- l'operatore non specifica altro. Sono accodate al prompt a ogni esecuzione.
  istruzioni_default TEXT,
  -- Messaggio mostrato nel Copilot prima del primo turno (benvenuto/istruzioni).
  messaggio_iniziale TEXT,
  -- JSON array di nomi strumenti (lib/agenti-tools.ts). Se vuoto l'agente e'
  -- solo conversazionale; se non vuoto l'esecuzione usa il loop strumenti
  -- IN-APP (query eseguite dalla nostra app sul nostro DB) e forza OpenRouter.
  strumenti        TEXT NOT NULL DEFAULT '[]',
  -- Backend per l'esecuzione: 'auto' = default globale (Hermes se configurato,
  -- altrimenti OpenRouter), oppure override esplicito per questo agente.
  provider         TEXT NOT NULL DEFAULT 'auto'
                   CHECK (provider IN ('auto','openrouter','hermes')),
  attivo           INTEGER NOT NULL DEFAULT 1 CHECK (attivo IN (0,1)),
  creato_da        TEXT,
  data_creazione   TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agenti_ruolo ON agenti (ruolo);
CREATE INDEX IF NOT EXISTS idx_agenti_attivo ON agenti (attivo);

CREATE TABLE IF NOT EXISTS agenti_esecuzioni (
  id             TEXT PRIMARY KEY,
  agente_id      TEXT NOT NULL,
  input_utente   TEXT NOT NULL,
  output         TEXT,
  stato          TEXT NOT NULL DEFAULT 'in_corso'
                 CHECK (stato IN ('in_corso','completata','errore')),
  errore         TEXT,
  modello        TEXT,
  prompt_tokens  INTEGER,
  completion_tokens INTEGER,
  durata_ms      INTEGER,
  operatore_id   TEXT,
  -- Contesto opzionale in JSON (ticket_id, cliente_id, ...): collega
  -- l'esecuzione alla risorsa di business da cui e' nata.
  contesto       TEXT,
  -- Trace JSON del loop strumenti: quali tool ha chiamato l'agente, con
  -- quali argomenti e sintesi dei risultati. NULL per le esecuzioni
  -- conversazionali senza strumenti.
  traccia        TEXT,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agenti_esecuzioni_agente ON agenti_esecuzioni (agente_id, data_creazione);
CREATE INDEX IF NOT EXISTS idx_agenti_esecuzioni_stato  ON agenti_esecuzioni (stato);

-- Registro attivita': traccia OGNI mutazione fatta dall'app (utente, agente,
-- API macchina o sistema). E' la base dell'audit: chi ha fatto cosa, su quale
-- entita', con quali dettagli. "dettagli" e' JSON libero (mai contenuto
-- sensibile: niente password o token).
CREATE TABLE IF NOT EXISTS registro_attivita (
  id             TEXT PRIMARY KEY,
  operatore_id   TEXT,
  origine        TEXT NOT NULL DEFAULT 'utente'
                 CHECK (origine IN ('utente','agente','api','sistema')),
  azione         TEXT NOT NULL,
  entita         TEXT,
  entita_id      TEXT,
  dettagli       TEXT,
  data           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_registro_data      ON registro_attivita (data);
CREATE INDEX IF NOT EXISTS idx_registro_entita    ON registro_attivita (entita, entita_id);
CREATE INDEX IF NOT EXISTS idx_registro_operatore ON registro_attivita (operatore_id);

-- Storico delle transizioni di stato di un ticket. Una riga per passaggio:
-- serve al calcolo SLA e al tasso di riapertura (CHIUSO/RISOLTO -> NUOVO/IN_CORSO).
CREATE TABLE IF NOT EXISTS tickets_storico_stati (
  id             TEXT PRIMARY KEY,
  ticket_id      TEXT NOT NULL,
  da_stato       TEXT,
  a_stato        TEXT NOT NULL,
  operatore_id   TEXT,
  operatore      TEXT,
  data           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_storico_stati_ticket ON tickets_storico_stati (ticket_id, data);

-- Tentativi di login per email+IP: rate limit e blocco temporaneo. Una riga
-- per coppia; il conteggio si azzera quando il blocco scade o al login valido.
CREATE TABLE IF NOT EXISTS tentativi_login (
  chiave           TEXT PRIMARY KEY,
  email            TEXT NOT NULL,
  ip               TEXT NOT NULL,
  tentativi        INTEGER NOT NULL DEFAULT 0,
  bloccato_fino    TEXT,
  ultimo_tentativo TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tentativi_email ON tentativi_login (email);
CREATE INDEX IF NOT EXISTS idx_tentativi_ip    ON tentativi_login (ip);

-- Chiavi API macchina (bot WhatsApp su Hermes). Si conserva solo l'HASH della
-- chiave: il valore in chiaro viene mostrato una volta sola alla creazione.
-- "ambiti" e' un array JSON di permessi (es. ["tickets:read","tickets:write"]).
CREATE TABLE IF NOT EXISTS chiavi_api (
  id             TEXT PRIMARY KEY,
  nome           TEXT NOT NULL,
  hash           TEXT NOT NULL UNIQUE,
  prefisso       TEXT NOT NULL,
  ambiti         TEXT NOT NULL DEFAULT '[]',
  attiva         INTEGER NOT NULL DEFAULT 1 CHECK (attiva IN (0,1)),
  ultimo_uso     TEXT,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chiavi_api_attiva ON chiavi_api (attiva);

-- Idempotenza delle chiamate macchina: la stessa Idempotency-Key restituisce
-- la risposta gia' prodotta invece di creare un doppione (es. retry del bot).
-- La colonna chiave e' COMPOSTA lato codice come "<chiave_api_id>:<Idempotency-Key>":
-- cosi' due bot che per caso scelgono la stessa stringa non si vedono la
-- risposta l'uno dell'altro, senza dover cambiare la PK su DB esistenti.
CREATE TABLE IF NOT EXISTS chiavi_idempotenza (
  chiave         TEXT PRIMARY KEY,
  risposta       TEXT NOT NULL,
  data_creazione TEXT NOT NULL
);

-- Proposte degli agenti: uno strumento di scrittura NON modifica nulla, crea
-- una proposta che un umano approva o rifiuta. L'approvazione esegue le
-- funzioni esistenti con l'identita' dell'operatore.
CREATE TABLE IF NOT EXISTS agenti_proposte (
  id             TEXT PRIMARY KEY,
  esecuzione_id  TEXT,
  agente_id      TEXT,
  conversazione_id TEXT,
  progetto_id    TEXT,
  tipo           TEXT NOT NULL,
  payload        TEXT NOT NULL,
  stato          TEXT NOT NULL DEFAULT 'in_attesa'
                 CHECK (stato IN ('in_attesa','approvata','rifiutata')),
  proposta_da    TEXT,
  deciso_da      TEXT,
  errore         TEXT,
  data_creazione TEXT NOT NULL,
  data_decisione TEXT
);

CREATE INDEX IF NOT EXISTS idx_agenti_proposte_stato ON agenti_proposte (stato, data_creazione);

-- Stato di lettura PER OPERATORE. La colonna notifications.letta resta per
-- compatibilita' con i dati esistenti, ma la verita' e' questa tabella: due
-- operatori che vedono la stessa notifica hanno letture indipendenti.
CREATE TABLE IF NOT EXISTS notifications_lette (
  notification_id TEXT NOT NULL,
  operatore_id    TEXT NOT NULL,
  data            TEXT NOT NULL,
  PRIMARY KEY (notification_id, operatore_id)
);

CREATE INDEX IF NOT EXISTS idx_notifications_lette_operatore ON notifications_lette (operatore_id);

-- Allegati arrivati per email e agganciati a un MESSAGGIO (non a una nota
-- tecnica). La tabella allegati richiede note_tecnica_id NOT NULL: per non
-- ricostruirla si usa questa accanto, con le stesse regole MIME.
CREATE TABLE IF NOT EXISTS allegati_messaggi (
  id             TEXT PRIMARY KEY,
  messaggio_id   TEXT NOT NULL,
  ticket_id      TEXT NOT NULL,
  nome_file      TEXT NOT NULL,
  nome_originale TEXT NOT NULL,
  dimensione     INTEGER NOT NULL,
  tipo_mime      TEXT NOT NULL,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_allegati_messaggi_messaggio ON allegati_messaggi (messaggio_id);
CREATE INDEX IF NOT EXISTS idx_allegati_messaggi_ticket    ON allegati_messaggi (ticket_id);

-- Allegati generici: bozze di invio, note interne (messaggio), progetti,
-- attivita' ed email inviate. I file vivono in uploads/ e seguono le stesse
-- regole MIME di allegati_messaggi. "temporaneo" viene collegato all'entita'
-- quando il messaggio/email viene salvato.
CREATE TABLE IF NOT EXISTS allegati_file (
  id             TEXT PRIMARY KEY,
  entita_tipo    TEXT NOT NULL DEFAULT 'temporaneo'
                 CHECK (entita_tipo IN ('temporaneo','messaggio','progetto','attivita','email')),
  entita_id      TEXT NOT NULL DEFAULT '',
  ticket_id      TEXT,
  nome_file      TEXT NOT NULL,
  nome_originale TEXT NOT NULL,
  dimensione     INTEGER NOT NULL,
  tipo_mime      TEXT NOT NULL,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_allegati_file_entita ON allegati_file (entita_tipo, entita_id);
CREATE INDEX IF NOT EXISTS idx_allegati_file_ticket ON allegati_file (ticket_id);

-- Allegati caricati direttamente dal ticket (tab Allegati): non dipendono da
-- messaggi, note o email, quindi vivono in una tabella dedicata senza
-- ricostruire il CHECK di allegati_file.
CREATE TABLE IF NOT EXISTS allegati_ticket (
  id             TEXT PRIMARY KEY,
  ticket_id      TEXT NOT NULL,
  nome_file      TEXT NOT NULL,
  nome_originale TEXT NOT NULL,
  dimensione     INTEGER NOT NULL,
  tipo_mime      TEXT NOT NULL,
  caricato_da    TEXT,
  data_creazione TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_allegati_ticket_ticket ON allegati_ticket (ticket_id);

-- Assegnazione degli agenti di libreria agli operatori. Un agente di libreria
-- e' visibile a tutti gli operatori per default. Una riga con abilitato = 0 lo
-- nasconde a QUELL'operatore, mentre pinnato = 1 lo porta nella barra rapida
-- del Copilot. Gli agenti personali non richiedono assegnazione.
CREATE TABLE IF NOT EXISTS agenti_assegnazioni (
  id             TEXT PRIMARY KEY,
  agente_id      TEXT NOT NULL,
  operatore_id   TEXT NOT NULL,
  abilitato      INTEGER NOT NULL DEFAULT 1 CHECK (abilitato IN (0,1)),
  pinnato        INTEGER NOT NULL DEFAULT 0 CHECK (pinnato IN (0,1)),
  ordine         INTEGER NOT NULL DEFAULT 0,
  data_creazione TEXT NOT NULL,
  UNIQUE (agente_id, operatore_id)
);

CREATE INDEX IF NOT EXISTS idx_agenti_assegnazioni_operatore
  ON agenti_assegnazioni (operatore_id, abilitato);
CREATE INDEX IF NOT EXISTS idx_agenti_assegnazioni_agente
  ON agenti_assegnazioni (agente_id);

-- Conversazioni del Copilot: un thread per agente + operatore. Il log delle
-- singole esecuzioni resta in agenti_esecuzioni (conversazione_id le collega),
-- quindi qui si conservano solo titolo e contesto iniziale.
CREATE TABLE IF NOT EXISTS agenti_conversazioni (
  id                 TEXT PRIMARY KEY,
  agente_id          TEXT NOT NULL,
  operatore_id       TEXT NOT NULL,
  titolo             TEXT,
  contesto           TEXT,
  data_creazione     TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agenti_conversazioni_operatore
  ON agenti_conversazioni (operatore_id, data_aggiornamento DESC);
CREATE INDEX IF NOT EXISTS idx_agenti_conversazioni_agente
  ON agenti_conversazioni (agente_id);

-- Rapportini di chiusura ticket: un documento per ticket, generato alla
-- chiusura con ore, note e dati cliente. I dati del cliente sono uno SNAPSHOT
-- (non un join): il rapportino deve restare identico anche se l'anagrafica
-- cambia. "voci" e' il dettaglio ore per operatore in JSON. Le colonne arca_*
-- preparano l'invio all'ERP, per ora non configurato.
CREATE TABLE IF NOT EXISTS rapportini (
  id                      TEXT PRIMARY KEY,
  ticket_id               TEXT NOT NULL UNIQUE,
  cliente_id              TEXT,
  numero                  TEXT NOT NULL,
  stato                   TEXT NOT NULL DEFAULT 'bozza'
                          CHECK (stato IN ('bozza','confermato','esportato','errore')),
  data_creazione          TEXT NOT NULL,
  data_aggiornamento      TEXT NOT NULL,
  data_chiusura           TEXT,
  operatore_id            TEXT,
  operatore               TEXT,
  cliente_ragione_sociale TEXT NOT NULL,
  cliente_partita_iva     TEXT,
  cliente_indirizzo       TEXT,
  cliente_citta           TEXT,
  cliente_provincia       TEXT,
  cliente_cap             TEXT,
  cliente_email           TEXT,
  cliente_telefono        TEXT,
  ticket_numero           TEXT NOT NULL,
  modulo_software         TEXT,
  sommario                TEXT,
  descrizione             TEXT,
  attivita                TEXT,
  note_aggiuntive         TEXT,
  minuti_totali           INTEGER NOT NULL DEFAULT 0,
  voci                    TEXT NOT NULL DEFAULT '[]',
  arca_stato              TEXT NOT NULL DEFAULT 'da_configurare',
  arca_riferimento        TEXT,
  arca_inviato_il         TEXT,
  arca_errore             TEXT,
  -- Snapshot del codice cliente e del documento creato in Arca. Il legame
  -- ticket <-> rapportino Arca vive solo qui: CreateDocEng non lo espone.
  arca_cd_cf              TEXT,
  arca_id_dotes           TEXT,
  arca_numero_doc         TEXT,
  arca_esercizio          TEXT,
  arca_tentativi          INTEGER NOT NULL DEFAULT 0,
  arca_ultimo_tentativo   TEXT,
  creato_da               TEXT
);

CREATE INDEX IF NOT EXISTS idx_rapportini_stato
  ON rapportini (stato, data_creazione DESC);
CREATE INDEX IF NOT EXISTS idx_rapportini_cliente
  ON rapportini (cliente_id, data_creazione DESC);

-- Battito dei processi worker (IMAP/Gmail/sync clienti/calendari). L'API
-- /api/health la legge per distinguere "web vivo" da "worker vivo": sono due
-- container separati dal deploy docker a servizi split.
CREATE TABLE IF NOT EXISTS worker_heartbeat (
  nome           TEXT PRIMARY KEY,
  ultimo_battito TEXT NOT NULL,
  dettagli       TEXT
);
`;

// NOTA sui due vincoli dello SCHEMA (che viene splittato su ";"):
//  - nessun DDL puo' contenere un ";" dentro un letterale;
//  - nessun DDL puo' contenere un "@" nudo dentro un letterale, perche'
//    prepare() riscrive /@([A-Za-z0-9_]+)/ in ":nome" ANCHE dentro le stringhe.
// In particolare calendar_id contiene "@" (es. "info@azienda.it"): va sempre
// passato come parametro, mai interpolato in una query.

// Schema inizializzato in modo lazy: la prima query reale del processo
// attiva la creazione tabelle/migrazioni; a build-time non viene eseguito nulla.
let schemaPromise: Promise<void> | null = null;

function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = initSchema().catch((err) => {
      console.error("Errore nell'inizializzazione dello schema su Turso:", err);
      schemaPromise = null; // permette il retry alla prossima query
    });
  }
  return schemaPromise;
}

async function initSchema(): Promise<void> {
  const client = getClient();

  // Tutto lo schema in UNA sola richiesta HTTP: prima erano 50 `execute` in
  // serie, cioe' 50 round-trip (~10s su un DB remoto) pagati al primo accesso
  // di ogni processo. Gli statement sono idempotenti (`IF NOT EXISTS`).
  await client.executeMultiple(SCHEMA);

  // Aggiunta di colonne (non dati): deve girare a OGNI avvio, anche su un
  // database che ha gia' registrato la versione dello schema. Il gate sotto
  // protegge le migrazioni pesanti (o di dati), non queste. `CREATE TABLE IF
  // NOT EXISTS` sopra non tocca una tabella esistente, quindi senza questo
  // blocco un DB gia' creato resterebbe senza `persone` e ogni SELECT
  // fallirebbe con "no such column".
  try {
    await getClient().execute("ALTER TABLE progetti ADD COLUMN persone TEXT NOT NULL DEFAULT '[]'");
  } catch { /* Column already exists */ }
  try {
    await getClient().execute("ALTER TABLE attivita ADD COLUMN persone TEXT NOT NULL DEFAULT '[]'");
  } catch { /* Column already exists */ }
  // Casella di provenienza di ogni email in entrata (multi-casella): su un
  // DB creato prima di questa feature la colonna manca, quindi va aggiunta
  // a ogni avvio come le due sopra.
  try {
    await getClient().execute("ALTER TABLE email_inbox ADD COLUMN casella_id TEXT");
  } catch { /* Column already exists */ }
  try {
    await getClient().execute(
      "CREATE INDEX IF NOT EXISTS idx_email_inbox_casella ON email_inbox (casella_id)"
    );
  } catch { /* Index already exists */ }
  // Caselle Gmail via OAuth: colonne aggiunte dopo la creazione originale
  // della tabella, quindi su un DB esistente vanno messe qui (idempotenti,
  // fuori dal gate di versione, come le ALTER sopra).
  try {
    await getClient().execute(
      "ALTER TABLE caselle_email ADD COLUMN tipo TEXT NOT NULL DEFAULT 'imap'"
    );
  } catch { /* Column already exists */ }
  try {
    await getClient().execute(
      "ALTER TABLE caselle_email ADD COLUMN oauth_refresh_token_cifrata TEXT"
    );
  } catch { /* Column already exists */ }
  try {
    await getClient().execute(
      "ALTER TABLE caselle_email ADD COLUMN gmail_da_epoch INTEGER"
    );
  } catch { /* Column already exists */ }
  // Calendari esterni: delega Workspace (subject_email) e cursore del sync
  // incrementale Google (sync_token). Additive: i DB creati nella Fase 1 non
  // hanno ancora queste colonne.
  try {
    await getClient().execute(
      "ALTER TABLE calendari_sorgente ADD COLUMN subject_email TEXT"
    );
  } catch { /* Column already exists */ }
  try {
    await getClient().execute(
      "ALTER TABLE calendari_sorgente ADD COLUMN sync_token TEXT"
    );
  } catch { /* Column already exists */ }
  try {
    await getClient().execute(
      "ALTER TABLE calendari_sorgente ADD COLUMN oauth_refresh_token_cifrato TEXT"
    );
  } catch { /* Column already exists */ }
  // Agenti AI: provider per agente + trace delle esecuzioni con strumenti.
  try {
    await getClient().execute(
      "ALTER TABLE agenti ADD COLUMN provider TEXT NOT NULL DEFAULT 'auto'"
    );
  } catch { /* Column already exists */ }
  try {
    await getClient().execute(
      "ALTER TABLE agenti_esecuzioni ADD COLUMN traccia TEXT"
    );
  } catch { /* Column already exists */ }
  // Isolamento per credenziale: il ticket creato da una chiave API macchina
  // ricorda la chiave, cosi' un'altra chiave non puo' leggerlo/scriverlo.
  // NULL = ticket creato da UI/email/webhook (nessuna chiave associata).
  try {
    await getClient().execute("ALTER TABLE tickets ADD COLUMN created_by_key_id TEXT");
  } catch { /* Column already exists */ }
  try {
    await getClient().execute(
      "CREATE INDEX IF NOT EXISTS idx_tickets_created_by_key ON tickets (created_by_key_id)"
    );
  } catch { /* Index already exists */ }

  // --- Fase 1: colonne additive (sempre, come le ALTER sopra) ---
  // `versione_sessione` sta nel JWT: incrementarla revoca tutte le sessioni
  // aperte dell'operatore (cambio password, disattivazione forzata).
  const colonneAggiuntive = [
    "ALTER TABLE operatori ADD COLUMN versione_sessione INTEGER NOT NULL DEFAULT 0",
    // Deroga TLS esplicita per singola casella (certificati non validi).
    "ALTER TABLE caselle_email ADD COLUMN tls_non_verificato INTEGER NOT NULL DEFAULT 0",
    // Colonne strutturate accanto a quelle testuali (che restano e vengono
    // scritte in parallelo finche' la migrazione non e' consolidata).
    "ALTER TABLE tickets ADD COLUMN operatore_id TEXT",
    "ALTER TABLE tickets ADD COLUMN cliente_id TEXT",
    // Numero da cui il cliente ha chiamato il centralino: distinto dal
    // telefono del referente/cliente (tickets.telefono).
    "ALTER TABLE tickets ADD COLUMN telefono_chiamante TEXT",
    "ALTER TABLE tickets ADD COLUMN creato_il TEXT",
    "ALTER TABLE tickets ADD COLUMN aggiornato_il TEXT",
    "ALTER TABLE tickets ADD COLUMN chiuso_il TEXT",
    "ALTER TABLE tickets ADD COLUMN preso_in_carico_il TEXT",
    "ALTER TABLE tickets ADD COLUMN canale TEXT NOT NULL DEFAULT 'manuale'",
    "ALTER TABLE tickets ADD COLUMN eliminato_il TEXT",
    // NULL = notifica per tutti gli admin; valorizzato = solo quell'operatore.
    "ALTER TABLE notifications ADD COLUMN destinatario_id TEXT",
    // Feed unico notifiche/messaggi: categoria per i filtri, mittente per i
    // messaggi tra operatori e thread_id per raggruppare una conversazione.
    "ALTER TABLE notifications ADD COLUMN categoria TEXT",
    "ALTER TABLE notifications ADD COLUMN mittente_id TEXT",
    "ALTER TABLE notifications ADD COLUMN mittente_nome TEXT",
    "ALTER TABLE notifications ADD COLUMN thread_id TEXT",
    // --- Fase 2: triage email e threading ---
    "ALTER TABLE email_inbox ADD COLUMN esito_ai TEXT",
    "ALTER TABLE email_inbox ADD COLUMN confidenza REAL",
    "ALTER TABLE email_inbox ADD COLUMN motivo TEXT",
    "ALTER TABLE email_inbox ADD COLUMN in_reply_to TEXT",
    "ALTER TABLE email_inbox ADD COLUMN riferimenti TEXT",
    // Ticket candidato per una risposta ambigua: la UI lo propone con
    // "Aggancia", senza agganciare d'ufficio (lib/threading.ts).
    "ALTER TABLE email_inbox ADD COLUMN ticket_suggerito_id TEXT",
    // Corpo testuale completo: serve a creare/agganciare il ticket dalla coda
    // "Da verificare" senza riprocessare l'email.
    "ALTER TABLE email_inbox ADD COLUMN body_text TEXT",
    // Radice del thread per raggruppare le risposte in "Da verificare".
    "ALTER TABLE email_inbox ADD COLUMN thread_root_id TEXT",
    // Esito FINALE del triage: ticket | da_verificare | ignora.
    // La colonna storica `stato` continua a usare i valori ammessi dal suo
    // CHECK (processata/errore/ignorata): il nuovo stato vive qui, senza
    // ricostruire la tabella (migrazione additiva).
    "ALTER TABLE email_inbox ADD COLUMN stato_triage TEXT",
    // Correzione umana del triage (materiale per migliorare il prompt).
    "ALTER TABLE email_inbox ADD COLUMN correzione_umana TEXT",
    "ALTER TABLE email_inbox ADD COLUMN corretto_da TEXT",
    "ALTER TABLE email_log ADD COLUMN message_id TEXT",
    "ALTER TABLE email_log ADD COLUMN in_reply_to TEXT",
    "ALTER TABLE email_log ADD COLUMN riferimenti TEXT",
    // Testo semplice del messaggio (senza template HTML): la timeline del
    // ticket mostra solo il corpo scritto dall'operatore.
    "ALTER TABLE email_log ADD COLUMN corpo_testo TEXT",
    // Message-ID dell'email in ingresso da cui nasce il messaggio: permette
    // alla conversazione di mostrare oggetto/mittente/data reali e allegati.
    "ALTER TABLE messages ADD COLUMN email_message_id TEXT",
    // Impostazioni di triage per casella e cursore UID persistente.
    "ALTER TABLE caselle_email ADD COLUMN triage_attivo INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE caselle_email ADD COLUMN triage_soglia REAL NOT NULL DEFAULT 0.7",
    "ALTER TABLE caselle_email ADD COLUMN triage_priorita TEXT",
    "ALTER TABLE caselle_email ADD COLUMN triage_operatore TEXT",
    // 1 = modalita' osservazione: classifica ma crea comunque il ticket.
    "ALTER TABLE caselle_email ADD COLUMN triage_osservazione INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE caselle_email ADD COLUMN ultimo_uid INTEGER",
    "ALTER TABLE caselle_email ADD COLUMN uid_validita INTEGER",
    // --- Fase 4: agenti con proprietario/visibilita e costo per esecuzione ---
    "ALTER TABLE agenti ADD COLUMN proprietario_id TEXT",
    "ALTER TABLE agenti ADD COLUMN visibilita TEXT NOT NULL DEFAULT 'libreria'",
    "ALTER TABLE agenti_esecuzioni ADD COLUMN costo_stimato REAL",
    // --- Fase 5: conversazioni Copilot e tracciamento dell'origine del run ---
    // conversazione_id collega i turni dello stesso thread; provider e
    // avviata_da rendono leggibile il monitor (chi ha avviato e con quale
    // backend), parent_id resta per le esecuzioni figlie (trigger/schedule).
    "ALTER TABLE agenti_esecuzioni ADD COLUMN conversazione_id TEXT",
    "ALTER TABLE agenti_esecuzioni ADD COLUMN provider TEXT",
    "ALTER TABLE agenti_esecuzioni ADD COLUMN avviata_da TEXT NOT NULL DEFAULT 'operatore'",
    "ALTER TABLE agenti_esecuzioni ADD COLUMN parent_id TEXT",
    // --- Fase 6: configurazione dell'agente modificabile in ogni momento ---
    "ALTER TABLE agenti ADD COLUMN istruzioni_default TEXT",
    "ALTER TABLE agenti ADD COLUMN messaggio_iniziale TEXT",
    // --- Integrazione Arca: codice cliente per CreateDocEng e stato invio ---
    // Additive e idempotenti: il DB di produzione esiste gia'. `arca_cd_cf`
    // su clienti viene popolato dalla sync (dbo_CF.cd_cf).
    "ALTER TABLE clienti ADD COLUMN arca_cd_cf TEXT",
    "ALTER TABLE rapportini ADD COLUMN arca_cd_cf TEXT",
    "ALTER TABLE rapportini ADD COLUMN arca_id_dotes TEXT",
    "ALTER TABLE rapportini ADD COLUMN arca_numero_doc TEXT",
    "ALTER TABLE rapportini ADD COLUMN arca_esercizio TEXT",
    "ALTER TABLE rapportini ADD COLUMN arca_tentativi INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE rapportini ADD COLUMN arca_ultimo_tentativo TEXT",
    // Token del link pubblico di tracciamento inviato al cliente.
    "ALTER TABLE tickets ADD COLUMN tracking_token TEXT",
    // Scadenza manuale del ticket (solo data, YYYY-MM-DD).
    "ALTER TABLE tickets ADD COLUMN data_scadenza TEXT",
    // Collegamento della notifica all'email in arrivo (per aprire dettaglio e
    // azioni di triage direttamente dal centro notifiche).
    "ALTER TABLE notifications ADD COLUMN email_inbox_id TEXT",
    // Collegamento della notifica all'avviso di richiesta di contatto.
    "ALTER TABLE notifications ADD COLUMN richiesta_contatto_id TEXT",
    // Anagrafica collegata alla richiesta di contatto (colonna aggiunta dopo
    // la creazione iniziale della tabella).
    "ALTER TABLE richieste_contatto ADD COLUMN cliente_id TEXT",
    // Client Posta: archivio reversibile di una email (sparisce da In arrivo
    // e finisce in Gestite senza toccare lo stato del triage).
    "ALTER TABLE email_inbox ADD COLUMN gestita_il TEXT",
    "ALTER TABLE email_inbox ADD COLUMN gestito_da TEXT",
    // Chi ha creato la casella: un operatore puo' modificarla/eliminarla
    // solo se e' sua; le caselle storiche (NULL) restano in carico all'admin.
    "ALTER TABLE caselle_email ADD COLUMN creata_da TEXT",
  ];
  for (const sql of colonneAggiuntive) {
    try {
      await getClient().execute(sql);
    } catch { /* Column already exists */ }
  }

  const indiciAggiuntivi = [
    "CREATE INDEX IF NOT EXISTS idx_tickets_operatore_id ON tickets (operatore_id)",
    "CREATE INDEX IF NOT EXISTS idx_tickets_cliente_id ON tickets (cliente_id)",
    "CREATE INDEX IF NOT EXISTS idx_tickets_creato_il ON tickets (creato_il)",
    "CREATE INDEX IF NOT EXISTS idx_tickets_eliminato_il ON tickets (eliminato_il)",
    "CREATE INDEX IF NOT EXISTS idx_tickets_canale ON tickets (canale)",
    "CREATE INDEX IF NOT EXISTS idx_notifications_destinatario ON notifications (destinatario_id)",
    // Feed Notifiche: filtro per categoria e ordine cronologico, lookup per
    // ticket (badge "aggiornato") e per thread (messaggi tra operatori).
    "CREATE INDEX IF NOT EXISTS idx_notifications_categoria ON notifications (categoria, data_creazione DESC)",
    "CREATE INDEX IF NOT EXISTS idx_notifications_ticket ON notifications (ticket_id)",
    "CREATE INDEX IF NOT EXISTS idx_notifications_thread ON notifications (thread_id)",
    // La coda di triage filtra per stato_triage (colonna aggiunta dopo), non
    // per la vecchia `stato`: senza indice era una scansione a ogni apertura
    // della dashboard e a ogni poll del pannello.
    "CREATE INDEX IF NOT EXISTS idx_email_inbox_triage ON email_inbox (stato_triage, data_creazione DESC)",
    "CREATE INDEX IF NOT EXISTS idx_email_inbox_thread ON email_inbox (thread_root_id)",
    // Threading delle risposte: lookup per In-Reply-To e per Message-ID inviato.
    "CREATE INDEX IF NOT EXISTS idx_email_inbox_in_reply_to ON email_inbox (in_reply_to)",
    "CREATE INDEX IF NOT EXISTS idx_email_inbox_gestita ON email_inbox (gestita_il, data_creazione DESC)",
    "CREATE INDEX IF NOT EXISTS idx_email_inbox_casella_data ON email_inbox (casella_id, data_creazione DESC)",
    "CREATE INDEX IF NOT EXISTS idx_email_log_message_id ON email_log (message_id)",
    // Task personali/team: filtro per assegnatario e stato, ordine per data.
    "CREATE INDEX IF NOT EXISTS idx_attivita_assegnatario ON attivita (assegnatario, stato, data_scadenza)",
    "CREATE INDEX IF NOT EXISTS idx_attivita_stato_scadenza ON attivita (stato, data_scadenza)",
    // Monitor agenti: thread di una conversazione e timeline per operatore.
    "CREATE INDEX IF NOT EXISTS idx_agenti_esecuzioni_conversazione ON agenti_esecuzioni (conversazione_id, data_creazione)",
    "CREATE INDEX IF NOT EXISTS idx_agenti_esecuzioni_operatore ON agenti_esecuzioni (operatore_id, data_creazione DESC)",
    // Direzione: le voci APERTE (fine NULL) si cercano per tutti gli operatori.
    // L'indice esistente parte da operatore_id, quindi non aiuta questa query.
    "CREATE INDEX IF NOT EXISTS idx_voci_tempo_fine ON voci_tempo (fine)",
    // Proposte agente: collegamento al thread Copilot e stato di errore.
    "ALTER TABLE agenti_proposte ADD COLUMN conversazione_id TEXT",
    "ALTER TABLE agenti_proposte ADD COLUMN errore TEXT",
    "ALTER TABLE agenti_proposte ADD COLUMN progetto_id TEXT",
    "CREATE INDEX IF NOT EXISTS idx_agenti_proposte_conversazione ON agenti_proposte (conversazione_id, data_creazione)",
    "CREATE INDEX IF NOT EXISTS idx_agenti_proposte_operatore ON agenti_proposte (proposta_da, stato, data_creazione)",
    // Monitor invio Arca: si cercano i rapportini per stato invio.
    "CREATE INDEX IF NOT EXISTS idx_rapportini_arca_stato ON rapportini (arca_stato, data_creazione DESC)",
    // Link pubblico: lookup per token. UNIQUE per non servire due ticket.
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_tracking_token ON tickets (tracking_token)",
    // Escalation: scan dei ticket IN_CORSO per priorità e deduplica delle
    // notifiche per ticket+destinatario.
    "CREATE INDEX IF NOT EXISTS idx_tickets_escalation ON tickets (stato, priorita, eliminato_il)",
    "CREATE INDEX IF NOT EXISTS idx_notifications_escalation ON notifications (tipo, ticket_id, destinatario_id, data_creazione)",
    // Link locale ↔ Arca: la sync cerca prima per codice Arca.
    "CREATE INDEX IF NOT EXISTS idx_clienti_arca_cd_cf ON clienti (arca_cd_cf)",
    "CREATE INDEX IF NOT EXISTS idx_tickets_data_scadenza ON tickets (data_scadenza)",
    "CREATE INDEX IF NOT EXISTS idx_notifications_email_inbox ON notifications (email_inbox_id)",
    "CREATE INDEX IF NOT EXISTS idx_notifications_richiesta_contatto ON notifications (richiesta_contatto_id)",
    "CREATE INDEX IF NOT EXISTS idx_richieste_contatto_cliente ON richieste_contatto (cliente_id)",
    "CREATE INDEX IF NOT EXISTS idx_ticket_assegnatari_ticket ON ticket_assegnatari (ticket_id)",
  ];
  for (const sql of indiciAggiuntivi) {
    try {
      await getClient().execute(sql);
    } catch { /* Index already exists */ }
  }
  // Backfill assegnatari multipli dai ticket esistenti: solo per i ticket che
  // non hanno ancora righe in ticket_assegnatari. Se l'operatore viene tolto
  // (e la colonna storica azzerata) non viene riaggiunto.
  try {
    await getClient().execute(
      `INSERT OR IGNORE INTO ticket_assegnatari (ticket_id, operatore_id, data_creazione)
       SELECT t.id,
              COALESCE(t.operatore_id, o.id),
              COALESCE(t.creato_il, t.data_creazione)
       FROM tickets t
       JOIN operatori o
         ON o.id = t.operatore_id
         OR (
           t.operatore_id IS NULL
           AND TRIM(COALESCE(t.operatore, '')) <> ''
           AND lower(trim(o.nome)) = lower(trim(t.operatore))
         )
       WHERE NOT EXISTS (
         SELECT 1 FROM ticket_assegnatari ta WHERE ta.ticket_id = t.id
       )`
    );
  } catch { /* tabella non ancora disponibile su DB molto vecchi */ }
  // Backfill della categoria per le notifiche create prima del feed unico.
  // WHERE categoria IS NULL lo rende idempotente.
  try {
    await getClient().execute(
      `UPDATE notifications
       SET categoria = CASE
         WHEN ticket_id IS NOT NULL OR tipo IN ('nuovo_ticket','riapertura','ticket_aggiornato') THEN 'ticket'
         ELSE 'sistema'
       END
       WHERE categoria IS NULL`
    );
  } catch { /* colonna non ancora presente su DB molto vecchi */ }
  // Contatore ticket: una riga in impostazioni, inizializzata al massimo
  // numero gia' assegnato. Da qui in poi createTicket lo incrementa dentro la
  // stessa transazione dell'INSERT (niente piu' Date.now(), che collideva).
  // Il SELECT MAX gira solo la prima volta: un INSERT OR IGNORE lo
  // rieseguirebbe a ogni avvio (scansione completa di tickets inutile).
  try {
    const contatore = await getClient().execute(
      "SELECT 1 AS uno FROM impostazioni WHERE chiave = 'contatore_ticket'"
    );
    if (contatore.rows.length === 0) {
      await getClient().execute({
        sql: `INSERT INTO impostazioni (chiave, valore, data_aggiornamento)
              SELECT 'contatore_ticket',
                     CAST(COALESCE(MAX(CAST(substr(numero, 6) AS INTEGER)), 0) AS TEXT),
                     :ts
              FROM tickets`,
        args: [new Date().toISOString()],
      });
    }
  } catch { /* gia' inizializzato */ }

  // Le migrazioni sotto restano idempotenti, ma la pulizia dei contatti legge
  // tutta la tabella `tickets`: gira una volta per database, non a ogni avvio.
  if ((await leggiVersioneSchema(client)) >= SCHEMA_VERSION) return;

  // Migration: add links column if missing
  try {
    await getClient().execute("ALTER TABLE knowledge_docs ADD COLUMN links TEXT DEFAULT '[]'");
  } catch {
    // Column already exists
  }
  // Migration: make email NOT NULL on tickets (set default for existing nulls)
  try {
    await getClient().execute("UPDATE tickets SET email = 'sconosciuto@placeholder.it' WHERE email IS NULL");
    await getClient().execute("ALTER TABLE tickets ALTER COLUMN email TEXT NOT NULL");
  } catch {
    // Column already NOT NULL or migration not needed
  }
  // Migration: fix contact data - extract phone and email from contatto field
  const updatesContatti = [];
  try {
    // Find tickets where contatto contains email or phone patterns
    const ticketsWithMixedContact = await getClient().execute(
      `SELECT id, contatto, telefono, email FROM tickets
       WHERE contatto LIKE '%@%'
          OR contatto LIKE '%+39%'
          OR contatto LIKE '%0039%'
          OR (contatto GLOB '*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*' AND contatto != 'Non fornito')
          OR email = 'sconosciuto@placeholder.it'`
    );
    for (const row of ticketsWithMixedContact.rows) {
      const contatto = (row.contatto as string) || "";
      let telefono = (row.telefono as string) || null;
      let email = (row.email as string) || null;
      let nomeContatto = contatto;

      // Reset placeholder email
      if (email === "sconosciuto@placeholder.it") {
        email = null;
      }

      // Extract email if present in contatto
      const emailMatch = contatto.match(/[\w.+-]+@[\w.-]+\.\w{2,}/);
      if (emailMatch && !email) {
        email = emailMatch[0];
        nomeContatto = nomeContatto.replace(emailMatch[0], "").replace(/[<>]/g, "").trim();
      }

      // Extract phone if present in contatto
      const phoneMatch = contatto.match(/(?:\+39|0039)\s*[\d\s\-]{8,15}|(?<!\d)[\d\s\-]{8,15}(?!\d)/);
      if (phoneMatch && !telefono) {
        telefono = phoneMatch[0].trim();
        nomeContatto = nomeContatto.replace(phoneMatch[0], "").trim();
      }

      // Clean up separators and extra spaces
      nomeContatto = nomeContatto.replace(/[-–—,;|/\\]+/g, " ").replace(/\s{2,}/g, " ").trim();
      if (!nomeContatto) nomeContatto = "Non fornito";

      updatesContatti.push({
        sql: `UPDATE tickets SET contatto = :contatto, telefono = :telefono, email = :email WHERE id = :id`,
        // Nessun recapito trovato -> placeholder, non NULL: la colonna puo'
        // essere NOT NULL su qualche installazione e un UPDATE fallito
        // bloccherebbe l'intera migrazione dei contatti.
        args: [nomeContatto, telefono, email || 'sconosciuto@placeholder.it', row.id as string],
      });
    }
  } catch {
    // Migration not needed or already applied
  }
  // Un solo round-trip per tutte le righe (prima era un UPDATE per riga).
  // Best effort come gli altri blocchi: un errore qui non deve impedire
  // l'uso dell'app.
  if (updatesContatti.length > 0) {
    try {
      await client.batch(updatesContatti, "write");
    } catch (err) {
      console.error("Migrazione contatti non applicata:", err);
    }
  }
  // Migration: add time tracking columns
  try {
    await getClient().execute("ALTER TABLE tickets ADD COLUMN data_inizio_lavoro TEXT");
  } catch { /* Column already exists */ }
  try {
    await getClient().execute("ALTER TABLE tickets ADD COLUMN tempo_stimato_minuti INTEGER");
  } catch { /* Column already exists */ }
  try {
    await getClient().execute("ALTER TABLE tickets ADD COLUMN tempo_effettivo_minuti INTEGER");
  } catch { /* Column already exists */ }

  // Backfill v3: colonne strutturate dai valori testuali storici. Gira una
  // volta per database; nessuna colonna vecchia viene rimossa e le colonne
  // testuali continuano a essere scritte in parallelo.
  try {
    await backfillStrutturato(client);
  } catch (err) {
    // Non blocca l'app: la versione dello schema non viene registrata, quindi
    // il prossimo avvio riprova.
    console.error("Backfill struttura ticket non applicato:", err);
  }

  // v4: nuovo default degli agenti. Chi era sul vecchio default gpt-4o-mini
  // passa a DeepSeek; gli altri modelli restano invariati.
  try {
    await getClient().execute(
      "UPDATE agenti SET modello = 'deepseek/deepseek-v4.1-flash-1017' WHERE modello = 'openai/gpt-4o-mini'"
    );
  } catch (err) {
    console.error("Migrazione modello agenti non applicata:", err);
  }

  // v5: backfill di created_by_key_id per i ticket WhatsApp nati prima della
  // colonna. Solo con UNA chiave attiva è certo chi li ha creati; con più chiavi
  // restano NULL e la route li nega (default sicuro). Gira una volta sola.
  try {
    await getClient().execute(
      `UPDATE tickets SET created_by_key_id = (
         SELECT id FROM chiavi_api WHERE attiva = 1
       )
       WHERE created_by_key_id IS NULL
         AND canale = 'whatsapp'
         AND (SELECT COUNT(*) FROM chiavi_api WHERE attiva = 1) = 1`
    );
  } catch (err) {
    console.error("Backfill created_by_key_id non applicato:", err);
  }

  // v5: riformatta le chiavi di idempotenza del vecchio formato. È una UPDATE
  // di manutenzione, quindi gira una volta sola (il gate di versione sopra).
  await migraIdempotenzaPerChiave(client);

  // v6: radice dei thread in email_inbox per raggruppare le risposte in coda.
  try {
    await backfillThreadInbox(client);
  } catch (err) {
    console.error("Backfill thread email_inbox non applicato:", err);
  }

  // Solo se tutte le migrazioni sono andate a termine si registra la versione:
  // in caso di errore il prossimo avvio le ritenta.
  try {
    await client.execute({
      sql: `INSERT INTO impostazioni (chiave, valore, data_aggiornamento)
            VALUES ('schema_version', :v, :ts)
            ON CONFLICT (chiave) DO UPDATE SET valore = :v, data_aggiornamento = :ts`,
      args: [String(SCHEMA_VERSION), new Date().toISOString()],
    });
  } catch (err) {
    console.error("Versione schema non registrata:", err);
  }
}

// Incrementare quando si aggiunge una migrazione dati da eseguire una volta.
// v2: i ticket arrivati dal centralino/agent MCP hanno i recapiti dentro il
// testo libero del contatto (email e telefono non avevano colonna scritta):
// si riestrae tutto.
// v3: colonne strutturate (operatore_id, cliente_id, date ISO), storico stati,
// registro attivita', chiavi API, contatore ticket. Backfill per nome esatto.
// v4: default modello agenti DeepSeek; i vecchi gpt-4o-mini vengono migrati.
// v5: multi-tenant per credenziale. Backfill di tickets.created_by_key_id e
//     riformattazione delle chiavi di idempotenza a "<chiave_api_id>:<key>".
// v6: thread_root_id su email_inbox per raggruppare le risposte in coda.
const SCHEMA_VERSION = 6;

// Calcola thread_root_id per tutte le email gia' presenti. Gira una volta per
// database; per le righe nuove lo scrive direttamente il webhook.
async function backfillThreadInbox(client: Client): Promise<void> {
  const { rows } = await client.execute(
    `SELECT message_id, in_reply_to, riferimenti, data_creazione, thread_root_id
     FROM email_inbox`
  );
  const righe = rows.map((r) => ({
    message_id: String(r.message_id ?? ""),
    in_reply_to: r.in_reply_to != null ? String(r.in_reply_to) : null,
    riferimenti: r.riferimenti != null ? String(r.riferimenti) : null,
    data_creazione: r.data_creazione != null ? String(r.data_creazione) : null,
    thread_root_id: r.thread_root_id != null ? String(r.thread_root_id) : null,
  })).filter((r) => r.message_id);
  if (righe.length === 0) return;

  // Si ricalcolano tutte le radici (non solo quelle nulle) per assorbire
  // eventuali gruppi creati prima della colonna.
  const senzaRadice = righe.map((r) => ({ ...r, thread_root_id: null }));
  const radici = calcolaRadiciThread(senzaRadice);
  const updates = righe
    .map((r) => ({
      sql: `UPDATE email_inbox SET thread_root_id = ? WHERE message_id = ?`,
      args: [radici.get(r.message_id) ?? r.message_id, r.message_id],
    }))
    .filter((_, i) => {
      const r = righe[i];
      const nuova = radici.get(r.message_id) ?? r.message_id;
      return r.thread_root_id !== nuova;
    });

  for (let i = 0; i < updates.length; i += 200) {
    await client.batch(updates.slice(i, i + 200), "write");
  }
  console.log(`[db] Backfill v6: ${updates.length} thread aggiornati su ${righe.length} email.`);
}

// Chiavi di idempotenza scritte prima della v5: "<key>" senza prefisso di
// chiave. Sono tutte attribuibili al bot unico che ha prodotto la risposta,
// quindi si riformattano alla sola chiave attiva. Con zero o più chiavi non si
// indovina: quelle righe scadono naturalmente e non vengono riscoperte.
// Gira UNA volta (in initSchema, dopo aver registrato la versione).
async function migraIdempotenzaPerChiave(client: Client): Promise<void> {
  try {
    const { rows } = await client.execute("SELECT id FROM chiavi_api WHERE attiva = 1");
    if (rows.length !== 1) return;
    const chiaveApiId = String(rows[0].id);
    // La chiave composta contiene ":": se ne manca una, la riga è del vecchio
    // formato. `instr(chiave, ':') = 0` individua solo quelle.
    await client.execute({
      sql: `UPDATE chiavi_idempotenza
            SET chiave = @prefisso || chiave
            WHERE instr(chiave, ':') = 0`,
      args: [`${chiaveApiId}:`],
    });
  } catch {
    /* Tabella/chiavi non presenti: niente da migrare */
  }
}

// Accetta i formati che convivono nella tabella: ISO e "dd/mm/yyyy, hh:mm"
// (quello scritto da tickets.now()). Restituisce ISO UTC, oppure null se non
// riconosce la data: meglio una colonna vuota che una data inventata.
function dataOraIso(valore: unknown): string | null {
  if (typeof valore !== "string") return null;
  const ms = dataOraMs(valore);
  return ms === null ? null : new Date(ms).toISOString();
}

async function backfillStrutturato(client: Client): Promise<void> {
  const [ticketRes, operatoriRes, clientiRes] = await client.batch(
    [
      {
        sql: `SELECT id, operatore, cliente, data_creazione, data_aggiornamento,
                     data_chiusura, data_inizio_lavoro
              FROM tickets
              WHERE operatore_id IS NULL OR cliente_id IS NULL OR creato_il IS NULL`,
        args: [],
      },
      { sql: "SELECT id, nome FROM operatori", args: [] },
      { sql: "SELECT id, ragione_sociale FROM clienti", args: [] },
    ],
    "read"
  );

  const perNomeOperatore = new Map<string, string>();
  for (const r of operatoriRes.rows) {
    if (typeof r.nome === "string" && typeof r.id === "string") {
      perNomeOperatore.set(r.nome, r.id);
    }
  }
  const perNomeCliente = new Map<string, string>();
  for (const r of clientiRes.rows) {
    if (typeof r.ragione_sociale === "string" && typeof r.id === "string") {
      perNomeCliente.set(r.ragione_sociale, r.id);
    }
  }

  let senzaOperatore = 0;
  let senzaCliente = 0;
  let dateNonRiconosciute = 0;
  const statements: BatchStatement[] = [];

  for (const t of ticketRes.rows) {
    const id = String(t.id);
    const operatoreId =
      typeof t.operatore === "string" ? (perNomeOperatore.get(t.operatore) ?? null) : null;
    const clienteId =
      typeof t.cliente === "string" ? (perNomeCliente.get(t.cliente) ?? null) : null;

    if (t.operatore && !operatoreId) senzaOperatore += 1;
    if (t.cliente && !clienteId) senzaCliente += 1;

    const creato = dataOraIso(t.data_creazione);
    const aggiornato = dataOraIso(t.data_aggiornamento);
    const chiuso = dataOraIso(t.data_chiusura);
    const preso = dataOraIso(t.data_inizio_lavoro);
    if (!creato) dateNonRiconosciute += 1;

    statements.push({
      sql: `UPDATE tickets
            SET operatore_id = COALESCE(operatore_id, @operatore_id),
                cliente_id = COALESCE(cliente_id, @cliente_id),
                creato_il = COALESCE(creato_il, @creato_il),
                aggiornato_il = COALESCE(aggiornato_il, @aggiornato_il),
                chiuso_il = COALESCE(chiuso_il, @chiuso_il),
                preso_in_carico_il = COALESCE(preso_in_carico_il, @preso_in_carico_il)
            WHERE id = @id`,
      params: {
        id,
        operatore_id: operatoreId,
        cliente_id: clienteId,
        creato_il: creato,
        aggiornato_il: aggiornato,
        chiuso_il: chiuso,
        preso_in_carico_il: preso,
      },
    });
  }

  if (statements.length > 0) {
    // A blocchi: un batch unico con migliaia di statement puo' superare i
    // limiti della richiesta HTTP verso Turso.
    for (let i = 0; i < statements.length; i += 200) {
      await client.batch(statements.slice(i, i + 200), "write");
    }
  }

  console.log(
    `[db] Backfill v3: ${ticketRes.rows.length} ticket esaminati, ` +
      `${senzaOperatore} senza operatore abbinato, ` +
      `${senzaCliente} senza cliente abbinato, ` +
      `${dateNonRiconosciute} con data non riconosciuta.`
  );
}

async function leggiVersioneSchema(client: Client): Promise<number> {
  try {
    const { rows } = await client.execute(
      "SELECT valore FROM impostazioni WHERE chiave = 'schema_version'"
    );
    const n = Number(rows[0]?.valore ?? 0);
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

// Adapter asincrono che replica l'interfaccia di better-sqlite3
// (db.prepare(...).get/all/run) usando il client @libsql/client.
// Le query SQL restano in dialetto SQLite; i parametri nominativi
// "@nome" vengono convertiti in ":nome" (sintassi libSQL).
type ParamValue = string | number | boolean | null;
type Params = InArgs | ParamValue;

type Row = Record<string, unknown>;

function toRow(r: unknown): Row {
  return r as Row;
}

// Contatore diagnostico, spento salvo DB_TRACE=1. Serve a CONTARE le richieste
// vere verso Turso per schermata: con un DB remoto "piu' veloce" senza numeri e'
// un'opinione. Fuori dalla traccia il costo e' un `if` su una costante.
const TRACE = process.env.DB_TRACE === "1";
const contatori = { richieste: 0, msTotale: 0 };

async function tracciata<T>(etichetta: string, sql: string, fn: () => Promise<T>): Promise<T> {
  if (!TRACE) return fn();
  const t0 = performance.now();
  try {
    return await fn();
  } finally {
    const ms = performance.now() - t0;
    contatori.richieste += 1;
    contatori.msTotale += ms;
    console.log(`[db] ${ms.toFixed(0)}ms ${etichetta} ${sql.replace(/\s+/g, " ").slice(0, 90)}`);
  }
}

// Snapshot dei contatori, azzerandoli: si chiama a inizio e fine schermata.
export function dbStats(): { richieste: number; msTotale: number } {
  const snapshot = { ...contatori };
  contatori.richieste = 0;
  contatori.msTotale = 0;
  return snapshot;
}

// better-sqlite3 accetta anche uno scalare come binding posizionale
// (es. db.prepare("... WHERE id = ?").get(id)); qui lo normalizziamo.
function normalizeArgs(params?: Params): InArgs | undefined {
  if (params === undefined) return undefined;
  if (Array.isArray(params) || (params !== null && typeof params === "object")) {
    return params;
  }
  return [params];
}

function prepare(sql: string) {
  const sqlFixed = sql.replace(/@([A-Za-z0-9_]+)/g, ":$1");
  return {
    async get(params?: Params): Promise<Row | undefined> {
      await ensureSchema();
      const result = await tracciata("get", sqlFixed, () =>
        getClient().execute({ sql: sqlFixed, args: normalizeArgs(params) })
      );
      const row = result.rows[0];
      return row ? toRow(row) : undefined;
    },
    async all(params?: Params): Promise<Row[]> {
      await ensureSchema();
      const result = await tracciata("all", sqlFixed, () =>
        getClient().execute({ sql: sqlFixed, args: normalizeArgs(params) })
      );
      return result.rows.map(toRow);
    },
    async run(params?: Params): Promise<{ changes: number }> {
      await ensureSchema();
      const result = await tracciata("run", sqlFixed, () =>
        getClient().execute({ sql: sqlFixed, args: normalizeArgs(params) })
      );
      return { changes: result.rowsAffected };
    },
  };
}

export interface BatchStatement {
  sql: string;
  params?: Record<string, ParamValue> | ParamValue[];
}

export const db = {
  prepare,
  // Piu' statement in UNA richiesta al server (e in transazione, se Turso la
  // supporta). Evita di sommare un round-trip per riga.
  async batch(statements: BatchStatement[]): Promise<{ changes: number }[]> {
    if (statements.length === 0) return [];
    await ensureSchema();
    const risultati = await tracciata("batch", `${statements.length} statement`, () =>
      getClient().batch(
        statements.map((s) => ({
          sql: s.sql.replace(/@([A-Za-z0-9_]+)/g, ":$1"),
          args: normalizeArgs(s.params),
        })),
        "write"
      )
    );
    return risultati.map((r) => ({ changes: r.rowsAffected }));
  },

  // N SELECT indipendenti in UNA richiesta HTTP.
  //
  // Perche' esiste: il database e' remoto, quindi ogni `execute()` e' una
  // richiesta di rete e la latenza si paga per richiesta, non per riga.
  // `Promise.all` mette due query in parallelo ma emette DUE richieste; questo
  // ne emette UNA. Lato server le SELECT vengono eseguite in sequenza, cioe'
  // si sommano i microsecondi dell'SQL invece dei millisecondi del viaggio.
  //
  // Uso: solo per letture indipendenti. Una lista che dipende dal risultato
  // della prima query non entra in un batch (non c'e' il risultato).
  async batchRead(statements: BatchStatement[]): Promise<Row[][]> {
    if (statements.length === 0) return [];
    await ensureSchema();
    const risultati = await tracciata("batchRead", `${statements.length} select`, () =>
      getClient().batch(
        statements.map((s) => ({
          sql: s.sql.replace(/@([A-Za-z0-9_]+)/g, ":$1"),
          args: normalizeArgs(s.params),
        })),
        "read"
      )
    );
    return risultati.map((r) => r.rows.map(toRow));
  },

  async exec(sql: string): Promise<void> {
    await ensureSchema();
    await tracciata("exec", sql, () => getClient().execute(sql));
  },
  async ping(): Promise<void> {
    await ensureSchema();
  },
};
