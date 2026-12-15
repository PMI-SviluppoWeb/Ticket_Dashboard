import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { join } from "path";
import { richiediOperatore } from "@/lib/auth";
import { registra } from "@/lib/registro";
import { inlineConsentito, mimeDaFile, nomeOriginaleSicuro } from "@/lib/allegati";
import { eliminaAllegatoFile, getAllegatoFile } from "@/lib/allegati-file";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOADS_DIR = join(process.cwd(), "uploads");

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const row = await getAllegatoFile(params.id);
    if (!row) {
      return NextResponse.json({ error: "Allegato non trovato." }, { status: 404 });
    }

    const fileBuffer = await readFile(join(UPLOADS_DIR, row.nome_file)).catch(() => null);
    if (!fileBuffer) {
      return NextResponse.json({ error: "File non trovato." }, { status: 404 });
    }

    const nome = nomeOriginaleSicuro(row.nome_originale);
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
    console.error("GET /api/allegati/[id]", err);
    return NextResponse.json(
      { error: "Errore durante il download del file." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const eliminato = await eliminaAllegatoFile(params.id);
    if (!eliminato) {
      return NextResponse.json({ error: "Allegato non trovato." }, { status: 404 });
    }
    await registra({
      operatoreId: auth.operatore.id,
      azione: "allegato.eliminato",
      entita: "allegato_file",
      entitaId: params.id,
      dettagli: {
        entita_tipo: eliminato.entita_tipo,
        entita_id: eliminato.entita_id || null,
        nome: eliminato.nome_originale,
      },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/allegati/[id]", err);
    return NextResponse.json(
      { error: "Errore durante l'eliminazione del file." },
      { status: 500 }
    );
  }
}
