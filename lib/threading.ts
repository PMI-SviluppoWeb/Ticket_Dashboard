import { db } from "./db";
import {
  decidiCandidatoOggetto,
  estraiRiferimenti,
  normalizzaMessageId,
  normalizzaOggetto,
  oggettoConToken,
  sembraRisposta,
} from "./email-headers";

export {
  decidiCandidatoOggetto,
  estraiRiferimenti,
  normalizzaMessageId,
  normalizzaOggetto,
  oggettoConToken,
  sembraRisposta,
};

// Threading delle email: agganciare una risposta al ticket giusto.
//
// Ordine di fiducia:
//   1. header In-Reply-To / References -> un Message-ID che abbiamo inviato
//      (email_log) o ricevuto (email_inbox). Se l'id diretto non ha un ticket,
//      si risale la catena del thread finche' non se ne trova uno;
//   2. token [TICK-xxxx] nell'oggetto, ma solo se il mittente e' "del ticket":
//      email del ticket, un partecipante del thread o un destinatario di una
//      nostra email sullo stesso ticket;
//   3. fallback deterministico per oggetto normalizzato + stesso mittente,
//      SOLO per email che sembrano risposte e SOLO se il ticket candidato e'
//      unico. Se i candidati sono piu' di uno si suggerisce il piu' recente e
//      la mail resta in coda "Da verificare": niente agganci a caso.
//
// Il threadId di Gmail non e' persistito qui: gli header sono piu' portabili
// e funzionano anche con IMAP.

const MAX_LIVELLI_THREAD = 6;
// Oltre questa finestra un oggetto identico e' troppo vecchio per essere la
// stessa conversazione senza header: meglio chiedere all'umano.
const FINESTRA_OGGETTO_MS = 180 * 24 * 60 * 60 * 1000;

export interface EsitoThreading {
  // Ticket a cui agganciare la mail, se riconosciuto con certezza.
  ticketId: string | null;
  // Come e' stato riconosciuto (header-log, header-inbox, header-catena,
  // token, oggetto). Utile nel registro e nei test.
  motivo: string | null;
  // Candidato unico ma ambiguo: da mostrare in coda come "ticket suggerito".
  suggeritoTicketId: string | null;
}

// Toglie prefissi di risposta/inoltro e i tag tra parentesi quadre (compreso
// [TICK-xxxx]) per confrontare oggetti diversi solo per "Re:"/"Fwd:".
// Le funzioni pure vivono in email-headers.ts (testabili senza DB).

function segnaposto(n: number): string {
  return Array.from({ length: n }, (_, i) => `@id${i}`).join(", ");
}

// Cerca un ticket tra gli ID passati. email_log prima: sono i messaggi che
// abbiamo inviato noi, la sorgente piu' affidabile per una risposta.
async function ticketDaIds(
  ids: string[]
): Promise<{ ticketId: string; origine: "log" | "inbox" } | null> {
  if (ids.length === 0) return null;
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]));
  const inClause = segnaposto(ids.length);

  const daLog = await db
    .prepare(
      `SELECT ticket_id FROM email_log
       WHERE message_id IN (${inClause}) AND ticket_id IS NOT NULL
       ORDER BY data_creazione DESC LIMIT 1`
    )
    .get(params);
  if (daLog?.ticket_id) {
    return { ticketId: String(daLog.ticket_id), origine: "log" };
  }

  const daInbox = await db
    .prepare(
      `SELECT ticket_id FROM email_inbox
       WHERE message_id IN (${inClause}) AND ticket_id IS NOT NULL
       ORDER BY data_creazione DESC LIMIT 1`
    )
    .get(params);
  if (daInbox?.ticket_id) {
    return { ticketId: String(daInbox.ticket_id), origine: "inbox" };
  }

  return null;
}

