import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { mkdir, writeFile, unlink } from "fs/promises";
import { join } from "path";
import { db } from "@/lib/db";
import { richiediOperatore } from "@/lib/auth";
import { registra } from "@/lib/registro";
import { estensione, mimeDaNome, nomeOriginaleSicuro } from "@/lib/allegati";
import { creaAllegatoTicket, listAllegatiTicket } from "@/lib/allegati-ticket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOADS_DIR = join(process.cwd(), "uploads");
const MAX_FILE_SIZE = 10 * 1024 * 1024;

async function ticketValido(id: string): Promise<{ id: string; stato: string } | null> {
  const row = await db
    .prepare(`SELECT id, stato FROM tickets WHERE id = ? AND eliminato_il IS NULL`)
    .get(id);
  if (!row) return null;
  return { id: String(row.id), stato: String(row.stato) };
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    if (!(await ticketValido(params.id))) {
      return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
    }
    const allegati = await listAllegatiTicket(params.id);
    return NextResponse.json(
      { allegati },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/tickets/[id]/allegati", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  let nomeSuDisco: string | null = null;
  try {
    const ticket = await ticketValido(params.id);
    if (!ticket) {
      return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
    }
    if (ticket.stato === "CHIUSO") {
      return NextResponse.json(
        { error: "Ticket chiuso: riaprilo per caricare allegati." },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "Nessun file fornito." }, { status: 400 });
    }
    if (file.size <= 0) {
      return NextResponse.json({ error: "Il file è vuoto." }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "Il file supera la dimensione massima di 10MB." },
        { status: 400 }
      );
    }

    const nomeOriginale = nomeOriginaleSicuro(file.name);
    const tipoMime = mimeDaNome(nomeOriginale);
    if (!tipoMime) {
      return NextResponse.json(
        {
          error:
            "Tipo di file non consentito. Ammessi: PDF, immagini (PNG/JPG/GIF/WEBP), TXT, CSV, DOC(X), XLS(X), ODT, ODS, ZIP, RAR, 7Z.",
        },
        { status: 400 }
      );
    }

    await mkdir(UPLOADS_DIR, { recursive: true });
    nomeSuDisco = `${randomUUID()}.${estensione(nomeOriginale)}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(join(UPLOADS_DIR, nomeSuDisco), buffer);

    const creato = await creaAllegatoTicket({
      ticketId: params.id,
      nomeFile: nomeSuDisco,
      nomeOriginale,
      dimensione: buffer.length,
      tipoMime,
      caricatoDa: auth.operatore.nome,
    });

    await registra({
      operatoreId: auth.operatore.id,
      azione: "allegato_ticket.caricato",
      entita: "allegato_ticket",
      entitaId: creato.id,
      dettagli: {
        ticket_id: params.id,
        nome: nomeOriginale,
        dimensione: buffer.length,
        tipo: tipoMime,
      },
    });

    const { nome_file: _nomeFile, ...pubblico } = creato;
    return NextResponse.json({ allegato: pubblico }, { status: 201 });
  } catch (err) {
    if (nomeSuDisco) {
      await unlink(join(UPLOADS_DIR, nomeSuDisco)).catch(() => {});
    }
    console.error("POST /api/tickets/[id]/allegati", err);
    return NextResponse.json(
      { error: "Errore durante il caricamento del file." },
      { status: 500 }
    );
  }
}
