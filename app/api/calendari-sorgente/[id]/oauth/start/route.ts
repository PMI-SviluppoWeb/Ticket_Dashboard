import { NextResponse } from "next/server";
import { getSorgente } from "@/lib/calendari-sorgente";
import {
  costruisciUrlConnectCalendario,
  credenzialiOAuthPresenti,
  generaCodeVerifier,
  generaState,
} from "@/lib/calendar-oauth";
import { richiediOperatore } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE_TTL_SEC = 600;

// Avvio del consenso Google per una sorgente google_oauth. Lo state + PKCE
// vivono in un cookie HttpOnly (stesso pattern di /api/gmail/connect); il
// sorgente_id viene legato nel cookie, non nello state esposto.
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const sorgente = await getSorgente(params.id);
  if (!sorgente) {
    return NextResponse.json({ error: "Calendario non trovato." }, { status: 404 });
  }
  if (sorgente.tipo !== "google_oauth") {
    return NextResponse.json(
      { error: "Il collegamento OAuth vale solo per i calendari di tipo google_oauth." },
      { status: 400 }
    );
  }

  // Un operatore puo' collegare il proprio calendario; gli admin possono
  // collegare qualsiasi sorgente.
  if (
    sorgente.owner_operatore_id &&
    sorgente.owner_operatore_id !== auth.operatore.id &&
    auth.operatore.ruolo !== "admin"
  ) {
    return NextResponse.json(
      { error: "Solo il proprietario o un admin puo' collegare questo calendario." },
      { status: 403 }
    );
  }

  if (!credenzialiOAuthPresenti()) {
    return NextResponse.json(
      { error: "GOOGLE_GMAIL_CLIENT_ID / GOOGLE_GMAIL_CLIENT_SECRET non configurate." },
      { status: 503 }
    );
  }

  try {
    const state = generaState();
    const verifier = generaCodeVerifier();
    const url = await costruisciUrlConnectCalendario(state, verifier);

    const response = NextResponse.redirect(url, 302);
    response.cookies.set(
      "cal_oauth",
      JSON.stringify({ state, v: verifier, s: params.id }),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/api/calendari-sorgente",
        maxAge: COOKIE_TTL_SEC,
      }
    );
    return response;
  } catch (err) {
    console.error("GET /api/calendari-sorgente/[id]/oauth/start", err);
    return NextResponse.redirect(new URL("/calendario?cal_oauth=errore", request.url), 302);
  }
}
