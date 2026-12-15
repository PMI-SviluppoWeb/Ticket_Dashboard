import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { getCliente } from "@/lib/clienti";
import {
  aggiungiContattoCliente,
  listContattiCliente,
} from "@/lib/clienti-contatti";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const cliente = await getCliente(params.id);
    if (!cliente) {
      return NextResponse.json({ error: "Cliente non trovato." }, { status: 404 });
    }
    const contatti = await listContattiCliente(params.id);
    return NextResponse.json({ cliente, contatti });
  } catch (err) {
    console.error("GET /api/clienti/[id]/contatti", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const body = (await request.json().catch(() => ({}))) as {
      email?: unknown;
      nome?: unknown;
      note?: unknown;
      sovrascrivi?: unknown;
    };
    if (typeof body.email !== "string" || !body.email.trim()) {
      return NextResponse.json({ error: "Indirizzo email obbligatorio." }, { status: 400 });
    }
    const esito = await aggiungiContattoCliente({
      clienteId: params.id,
      email: body.email,
      nome: typeof body.nome === "string" ? body.nome : null,
      note: typeof body.note === "string" ? body.note : null,
      operatoreId: auth.operatore.id,
      sovrascrivi: body.sovrascrivi === true,
    });
    if (!esito.ok) {
      return NextResponse.json(
        { error: esito.error, conflitto: esito.conflitto ?? null },
        { status: esito.status }
      );
    }
    return NextResponse.json(
      { ok: true, contatto: esito.contatto, spostato: Boolean(esito.spostato) },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/clienti/[id]/contatti", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