// Dato un insieme di Message-ID, recupera gli header delle righe di posta in
// arrivo che li citano e restituisce i riferimenti ancora non visitati. Serve
// quando la risposta punta a una email che a sua volta non era ancora stata
// agganciata: si risale la catena fino a trovare un messaggio con ticket.
async function espandiRiferimenti(ids: string[], visti: Set<string>): Promise<string[]> {
  if (ids.length === 0) return [];
  const params = Object.fromEntries(ids.map((id, i) => [`id${i}`, id]));
  const rows = await db
    .prepare(
      `SELECT in_reply_to, riferimenti FROM email_inbox
       WHERE message_id IN (${segnaposto(ids.length)})`
    )
    .all(params);
  const nuovi: string[] = [];
  for (const r of rows) {
    const catena = estraiRiferimenti(
      r.in_reply_to ? String(r.in_reply_to) : null,
      r.riferimenti ? String(r.riferimenti) : null
    );
    for (const id of catena) {
      if (visti.has(id)) continue;
      visti.add(id);
      nuovi.push(id);
    }
  }
  return nuovi;
}

// Un mittente e' "del ticket" se ha gia' scritto o ricevuto email su quel
// ticket: evita di agganciare il token a chiunque lo legga nell'oggetto.
async function mittenteDelThread(ticketId: string, fromEmail: string): Promise<boolean> {
  const email = fromEmail.trim().toLowerCase();
  if (!email) return false;

  const daInbox = await db
    .prepare(
      `SELECT 1 AS uno FROM email_inbox
       WHERE ticket_id = ? AND lower(from_email) = ? LIMIT 1`
    )
    .get([ticketId, email]);
  if (daInbox) return true;

  const daLog = await db
    .prepare(
      `SELECT 1 AS uno FROM email_log
       WHERE ticket_id = ? AND lower(destinatario) = ? LIMIT 1`
    )
    .get([ticketId, email]);
  return Boolean(daLog);
}

// Ticket candidati per oggetto normalizzato + stesso mittente, dal piu'
// recente al piu' vecchio. La normalizzazione avviene in JS perche' gli
// oggetti storici non hanno una colonna normalizzata.
async function candidatiPerOggetto(subject: string, fromEmail: string): Promise<string[]> {
  const norma = normalizzaOggetto(subject);
  const email = fromEmail.trim().toLowerCase();
  if (!norma || !email) return [];

  const da = new Date(Date.now() - FINESTRA_OGGETTO_MS).toISOString();
  const rows = await db
    .prepare(
      `SELECT i.ticket_id, i.subject
       FROM email_inbox i
       JOIN tickets t ON t.id = i.ticket_id
       WHERE i.ticket_id IS NOT NULL
         AND t.eliminato_il IS NULL
         AND lower(i.from_email) = ?
         AND i.data_creazione >= ?
       ORDER BY i.data_creazione DESC
       LIMIT 200`
    )
    .all([email, da]);

  const visti = new Set<string>();
  const out: string[] = [];
  for (const r of rows) {
    if (normalizzaOggetto(String(r.subject ?? "")) !== norma) continue;
    const id = String(r.ticket_id);
    if (visti.has(id)) continue;
    visti.add(id);
    out.push(id);
  }
  return out;
}

