import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { eliminaContattoCliente } from "@/lib/clienti-contatti";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  { params }: { params: { id: string; contattoId: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const eliminato = await eliminaContattoCliente(
      params.id,
      params.contattoId,
      auth.operatore.id
    );
    if (!eliminato) {
      return NextResponse.json({ error: "Contatto non trovato." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/clienti/[id]/contatti/[contattoId]", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
