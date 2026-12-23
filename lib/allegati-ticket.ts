import "server-only";
import { unlink } from "fs/promises";
import { join } from "path";
import { db } from "./db";
import { dataOraMs } from "./tempo";
import type { AllegatoTicket, OrigineAllegatoTicket } from "./types";

const UPLOADS_DIR = join(process.cwd(), "uploads");

export interface AllegatoTicketRecord {
  id: string;
  ticket_id: string;
  nome_file: string;
  nome_originale: string;
  dimensione: number;
  tipo_mime: string;
  caricato_da: string | null;
  data_creazione: string;
}

interface RigaAllegatoTicket {
  id: string;
  ticket_id?: string;
  nome_file: string;
  nome_originale: string;
  dimensione: number;
  tipo_mime: string;
  caricato_da?: string | null;
  data_creazione: string;
}

interface RigaAggregata {
  id: string;
  nome_originale: string;
  dimensione: number;
  tipo_mime: string;
  data_creazione: string;
  contesto: string | null;
}

function aRecord(r: RigaAllegatoTicket): AllegatoTicketRecord {
  return {
    id: String(r.id),
    ticket_id: String(r.ticket_id ?? ""),
    nome_file: String(r.nome_file),
    nome_originale: String(r.nome_originale),
    dimensione: Number(r.dimensione),
    tipo_mime: String(r.tipo_mime),
    caricato_da: r.caricato_da ?? null,
    data_creazione: String(r.data_creazione),
  };
}

