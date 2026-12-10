import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import {
  leggiWorkerPolling,
  salvaWorkerPolling,
} from "@/lib/worker-intervals";
import { registra } from "@/lib/registro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Intervalli di polling del worker, modificabili da Admin → Email.
export async function GET(request: Request) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const polling = await leggiWorkerPolling({ forza: true });
    return NextResponse.json({ polling });
  } catch (err) {
    console.error("GET /api/impostazioni/worker-polling", err);
    return NextResponse.json(
      { error: "Errore interno del server." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const body = await request.json().catch(() => ({}));
    const polling = await salvaWorkerPolling(body);
    await registra({
      operatoreId: auth.operatore.id,
      origine: "utente",
      azione: "impostazioni.worker_polling",
      entita: "impostazioni",
      dettagli: { ...polling },
    });
    return NextResponse.json({ polling });
  } catch (err) {
    console.error("PATCH /api/impostazioni/worker-polling", err);
    return NextResponse.json(
      { error: "Salvataggio degli intervalli non riuscito." },
      { status: 500 }
    );
  }
}