// Resolver completo usato dal webhook. Se il DB e' in errore l'eccezione
// risale: il webhook risponde 500 e il worker ritenta l'UID al ciclo dopo,
// quindi la mail non viene persa.
export async function risolviThread(opts: {
  inReplyTo?: string | null;
  riferimenti?: string | null;
  subject: string;
  fromEmail: string;
  // Solo per mittenti interni (fidati): il token basta anche senza far parte
  // del thread.
  consentiTokenSenzaMittente?: boolean;
}): Promise<EsitoThreading> {
  const ids = estraiRiferimenti(opts.inReplyTo, opts.riferimenti);

  // 1. Header diretti.
  if (ids.length > 0) {
    const diretto = await ticketDaIds(ids);
    if (diretto) {
      return {
        ticketId: diretto.ticketId,
        motivo: `header-${diretto.origine}`,
        suggeritoTicketId: null,
      };
    }

    // 1b. Catena: la risposta cita un messaggio il cui thread ha gia' un
    // ticket (tipico delle conversazioni nate in "Da verificare").
    const visti = new Set(ids);
    let frontiera = ids;
    for (let livello = 0; livello < MAX_LIVELLI_THREAD; livello++) {
      const nuovi = await espandiRiferimenti(frontiera, visti);
      if (nuovi.length === 0) break;
      const trovato = await ticketDaIds(nuovi);
      if (trovato) {
        return { ticketId: trovato.ticketId, motivo: "header-catena", suggeritoTicketId: null };
      }
      frontiera = nuovi;
    }
  }

  // 2. Token nell'oggetto.
  const token = opts.subject.match(/\[(TICK-\d+)\]/i);
  if (token) {
    const numero = token[1].toUpperCase();
    const ticket = await db
      .prepare(`SELECT id, email FROM tickets WHERE numero = ? AND eliminato_il IS NULL`)
      .get(numero);
    if (ticket) {
      const id = String(ticket.id);
      const emailTicket = String(ticket.email ?? "").trim().toLowerCase();
      const from = opts.fromEmail.trim().toLowerCase();
      const autorizzato =
        Boolean(opts.consentiTokenSenzaMittente) ||
        (emailTicket !== "" && emailTicket === from) ||
        (await mittenteDelThread(id, from));
      if (autorizzato) {
        return { ticketId: id, motivo: "token", suggeritoTicketId: null };
      }
    }
  }

  // 3. Fallback per oggetto: solo per cio' che sembra una risposta (header
  // presenti o prefisso Re:/Fwd:). Un oggetto nuovo identico a uno vecchio non
  // deve agganciarsi da solo.
  if (ids.length > 0 || sembraRisposta(opts.subject)) {
    const candidati = await candidatiPerOggetto(opts.subject, opts.fromEmail);
    const scelta = decidiCandidatoOggetto(candidati);
    if (scelta.ticketId) {
      return { ticketId: scelta.ticketId, motivo: "oggetto", suggeritoTicketId: null };
    }
    if (scelta.suggeritoTicketId) {
      return {
        ticketId: null,
        motivo: "oggetto-ambiguo",
        suggeritoTicketId: scelta.suggeritoTicketId,
      };
    }
  }

  return {
    ticketId: null,
    motivo: ids.length > 0 ? "risposta-non-riconosciuta" : null,
    suggeritoTicketId: null,
  };
}

// Retrocompatibilita': i chiamanti che vogliono solo l'id continuano a usare
// questa, che ora delega al resolver completo.
export async function trovaTicketPerThread(opts: {
  inReplyTo?: string | null;
  riferimenti?: string | null;
  subject: string;
  fromEmail: string;
  consentiTokenSenzaMittente?: boolean;
}): Promise<string | null> {
  const esito = await risolviThread(opts);
  return esito.ticketId;
}

function msData(valore: unknown): number {
  const t = Date.parse(String(valore ?? ""));
  return Number.isFinite(t) ? t : 0;
}

// Messaggi del thread per il ticket, in ordine cronologico: include SIA le
// email ricevute SIA quelle inviate. Serve a impostare In-Reply-To/References
// sull'ultimo messaggio reale della conversazione (prima si guardava solo
// email_log, quindi una risposta a una mail in ingresso non citava quella).
export async function contestoThreading(ticketId: string): Promise<{
  numero: string | null;
  lastMessageId: string | null;
  references: string[];
}> {
  const [daLog, daInbox, ticket] = await Promise.all([
    db
      .prepare(
        `SELECT message_id, data_creazione FROM email_log
         WHERE ticket_id = ? AND message_id IS NOT NULL AND message_id <> ''`
      )
      .all(ticketId),
    db
      .prepare(
        `SELECT message_id, data_creazione FROM email_inbox
         WHERE ticket_id = ? AND message_id IS NOT NULL AND message_id <> ''`
      )
      .all(ticketId),
    db.prepare(`SELECT numero FROM tickets WHERE id = ?`).get(ticketId),
  ]);

  const voci = [
    ...daLog.map((r) => ({ id: String(r.message_id), ms: msData(r.data_creazione) })),
    ...daInbox.map((r) => ({ id: String(r.message_id), ms: msData(r.data_creazione) })),
  ].sort((a, b) => a.ms - b.ms);

  const ids: string[] = [];
  const visti = new Set<string>();
  for (const v of voci) {
    if (visti.has(v.id)) continue;
    visti.add(v.id);
    ids.push(v.id);
  }

  return {
    numero: ticket ? String(ticket.numero) : null,
    lastMessageId: ids.length > 0 ? ids[ids.length - 1] : null,
    references: ids,
  };
}

// Aggiunge [TICK-xxxx] all'oggetto se non c'e' gia'. Re-esportata da
// email-headers per comodita' dei chiamanti.
