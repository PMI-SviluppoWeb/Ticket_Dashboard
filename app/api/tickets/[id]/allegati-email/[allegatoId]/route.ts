import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { join } from "path";
import { db } from "@/lib/db";
import { richiediOperatore } from "@/lib/auth";
import { inlineConsentito, mimeDaFile, nomeOriginaleSicuro } from "@/lib/allegati";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOADS_DIR = join(process.cwd(), "uploads");

// Download di un allegato arrivato per email. Il legame è doppio: l'allegato
// deve appartenere al messaggio E il messaggio al ticket nell'URL. Il MIME si
// ricalcola dal nome originale (mai da quello salvato) e valgono le stesse
// regole di /api/uploads: nulla di eseguibile/browser-guessable.
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string; allegatoId: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    let row = await db
      .prepare(
        `SELECT a.nome_file, a.nome_originale
         FROM allegati_messaggi a
         JOIN tickets t ON t.id = a.ticket_id
         WHERE a.id = ? AND a.ticket_id = ? AND t.eliminato_il IS NULL`
      )
      .get([params.allegatoId, params.id]);

    // Allegati delle note interne (tabella generica): stesso contratto di
    // download, legame doppio allegato -> messaggio -> ticket.
    if (!row) {
      row = await db
        .prepare(
          `SELECT a.nome_file, a.nome_originale
           FROM allegati_file a
           JOIN messages m ON m.id = a.entita_id
           JOIN tickets t ON t.id = m.ticket_id
           WHERE a.id = ? AND a.entita_tipo = 'messaggio'
             AND m.ticket_id = ? AND t.eliminato_il IS NULL`
        )
        .get([params.allegatoId, params.id]);
    }

    if (!row) {
      return NextResponse.json({ error: "Allegato non trovato." }, { status: 404 });
    }

    const fileBuffer = await readFile(
      join(UPLOADS_DIR, String(row.nome_file))
    ).catch(() => null);
    if (!fileBuffer) {
      return NextResponse.json({ error: "File non trovato." }, { status: 404 });
    }
    const nome = nomeOriginaleSicuro(String(row.nome_originale));
    const mime = mimeDaFile(nome);
    const disposition = inlineConsentito(mime) ? "inline" : "attachment";

    return new NextResponse(fileBuffer, {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(nome)}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/tickets/[id]/allegati-email/[allegatoId]", err);
    return NextResponse.json(
      { error: "Errore durante il download dell'allegato." },
      { status: 500 }
    );
  }
}
