import { NextResponse } from "next/server";
import { getAgente, listaEsecuzioni, puoUsareAgente } from "@/lib/agenti";
import { richiediOperatore } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const agente = await getAgente(params.id);
  if (!(await puoUsareAgente(agente, auth.operatore))) {
    return NextResponse.json({ error: "Agente non trovato." }, { status: 404 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const limitRaw = searchParams.get("limit");
    const limit = limitRaw ? Math.min(Math.max(parseInt(limitRaw, 10) || 50, 1), 200) : 50;
    const conversazioneId = searchParams.get("conversazione_id") ?? undefined;
    // Un non-admin vede solo le PROPRIE esecuzioni: un agente di libreria è
    // usabile da tutti, ma input/output/contesto dei turni altrui sono dati di
    // altri operatori (ticket e clienti che hanno consultato).
    const esecuzioni = await listaEsecuzioni(
      params.id,
      limit,
      conversazioneId,
      auth.operatore.ruolo === "admin" ? undefined : auth.operatore.id
    );
    return NextResponse.json({ esecuzioni });
  } catch (err) {
    console.error("GET /api/agenti/[id]/esecuzioni", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
