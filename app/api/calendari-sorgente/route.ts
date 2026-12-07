import { NextResponse } from "next/server";
import { creaSorgente, ErroreSorgente, listSorgenti } from "@/lib/calendari-sorgente";
import { richiediOperatore } from "@/lib/auth";
import type { CalendarioSorgenteInput } from "@/lib/types";

export const dynamic = "force-dynamic";

// La configurazione dei calendari esterni e' riservata agli admin: contiene
// URL di feed segreti (mai restituiti) e decide cosa entra nel calendario.
export async function GET(request: Request) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    return NextResponse.json({ sorgenti: await listSorgenti() });
  } catch (err) {
    console.error("GET /api/calendari-sorgente", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const body = (await request.json().catch(() => ({}))) as CalendarioSorgenteInput;
    const sorgente = await creaSorgente(body);
    return NextResponse.json({ sorgente }, { status: 201 });
  } catch (err) {
    if (err instanceof ErroreSorgente) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/calendari-sorgente", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
