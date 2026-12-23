import { existsSync } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";
import { NextRequest, NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { registra } from "@/lib/registro";
import { inlineConsentito, mimeDaFile, nomeOriginaleSicuro } from "@/lib/allegati";
import {
  eliminaAllegatoTicket,
  risolviFileAllegatoTicket,
} from "@/lib/allegati-ticket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOADS_DIR = join(process.cwd(), "uploads");

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string; allegatoId: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const record = await risolviFileAllegatoTicket(params.id, params.allegatoId);
    if (!record) {
      return NextResponse.json({ error: "Allegato non trovato." }, { status: 404 });
    }
    const filePath = join(UPLOADS_DIR, record.nome_file);
    if (!existsSync(filePath)) {
      return NextResponse.json({ error: "File non trovato." }, { status: 404 });
    }
    const fileBuffer = await readFile(filePath);
    const nome = nomeOriginaleSicuro(record.nome_originale);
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
    console.error("GET /api/tickets/[id]/allegati/[allegatoId]", err);
    return NextResponse.json(
      { error: "Errore durante il download dell'allegato." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string; allegatoId: string } }
) {
  // Eliminare un allegato e' irreversibile: solo amministratori, come per
  // gli allegati delle note tecniche. Sono eliminabili solo gli upload diretti.
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const eliminato = await eliminaAllegatoTicket(params.id, params.allegatoId);
    if (!eliminato) {
      return NextResponse.json(
        { error: "Allegato non trovato o non eliminabile." },
        { status: 404 }
      );
    }
    await registra({
      operatoreId: auth.operatore.id,
      azione: "allegato_ticket.eliminato",
      entita: "allegato_ticket",
      entitaId: eliminato.id,
      dettagli: {
        ticket_id: params.id,
        nome: eliminato.nome_originale,
      },
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("DELETE /api/tickets/[id]/allegati/[allegatoId]", err);
    return NextResponse.json(
      { error: "Errore durante l'eliminazione dell'allegato." },
      { status: 500 }
    );
  }
}
