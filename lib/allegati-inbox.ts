import "server-only";
import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import { db } from "./db";
import { estensione, mimeDaNome, nomeOriginaleSicuro } from "./allegati";

const UPLOADS_DIR = join(process.cwd(), "uploads");
const MAX_ALLEGATO_BYTES = 10 * 1024 * 1024;

export interface AllegatoIngressoInbox {
  filename: string;
  contentBase64: string;
  contentType?: string;
}

function bufferDaBase64(contentBase64: string): Buffer | null {
  try {
    const buffer = Buffer.from(contentBase64, "base64");
    return buffer.length > 0 ? buffer : null;
  } catch {
    return null;
  }
}

// Salva gli allegati di un'email parcheggiata in coda (Da verificare /
// Ignorate): il file va in uploads/, i metadati in allegati_inbox. Verranno
// spostati in allegati_messaggi quando la conversazione diventa un ticket.
export async function salvaAllegatiInbox(
  allegati: AllegatoIngressoInbox[] | undefined | null,
  messageId: string
): Promise<number> {
  if (!allegati || allegati.length === 0) return 0;
  await mkdir(UPLOADS_DIR, { recursive: true });
  let salvati = 0;

  for (const a of allegati) {
    if (!a || typeof a.filename !== "string" || typeof a.contentBase64 !== "string") continue;
    const buffer = bufferDaBase64(a.contentBase64);
    if (!buffer || buffer.length > MAX_ALLEGATO_BYTES) continue;

    const nomeOriginale = nomeOriginaleSicuro(a.filename);
    const mime = mimeDaNome(nomeOriginale);
    if (!mime) continue;

    const id = crypto.randomUUID();
    const nomeFile = `${id}.${estensione(nomeOriginale)}`;
    try {
      await writeFile(join(UPLOADS_DIR, nomeFile), buffer);
      await db
        .prepare(
          `INSERT INTO allegati_inbox
             (id, message_id, nome_file, nome_originale, dimensione, tipo_mime, data_creazione)
           VALUES (@id, @message_id, @nome_file, @nome_originale, @dimensione, @tipo_mime, @data_creazione)`
        )
        .run({
          id,
          message_id: messageId,
          nome_file: nomeFile,
          nome_originale: nomeOriginale,
          dimensione: buffer.length,
          tipo_mime: mime,
          data_creazione: new Date().toISOString(),
        });
      salvati += 1;
    } catch (err) {
      console.error("Allegato inbox non salvato:", nomeOriginale, err);
    }
  }
  return salvati;
}

export interface AllegatoInbox {
  id: string;
  message_id: string;
  nome_originale: string;
  dimensione: number;
  tipo_mime: string;
}

export async function allegatiInboxPerMessaggi(
  messageIds: string[]
): Promise<Map<string, AllegatoInbox[]>> {
  const mappa = new Map<string, AllegatoInbox[]>();
  if (messageIds.length === 0) return mappa;
  const segnaposto = messageIds.map(() => "?").join(", ");
  const rows = await db
    .prepare(
      `SELECT id, message_id, nome_originale, dimensione, tipo_mime
       FROM allegati_inbox WHERE message_id IN (${segnaposto})
       ORDER BY data_creazione ASC`
    )
    .all(messageIds);
  for (const r of rows) {
    const messageId = String(r.message_id);
    const allegato: AllegatoInbox = {
      id: String(r.id),
      message_id: messageId,
      nome_originale: String(r.nome_originale),
      dimensione: Number(r.dimensione),
      tipo_mime: String(r.tipo_mime),
    };
    const lista = mappa.get(messageId);
    if (lista) lista.push(allegato);
    else mappa.set(messageId, [allegato]);
  }
  return mappa;
}

export async function allegatoInboxPerId(id: string): Promise<
  (AllegatoInbox & { nome_file: string; message_id: string }) | null
> {
  const row = await db
    .prepare(
      `SELECT id, message_id, nome_file, nome_originale, dimensione, tipo_mime
       FROM allegati_inbox WHERE id = ?`
    )
    .get(id);
  if (!row) return null;
  return {
    id: String(row.id),
    message_id: String(row.message_id),
    nome_file: String(row.nome_file),
    nome_originale: String(row.nome_originale),
    dimensione: Number(row.dimensione),
    tipo_mime: String(row.tipo_mime),
  };
}

// Sposta gli allegati di un messaggio inbox sul messaggio del ticket appena
// creato/agganciato, riusando lo stesso file su disco.
export async function spostaAllegatiInboxAMessaggio(
  messageId: string,
  messaggioId: string,
  ticketId: string
): Promise<number> {
  const rows = await db
    .prepare(
      `SELECT id, nome_file, nome_originale, dimensione, tipo_mime, data_creazione
       FROM allegati_inbox WHERE message_id = ?`
    )
    .all(messageId);
  let spostati = 0;
  for (const r of rows) {
    try {
      await db
        .prepare(
          `INSERT INTO allegati_messaggi
             (id, messaggio_id, ticket_id, nome_file, nome_originale, dimensione, tipo_mime, data_creazione)
           VALUES (@id, @messaggio_id, @ticket_id, @nome_file, @nome_originale, @dimensione, @tipo_mime, @data_creazione)`
        )
        .run({
          id: crypto.randomUUID(),
          messaggio_id: messaggioId,
          ticket_id: ticketId,
          nome_file: String(r.nome_file),
          nome_originale: String(r.nome_originale),
          dimensione: Number(r.dimensione),
          tipo_mime: String(r.tipo_mime),
          data_creazione: String(r.data_creazione ?? new Date().toISOString()),
        });
      await db.prepare(`DELETE FROM allegati_inbox WHERE id = ?`).run(String(r.id));
      spostati += 1;
    } catch (err) {
      console.error("Allegato inbox non spostato sul ticket:", r.nome_originale, err);
    }
  }
  return spostati;
}
