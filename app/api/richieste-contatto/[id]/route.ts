import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { aggiornaStatoRichiestaContatto } from "@/lib/richieste-contatto";
import { statoRichiestaContattoValido } from "@/lib/richieste-contatto-core";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as { stato?: unknown };
    if (!statoRichiestaContattoValido(body.stato)) {
      return NextResponse.json({ error: "Stato non valido." }, { status: 400 });
    }

    const richiesta = await aggiornaStatoRichiestaContatto(
      id,
      body.stato,
      auth.operatore.id
    );
    if (!richiesta) {
      return NextResponse.json({ error: "Richiesta non trovata." }, { status: 404 });
    }
    return NextResponse.json({ richiesta });
  } catch (err) {
    console.error("PATCH /api/richieste-contatto/[id]", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
