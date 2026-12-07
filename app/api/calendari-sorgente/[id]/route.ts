import { NextResponse } from "next/server";
import {
  aggiornaSorgente,
  eliminaSorgente,
  ErroreSorgente,
} from "@/lib/calendari-sorgente";
import { richiediOperatore } from "@/lib/auth";
import type { CalendarioSorgenteInput } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const body = (await request.json().catch(() => ({}))) as Partial<CalendarioSorgenteInput>;
    const sorgente = await aggiornaSorgente(params.id, body);
    if (!sorgente) {
      return NextResponse.json({ error: "Calendario non trovato." }, { status: 404 });
    }
    return NextResponse.json({ sorgente });
  } catch (err) {
    if (err instanceof ErroreSorgente) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("PATCH /api/calendari-sorgente/[id]", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const eliminato = await eliminaSorgente(params.id);
    if (!eliminato) {
      return NextResponse.json({ error: "Calendario non trovato." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/calendari-sorgente/[id]", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
