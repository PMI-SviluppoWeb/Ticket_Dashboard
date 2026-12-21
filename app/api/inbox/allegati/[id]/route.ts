import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { join } from "path";
import { db } from "@/lib/db";
import { richiediOperatore } from "@/lib/auth";
import { puoVedereCasella } from "@/lib/caselle";
import { inlineConsentito, mimeDaFile, nomeOriginaleSicuro } from "@/lib/allegati";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOADS_DIR = join(process.cwd(), "uploads");

// Download di un allegato ancora in coda (email_inbox / Da verificare): il
// permesso si verifica sulla casella che ha ricevuto l'email.
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const row = await db
      .prepare(
        `SELECT a.nome_file, a.nome_originale, i.casella_id
         FROM allegati_inbox a
         JOIN email_inbox i ON i.message_id = a.message_id
         WHERE a.id = ?`
      )
      .get(params.id);
    if (!row) {
      return NextResponse.json({ error: "Allegato non trovato." }, { status: 404 });
    }
    if (!(await puoVedereCasella(auth.operatore, row.casella_id ? String(row.casella_id) : null))) {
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
    console.error("GET /api/inbox/allegati/[id]", err);
    return NextResponse.json(
      { error: "Errore durante il download dell'allegato." },
      { status: 500 }
    );
  }
}
