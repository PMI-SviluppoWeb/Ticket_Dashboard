import { db } from "./db";
import { touchTicket } from "./tickets";
import type { EmailLog, EmailTipo } from "./types";

export async function logEmail(data: {
  ticket_id: string;
  tipo: EmailTipo;
  destinatario: string;
  oggetto: string;
  corpo: string;
  corpo_testo?: string | null;
  stato: "inviata" | "errore";
  errore?: string | null;
  message_id?: string | null;
  in_reply_to?: string | null;
  riferimenti?: string | null;
}): Promise<EmailLog> {
  const id = crypto.randomUUID();
  const ts = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO email_log (id, ticket_id, tipo, destinatario, oggetto, corpo, corpo_testo, stato, errore,
                              message_id, in_reply_to, riferimenti, data_creazione)
       VALUES (@id, @ticket_id, @tipo, @destinatario, @oggetto, @corpo, @corpo_testo, @stato, @errore,
               @message_id, @in_reply_to, @riferimenti, @data_creazione)`
    )
    .run({
      id,
      ticket_id: data.ticket_id,
      tipo: data.tipo,
      destinatario: data.destinatario,
      oggetto: data.oggetto,
      corpo: data.corpo,
      corpo_testo: data.corpo_testo ?? null,
      stato: data.stato,
      errore: data.errore ?? null,
      message_id: data.message_id ?? null,
      in_reply_to: data.in_reply_to ?? null,
      riferimenti: data.riferimenti ?? null,
      data_creazione: ts,
    });

  // Un'email inviata è attività del ticket: la fa risalire nella dashboard
  // ordinata per ultima attività. Non blocca il log se il touch fallisce.
  await touchTicket(data.ticket_id);

  return { id, ...data, corpo_testo: data.corpo_testo ?? null, errore: data.errore ?? null, data_creazione: ts };
}

export async function getEmailLog(ticketId: string): Promise<EmailLog[]> {
  const rows = await db
    .prepare(
      `SELECT id, ticket_id, tipo, destinatario, oggetto, corpo, corpo_testo, stato, errore,
              message_id, in_reply_to, riferimenti, data_creazione
       FROM email_log WHERE ticket_id = @ticket_id ORDER BY data_creazione DESC`
    )
    .all({ ticket_id: ticketId });
  return rows as unknown as EmailLog[];
}
