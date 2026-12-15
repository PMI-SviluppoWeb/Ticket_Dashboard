import "server-only";
import { unlink } from "fs/promises";
import { join } from "path";
import { db } from "./db";
import type { AllegatoGenerico, EntitaAllegato } from "./types";

const UPLOADS_DIR = join(process.cwd(), "uploads");

export interface AllegatoFileRecord extends AllegatoGenerico {
  ticket_id: string | null;
  nome_file: string;
}

interface RigaAllegatoFile {
  id: string;
  entita_tipo: EntitaAllegato;
  entita_id: string;
  ticket_id: string | null;
  nome_file: string;
  nome_originale: string;
  dimensione: number;
  tipo_mime: string;
  data_creazione: string;
}

function aRecord(r: RigaAllegatoFile): AllegatoFileRecord {
  return {
    id: String(r.id),
    entita_tipo: r.entita_tipo,
    entita_id: String(r.entita_id ?? ""),
    ticket_id: r.ticket_id ?? null,
    nome_file: String(r.nome_file),
    nome_originale: String(r.nome_originale),
    dimensione: Number(r.dimensione),
    tipo_mime: String(r.tipo_mime),
    data_creazione: String(r.data_creazione),
  };
}

export async function listaAllegatiFile(
  entitaTipo: EntitaAllegato,
  entitaId: string
): Promise<AllegatoGenerico[]> {
  const rows = (await db
    .prepare(
      `SELECT id, entita_tipo, entita_id, ticket_id, nome_file, nome_originale,
              dimensione, tipo_mime, data_creazione
       FROM allegati_file
       WHERE entita_tipo = ? AND entita_id = ?
       ORDER BY data_creazione ASC, rowid ASC`
    )
    .all([entitaTipo, entitaId])) as unknown as RigaAllegatoFile[];
  return rows.map((r) => {
    const { nome_file: _nomeFile, ticket_id: _ticketId, ...pubblico } = aRecord(r);
    return pubblico;
  });
}

export async function getAllegatoFile(id: string): Promise<AllegatoFileRecord | null> {
  const row = (await db
    .prepare(`SELECT * FROM allegati_file WHERE id = ?`)
    .get(id)) as unknown as RigaAllegatoFile | undefined;
  return row ? aRecord(row) : null;
}

export async function creaAllegatoFile(data: {
  entitaTipo: EntitaAllegato;
  entitaId: string;
  ticketId?: string | null;
  nomeFile: string;
  nomeOriginale: string;
  dimensione: number;
  tipoMime: string;
}): Promise<AllegatoFileRecord> {
  const id = crypto.randomUUID();
  const ts = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO allegati_file
         (id, entita_tipo, entita_id, ticket_id, nome_file, nome_originale,
          dimensione, tipo_mime, data_creazione)
       VALUES (@id, @entitaTipo, @entitaId, @ticketId, @nomeFile, @nomeOriginale,
               @dimensione, @tipoMime, @dataCreazione)`
    )
    .run({
      id,
      entitaTipo: data.entitaTipo,
      entitaId: data.entitaId,
      ticketId: data.ticketId ?? null,
      nomeFile: data.nomeFile,
      nomeOriginale: data.nomeOriginale,
      dimensione: data.dimensione,
      tipoMime: data.tipoMime,
      dataCreazione: ts,
    });
  return {
    id,
    entita_tipo: data.entitaTipo,
    entita_id: data.entitaId,
    ticket_id: data.ticketId ?? null,
    nome_file: data.nomeFile,
    nome_originale: data.nomeOriginale,
    dimensione: data.dimensione,
    tipo_mime: data.tipoMime,
    data_creazione: ts,
  };
}

// Recupera gli allegati ancora in bozza (non collegati a un'entita'). Il
// chiamante confronta il numero di righe con gli id richiesti: un id mancante
// o gia' usato rende la richiesta non valida.
export async function prendiAllegatiTemporanei(
  ids: string[]
): Promise<AllegatoFileRecord[]> {
  const unici = Array.from(new Set(ids.filter((id) => typeof id === "string" && id)));
  if (unici.length === 0) return [];
  const segnaposto = unici.map(() => "?").join(", ");
  const rows = (await db
    .prepare(
      `SELECT * FROM allegati_file
       WHERE entita_tipo = 'temporaneo' AND id IN (${segnaposto})`
    )
    .all(unici)) as unknown as RigaAllegatoFile[];
  return rows.map(aRecord);
}

export async function collegaAllegatiTemporanei(
  ids: string[],
  entitaTipo: "messaggio" | "email",
  entitaId: string,
  ticketId?: string | null
): Promise<void> {
  const unici = Array.from(new Set(ids.filter((id) => typeof id === "string" && id)));
  if (unici.length === 0) return;
  await db.batch(
    unici.map((id) => ({
      sql: `UPDATE allegati_file
            SET entita_tipo = @entitaTipo, entita_id = @entitaId,
                ticket_id = COALESCE(@ticketId, ticket_id)
            WHERE id = @id AND entita_tipo = 'temporaneo'`,
      params: { entitaTipo, entitaId, ticketId: ticketId ?? null, id },
    }))
  );
}

export async function eliminaAllegatoFile(id: string): Promise<AllegatoFileRecord | null> {
  const row = await getAllegatoFile(id);
  if (!row) return null;
  await db.prepare(`DELETE FROM allegati_file WHERE id = @id`).run({ id });
  try {
    await unlink(join(UPLOADS_DIR, row.nome_file));
  } catch {
    /* file gia' assente */
  }
  return row;
}

// Allegati delle note interne: stesso formato AllegatoEmail per riusare la
// timeline del ticket e la route di download.
export async function allegatiMessaggiGenerici(
  ticketId: string
): Promise<Array<{
  id: string;
  messaggio_id: string;
  nome_originale: string;
  dimensione: number;
  tipo_mime: string;
}>> {
  const rows = (await db
    .prepare(
      `SELECT id, entita_id AS messaggio_id, nome_originale, dimensione, tipo_mime
       FROM allegati_file
       WHERE entita_tipo = 'messaggio'
         AND entita_id IN (SELECT id FROM messages WHERE ticket_id = ?)
       ORDER BY data_creazione ASC`
    )
    .all(ticketId)) as unknown as Array<{
    id: string;
    messaggio_id: string;
    nome_originale: string;
    dimensione: number;
    tipo_mime: string;
  }>;
  return rows.map((r) => ({ ...r, dimensione: Number(r.dimensione) }));
}

export async function nomiFileAllegatiTicket(ticketId: string): Promise<string[]> {
  const rows = (await db
    .prepare(`SELECT nome_file FROM allegati_file WHERE ticket_id = ?`)
    .all(ticketId)) as unknown as Array<{ nome_file: string }>;
  return rows.map((r) => String(r.nome_file)).filter(Boolean);
}
