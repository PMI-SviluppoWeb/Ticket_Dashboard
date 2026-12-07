import {
  appBaseUrl,
  codeChallengeS256,
  generaCodeVerifier,
  generaState,
} from "./gmail-oauth";

// ===========================================================================
// OAuth 2.0 (PKCE) per collegare il calendario Google di un operatore.
//
// Riusa il client OAuth delle caselle Gmail (stesse GOOGLE_GMAIL_CLIENT_ID/SECRET)
// e il pattern state + PKCE con cookie HttpOnly di /api/gmail/connect. La
// differenza e' lo scope (sola lettura calendario) e il redirect URI.
//
// Dalla Fase 3 lo scope include la scrittura (`calendar.events`): serve per il
// two-way. Le sorgenti collegate prima con il solo `calendar.readonly` vanno
// ricollegate (il write-back risponderebbe 403).
// ===========================================================================

export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";

const AUTH_URL_DEFAULT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL_DEFAULT = "https://oauth2.googleapis.com/token";

function authUrl(): string {
  return process.env.GOOGLE_OAUTH_URL || AUTH_URL_DEFAULT;
}

function tokenUrl(): string {
  return process.env.GOOGLE_OAUTH_TOKEN_URL || TOKEN_URL_DEFAULT;
}

export function credenzialiOAuthPresenti(): boolean {
  return Boolean(process.env.GOOGLE_GMAIL_CLIENT_ID && process.env.GOOGLE_GMAIL_CLIENT_SECRET);
}

export function redirectUriCalendario(): string {
  return `${appBaseUrl()}/api/calendari-sorgente/oauth/callback`;
}

export { generaCodeVerifier, generaState };

export async function costruisciUrlConnectCalendario(
  state: string,
  codeVerifier: string
): Promise<string> {
  const challenge = await codeChallengeS256(codeVerifier);
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_GMAIL_CLIENT_ID ?? "",
    redirect_uri: redirectUriCalendario(),
    response_type: "code",
    scope: CALENDAR_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return `${authUrl()}?${params.toString()}`;
}

export interface RispostaTokenCalendario {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

export async function scambiaCodiceCalendario(
  code: string,
  codeVerifier: string
): Promise<RispostaTokenCalendario> {
  const res = await fetch(tokenUrl(), {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUriCalendario(),
      client_id: process.env.GOOGLE_GMAIL_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_GMAIL_CLIENT_SECRET ?? "",
      code_verifier: codeVerifier,
    }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  const dati = (await res.json().catch(() => ({}))) as RispostaTokenCalendario & {
    error?: string;
    error_description?: string;
  };
  if (!res.ok) {
    throw new Error(
      dati.error_description ?? dati.error ?? `Scambio token fallito (HTTP ${res.status}).`
    );
  }
  if (!dati.access_token) throw new Error("Risposta di Google senza access_token.");
  return dati;
}
