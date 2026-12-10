import { NextResponse } from "next/server";
import { getTrackingDaToken } from "@/lib/tracking";
import { ipRichiesta } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Rate limit in memoria per il tracciamento pubblico: nessuna sessione, quindi
// si limita per IP + prefisso del token. Per-processo, come il questionario.
const tentativi = new Map<string, { n: number; reset: number }>();
const LIMITE = 60;
const FINESTRA_MS = 60_000;

function rateOk(chiave: string): boolean {
  const ora = Date.now();
  const voce = tentativi.get(chiave);
  if (!voce || voce.reset < ora) {
    tentativi.set(chiave, { n: 1, reset: ora + FINESTRA_MS });
    return true;
  }
  if (voce.n >= LIMITE) return false;
  voce.n += 1;
  return true;
}

const NO_STORE = { "Cache-Control": "private, no-store" };

// GET /api/tracking?token=... — scheda pubblica del ticket. Nessun dato
// interno: solo stato, avanzamenti e soluzioni tecniche.
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!token) {
    return NextResponse.json(
      { error: "Link non valido." },
      { status: 400, headers: NO_STORE }
    );
  }

  const chiave = `${ipRichiesta(request)}:${token.slice(0, 12)}`;
  if (!rateOk(chiave)) {
    return NextResponse.json(
      { error: "Troppi tentativi. Riprova tra un minuto." },
      { status: 429, headers: NO_STORE }
    );
  }

  try {
    const ticket = await getTrackingDaToken(token);
    if (!ticket) {
      return NextResponse.json(
        { error: "Ticket non trovato.", motivo: "non_trovato" },
        { status: 404, headers: NO_STORE }
      );
    }
    return NextResponse.json({ ticket }, { headers: NO_STORE });
  } catch (err) {
    console.error("GET /api/tracking", err);
    return NextResponse.json(
      { error: "Errore interno del server." },
      { status: 500, headers: NO_STORE }
    );
  }
}
