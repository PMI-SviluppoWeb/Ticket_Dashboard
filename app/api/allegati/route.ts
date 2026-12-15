import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { mkdir, writeFile, unlink } from "fs/promises";
import { join } from "path";
import { richiediOperatore } from "@/lib/auth";
import { registra } from "@/lib/registro";
import {
  estensione,
  mimeDaNome,
  nomeOriginaleSicuro,
} from "@/lib/allegati";
import {
  creaAllegatoFile,
  listaAllegatiFile,
} from "@/lib/allegati-file";
import { getProgetto } from "@/lib/progetti";
import { getAttivita } from "@/lib/attivita";
import type { EntitaAllegato } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOADS_DIR = join(process.cwd(), "uploads");
const MAX_FILE_SIZE = 10 * 1024 * 1024;

function entitaPubblica(valore: string | null): "progetto" | "attivita" | null {
  return valore === "progetto" || valore === "attivita" ? valore : null;
}

export async function GET(request: NextRequest) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const tipo = entitaPubblica(request.nextUrl.searchParams.get("entita_tipo"));
  const entitaId = request.nextUrl.searchParams.get("entita_id")?.trim() ?? "";
  if (!tipo || !entitaId) {
    return NextResponse.json(
      { error: "entita_tipo e entita_id sono obbligatori." },
      { status: 400 }
    );
  }

  try {
    const allegati = await listaAllegatiFile(tipo, entitaId);
    return NextResponse.json(
      { allegati },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/allegati", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  let nomeSuDisco: string | null = null;
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const entitaTipoRaw = formData.get("entitaTipo");
    const entitaIdRaw = formData.get("entitaId");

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

    let entitaTipo: EntitaAllegato = "temporaneo";
    let entitaId = "";
    let ticketId: string | null = null;

    if (entitaTipoRaw === "progetto" || entitaTipoRaw === "attivita") {
      const id = typeof entitaIdRaw === "string" ? entitaIdRaw.trim() : "";
      if (!id) {
        return NextResponse.json(
          { error: "entitaId è obbligatorio per progetto e attività." },
          { status: 400 }
        );
      }
      const esiste =
        entitaTipoRaw === "progetto"
          ? Boolean(await getProgetto(id))
          : Boolean(await getAttivita(id));
      if (!esiste) {
        return NextResponse.json(
          { error: "Entità non trovata." },
          { status: 404 }
        );
      }
      entitaTipo = entitaTipoRaw;
      entitaId = id;
    } else if (
      entitaTipoRaw !== null &&
      entitaTipoRaw !== "" &&
      entitaTipoRaw !== "temporaneo"
    ) {
      return NextResponse.json(
        { error: "Tipo di entità non valido." },
        { status: 400 }
      );
    }

    await mkdir(UPLOADS_DIR, { recursive: true });
    nomeSuDisco = `${randomUUID()}.${estensione(nomeOriginale)}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(join(UPLOADS_DIR, nomeSuDisco), buffer);

    const creato = await creaAllegatoFile({
      entitaTipo,
      entitaId,
      ticketId,
      nomeFile: nomeSuDisco,
      nomeOriginale,
      dimensione: buffer.length,
      tipoMime,
    });

    await registra({
      operatoreId: auth.operatore.id,
      azione: "allegato.caricato",
      entita: "allegato_file",
      entitaId: creato.id,
      dettagli: {
        entita_tipo: entitaTipo,
        entita_id: entitaId || null,
        nome: nomeOriginale,
        dimensione: buffer.length,
        tipo: tipoMime,
      },
    });

    const { nome_file: _nomeFile, ticket_id: _ticketId, ...pubblico } = creato;
    return NextResponse.json(pubblico, { status: 201 });
  } catch (err) {
    if (nomeSuDisco) {
      await unlink(join(UPLOADS_DIR, nomeSuDisco)).catch(() => {});
    }
    console.error("POST /api/allegati", err);
    return NextResponse.json(
      { error: "Errore durante il caricamento del file." },
      { status: 500 }
    );
  }
}
