import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { listRichiesteContatto } from "@/lib/richieste-contatto";
import type { StatoRichiestaContatto } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function statoDaQuery(valore: string | null): StatoRichiestaContatto | undefined | "invalido" {
  if (!valore || valore === "tutte") return undefined;
  if (valore === "da_gestire") return "DA_GESTIRE";
  if (valore === "gestite") return "GESTITA";
  return "invalido";
}

export async function GET(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const { searchParams } = new URL(request.url);
    const stato = statoDaQuery(searchParams.get("stato"));
    if (stato === "invalido") {
      return NextResponse.json({ error: "Filtro stato non valido." }, { status: 400 });
    }
    const limit = Math.min(
      Math.max(parseInt(searchParams.get("limit") ?? "50", 10) || 50, 1),
      100
    );
    const offset = Math.max(parseInt(searchParams.get("offset") ?? "0", 10) || 0, 0);

    const dati = await listRichiesteContatto({ stato, limit, offset });
    return NextResponse.json(dati);
  } catch (err) {
    console.error("GET /api/richieste-contatto", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
