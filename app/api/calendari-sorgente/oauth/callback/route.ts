import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { scambiaCodiceCalendario } from "@/lib/calendar-oauth";
import { getSorgente, salvaOauthRefreshToken } from "@/lib/calendari-sorgente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Redirect URI registrato su Google Cloud Console per il collegamento dei
// calendari. Endpoint PUBBLICO (come /api/gmail/callback): la protezione e' il
// confronto state + PKCE col cookie HttpOnly impostato da .../oauth/start.
const REDIRECT_OK = "/calendario?cal_oauth=ok";
const REDIRECT_ERRORE = "/calendario?cal_oauth=errore";

interface CookieOAuth {
  state: string;
  v: string;
  s: string;
}

function leggiCookieOAuth(request: Request): CookieOAuth | null {
  const raw = request.headers.get("cookie") ?? "";
  const match = raw.match(/(?:^|;\s*)cal_oauth=([^;]+)/);
  if (!match) return null;
  try {
    const valore = JSON.parse(decodeURIComponent(match[1])) as {
      state?: unknown;
      v?: unknown;
      s?: unknown;
    };
    if (
      typeof valore.state !== "string" ||
      typeof valore.v !== "string" ||
      typeof valore.s !== "string"
    ) {
      return null;
    }
    return { state: valore.state, v: valore.v, s: valore.s };
  } catch {
    return null;
  }
}

function confrontaUguali(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const erroreGoogle = url.searchParams.get("error");

  const cookie = leggiCookieOAuth(request);
  const pulisci = (redirect: string): NextResponse => {
    const res = NextResponse.redirect(new URL(redirect, url.origin), 302);
    res.cookies.delete({ name: "cal_oauth", path: "/api/calendari-sorgente" });
    return res;
  };

  if (erroreGoogle) {
    console.warn(`[calendario] Consenso non concesso: ${erroreGoogle}`);
    return pulisci(`${REDIRECT_ERRORE}&motivo=${encodeURIComponent("consenso_rifiutato")}`);
  }
  if (!code || !state) {
    return pulisci(`${REDIRECT_ERRORE}&motivo=parametri_mancanti`);
  }
  if (!cookie || !confrontaUguali(cookie.state, state)) {
    return pulisci(`${REDIRECT_ERRORE}&motivo=state_non_valido`);
  }

  try {
    const sorgente = await getSorgente(cookie.s);
    if (!sorgente || sorgente.tipo !== "google_oauth") {
      return pulisci(`${REDIRECT_ERRORE}&motivo=sorgente_non_valida`);
    }

    const token = await scambiaCodiceCalendario(code, cookie.v);
    if (!token.refresh_token) {
      // Con prompt=consent Google lo restituisce sempre; senza, il
      // collegamento non sarebbe persistente.
      console.error("[calendario] Risposta di Google senza refresh_token.");
      return pulisci(`${REDIRECT_ERRORE}&motivo=refresh_token_mancante`);
    }

    await salvaOauthRefreshToken(cookie.s, token.refresh_token);
    console.log(`[calendario] Sorgente ${sorgente.nome} collegata via OAuth.`);
    return pulisci(REDIRECT_OK);
  } catch (err) {
    const messaggio = err instanceof Error ? err.message : "errore_interno";
    console.error("[calendario] Errore OAuth:", messaggio);
    return pulisci(`${REDIRECT_ERRORE}&motivo=${encodeURIComponent(messaggio.slice(0, 80))}`);
  }
}