export async function creaAllegatoTicket(data: {
  ticketId: string;
  nomeFile: string;
  nomeOriginale: string;
  dimensione: number;
  tipoMime: string;
  caricatoDa?: string | null;
}): Promise<AllegatoTicketRecord> {
  const id = crypto.randomUUID();
  const ts = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO allegati_ticket
         (id, ticket_id, nome_file, nome_originale, dimensione, tipo_mime, caricato_da, data_creazione)
       VALUES (@id, @ticketId, @nomeFile, @nomeOriginale, @dimensione, @tipoMime, @caricatoDa, @dataCreazione)`
    )
    .run({
      id,
      ticketId: data.ticketId,
      nomeFile: data.nomeFile,
      nomeOriginale: data.nomeOriginale,
      dimensione: data.dimensione,
      tipoMime: data.tipoMime,
      caricatoDa: data.caricatoDa ?? null,
      dataCreazione: ts,
    });
  return {
    id,
    ticket_id: data.ticketId,
    nome_file: data.nomeFile,
    nome_originale: data.nomeOriginale,
    dimensione: data.dimensione,
    tipo_mime: data.tipoMime,
    caricato_da: data.caricatoDa ?? null,
    data_creazione: ts,
  };
}

export async function getAllegatoTicketRecord(
  ticketId: string,
  id: string
): Promise<AllegatoTicketRecord | null> {
  const row = (await db
    .prepare(`SELECT * FROM allegati_ticket WHERE id = ? AND ticket_id = ?`)
    .get([id, ticketId])) as unknown as RigaAllegatoTicket | undefined;
  return row ? aRecord(row) : null;
}

export async function eliminaAllegatoTicket(
  ticketId: string,
  id: string
): Promise<AllegatoTicketRecord | null> {
  const row = await getAllegatoTicketRecord(ticketId, id);
  if (!row) return null;
  await db
    .prepare(`DELETE FROM allegati_ticket WHERE id = @id AND ticket_id = @ticketId`)
    .run({ id, ticketId });
  try {
    await unlink(join(UPLOADS_DIR, row.nome_file));
  } catch {
    /* file gia' assente */
  }
  return row;
}

export async function nomiFileAllegatiTicketDiretti(ticketId: string): Promise<string[]> {
  const rows = (await db
    .prepare(`SELECT nome_file FROM allegati_ticket WHERE ticket_id = ?`)
    .all(ticketId)) as unknown as Array<{ nome_file: string }>;
  return rows.map((r) => String(r.nome_file)).filter(Boolean);
}

function urlDownload(ticketId: string, id: string): string {
  return `/api/tickets/${encodeURIComponent(ticketId)}/allegati/${encodeURIComponent(id)}`;
}

export async function listAllegatiTicket(ticketId: string): Promise<AllegatoTicket[]> {
  const [
    caricati,
    emailRicevute,
    noteInterne,
    emailInviate,
    noteTecniche,
  ] = await db.batchRead([
    {
      sql: `SELECT id, nome_originale, dimensione, tipo_mime, data_creazione, NULL AS contesto
            FROM allegati_ticket WHERE ticket_id = ?`,
      params: [ticketId],
    },
    {
      sql: `SELECT am.id, am.nome_originale, am.dimensione, am.tipo_mime, am.data_creazione,
                   CASE
                     WHEN i.subject IS NOT NULL AND i.from_email IS NOT NULL
                       THEN i.subject || ' — ' || i.from_email
                     WHEN i.subject IS NOT NULL THEN i.subject
                     WHEN i.from_email IS NOT NULL THEN i.from_email
                     ELSE 'Email in ingresso'
                   END AS contesto
            FROM allegati_messaggi am
            LEFT JOIN messages m ON m.id = am.messaggio_id
            LEFT JOIN email_inbox i ON i.message_id = m.email_message_id
            WHERE am.ticket_id = ?`,
      params: [ticketId],
    },
    {
      sql: `SELECT a.id, a.nome_originale, a.dimensione, a.tipo_mime, a.data_creazione,
                   'Nota interna' AS contesto
            FROM allegati_file a
            JOIN messages m ON m.id = a.entita_id
            WHERE a.entita_tipo = 'messaggio' AND m.ticket_id = ?`,
      params: [ticketId],
    },
    {
      sql: `SELECT a.id, a.nome_originale, a.dimensione, a.tipo_mime, a.data_creazione,
                   COALESCE(el.oggetto, 'Email inviata') AS contesto
            FROM allegati_file a
            LEFT JOIN email_log el ON el.id = a.entita_id
            WHERE a.entita_tipo = 'email'
              AND (a.ticket_id = ? OR el.ticket_id = ?)`,
      params: [ticketId, ticketId],
    },
    {
      sql: `SELECT a.id, a.nome_originale, a.dimensione, a.tipo_mime, a.data_creazione,
                   COALESCE(n.titolo, 'Nota tecnica') AS contesto
            FROM allegati a
            LEFT JOIN technical_notes n ON n.id = a.note_tecnica_id
            WHERE a.ticket_id = ?`,
      params: [ticketId],
    },
  ]);

  const gruppi: Array<{
    origine: OrigineAllegatoTicket;
    rows: RigaAggregata[];
  }> = [
    { origine: "caricato", rows: caricati as unknown as RigaAggregata[] },
    { origine: "email_ricevuta", rows: emailRicevute as unknown as RigaAggregata[] },
    { origine: "nota_interna", rows: noteInterne as unknown as RigaAggregata[] },
    { origine: "email_inviata", rows: emailInviate as unknown as RigaAggregata[] },
    { origine: "nota_tecnica", rows: noteTecniche as unknown as RigaAggregata[] },
  ];

  const out: AllegatoTicket[] = [];
  for (const gruppo of gruppi) {
    for (const r of gruppo.rows) {
      out.push({
        id: String(r.id),
        origine: gruppo.origine,
        nome_originale: String(r.nome_originale ?? ""),
        dimensione: Number(r.dimensione ?? 0),
        tipo_mime: String(r.tipo_mime ?? "application/octet-stream"),
        data_creazione: String(r.data_creazione ?? ""),
        contesto: r.contesto ? String(r.contesto) : null,
        download_url: urlDownload(ticketId, String(r.id)),
        eliminabile: gruppo.origine === "caricato",
      });
    }
  }
  out.sort((a, b) => {
    const msA = dataOraMs(a.data_creazione) ?? 0;
    const msB = dataOraMs(b.data_creazione) ?? 0;
    if (msA !== msB) return msB - msA;
    return String(b.data_creazione).localeCompare(String(a.data_creazione));
  });
  return out;
}

// Risolve un allegato del ticket tra tutte le origini, restituendo il nome
// fisico su disco. Usato dal download unificato della tab Allegati.
export async function risolviFileAllegatoTicket(
  ticketId: string,
  allegatoId: string
): Promise<{
  nome_file: string;
  nome_originale: string;
  origine: OrigineAllegatoTicket;
} | null> {
  const [ticketRows, righe] = await db.batchRead([
    {
      sql: `SELECT id FROM tickets WHERE id = ? AND eliminato_il IS NULL`,
      params: [ticketId],
    },
    {
      sql: `SELECT 'caricato' AS origine, nome_file, nome_originale
            FROM allegati_ticket WHERE id = ? AND ticket_id = ?
            UNION ALL
            SELECT 'email_ricevuta' AS origine, nome_file, nome_originale
            FROM allegati_messaggi WHERE id = ? AND ticket_id = ?
            UNION ALL
            SELECT
              CASE WHEN a.entita_tipo = 'email' THEN 'email_inviata' ELSE 'nota_interna' END AS origine,
              a.nome_file, a.nome_originale
            FROM allegati_file a
            WHERE a.id = ?
              AND (
                a.ticket_id = ?
                OR (a.entita_tipo = 'messaggio' AND EXISTS (
                  SELECT 1 FROM messages m WHERE m.id = a.entita_id AND m.ticket_id = ?
                ))
                OR (a.entita_tipo = 'email' AND EXISTS (
                  SELECT 1 FROM email_log e WHERE e.id = a.entita_id AND e.ticket_id = ?
                ))
              )
            UNION ALL
            SELECT 'nota_tecnica' AS origine, nome_file, nome_originale
            FROM allegati WHERE id = ? AND ticket_id = ?
            LIMIT 1`,
      params: [
        allegatoId,
        ticketId,
        allegatoId,
        ticketId,
        allegatoId,
        ticketId,
        ticketId,
        ticketId,
        allegatoId,
        ticketId,
      ],
    },
  ]);
  if (!ticketRows[0]) return null;
  const r = (righe as unknown as Array<{
    origine: OrigineAllegatoTicket;
    nome_file: string;
    nome_originale: string;
  }>)[0];
  if (!r) return null;
  return {
    nome_file: String(r.nome_file),
    nome_originale: String(r.nome_originale),
    origine: r.origine,
  };
}
