import "server-only";
import { db } from "./db";
import { htmlToPlainText } from "./email-body";
import { allegatiInboxPerMessaggi, type AllegatoInbox } from "./allegati-inbox";
import { suggerisciTicketPerInbox, type TicketSuggeritoInbox } from "./threading";

export interface RigaThreadInbox {
  id: string;
  message_id: string;
  from_email: string;
  from_nome: string | null;
  subject: string;
  body_preview: string | null;
  body_text: string | null;
  body_html: string | null;
  ticket_id: string | null;
  ticket_suggerito_id: string | null;
  thread_root_id: string | null;
  casella_id: string | null;
  stato: string;
  stato_triage: string | null;
  esito_ai: string | null;
  confidenza: number | null;
  motivo: string | null;
  in_reply_to: string | null;
  riferimenti: string | null;
  correzione_umana: string | null;
  corretto_da: string | null;
  gestita_il?: string | null;
  gestito_da?: string | null;
  data_creazione: string;
}

const CAMPI_THREAD = `id, message_id, from_email, from_nome, subject, body_preview,
  body_text, body_html, ticket_id, ticket_suggerito_id, thread_root_id, casella_id,
  stato, stato_triage, esito_ai, confidenza, motivo, in_reply_to, riferimenti,
  correzione_umana, corretto_da, gestita_il, gestito_da, data_creazione`;

export async function leggiRigaInbox(id: string): Promise<RigaThreadInbox | null> {
  const row = await db
    .prepare(`SELECT ${CAMPI_THREAD} FROM email_inbox WHERE id = ?`)
    .get(id);
  return row ? (row as unknown as RigaThreadInbox) : null;
}

export async function leggiThreadInbox(riga: RigaThreadInbox): Promise<RigaThreadInbox[]> {
  const radice = riga.thread_root_id || riga.message_id;
  const rows = await db
    .prepare(
      `SELECT ${CAMPI_THREAD}
       FROM email_inbox
       WHERE COALESCE(thread_root_id, message_id) = ?
       ORDER BY data_creazione ASC, rowid ASC`
    )
    .all(radice);
  const lista = rows as unknown as RigaThreadInbox[];
  if (lista.length === 0) return [riga];
  // Se per qualche motivo la riga non e' nel gruppo (es. storico), non
  // perderla: la si aggiunge in coda.
  if (!lista.some((r) => r.id === riga.id)) lista.push(riga);
  return lista;
}

export interface DettaglioThreadMessaggio {
  id: string;
  message_id: string;
  from_email: string;
  from_nome: string | null;
  subject: string;
  body_text: string;
  body_preview: string | null;
  data_creazione: string;
  allegati: AllegatoInbox[];
  e_risposta: boolean;
  inviata?: boolean;
}

export async function dettaglioThreadInbox(righe: RigaThreadInbox[]): Promise<{
  messaggi: DettaglioThreadMessaggio[];
  ticketSuggeriti: TicketSuggeritoInbox[];
}> {
  const allegati = await allegatiInboxPerMessaggi(righe.map((r) => r.message_id));
  const messaggi: DettaglioThreadMessaggio[] = righe.map((r) => {
    // Nel client Posta si mostra il corpo COMPLETO: nessun taglio delle
    // citazioni/inoltri (la pulizia resta solo per la creazione ticket).
    const raw = String(
      r.body_text ??
        (r.body_html ? htmlToPlainText(r.body_html) : r.body_preview ?? r.subject) ??
        "(nessun contenuto)"
    );
    return {
      id: r.id,
      message_id: r.message_id,
      from_email: r.from_email,
      from_nome: r.from_nome,
      subject: r.subject,
      body_text: raw,
      body_preview: r.body_preview,
      data_creazione: r.data_creazione,
      allegati: allegati.get(r.message_id) ?? [],
      e_risposta: Boolean(r.in_reply_to || r.riferimenti),
    };
  });
  const prima = righe[0];
  const ultima = righe[righe.length - 1];
  const ticketSuggeriti = await suggerisciTicketPerInbox(
    ultima?.from_email ?? prima?.from_email ?? ""
  );
  return { messaggi, ticketSuggeriti };
}

export function contenutoMessaggioInbox(r: RigaThreadInbox): string {
  const corpo = String(r.body_text ?? r.body_preview ?? "").trim() || "(nessun corpo testuale)";
  return `Email ricevuta da ${r.from_email}:\n\nOggetto: ${r.subject}\n\n${corpo}`;
}
