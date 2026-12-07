import { createPrivateKey, sign as firmaRsa, type KeyObject } from "node:crypto";

// ===========================================================================
// Client Google Calendar per l'IMPORT (Fase 2), usato anche dal worker.
//
// PERCHE' UN SECONDO CLIENT: lib/google-calendar.ts ha `import "server-only"`,
// che nel worker (tsx, fuori da Next) lancerebbe un errore. Questo modulo e'
// volutamente autonomo e senza "server-only": fa solo le tre cose che servono
// all'import — token service account, eventuale delegazione, events.list.
//
// Autenticazione: service account (RS256). Se `subject` e' valorizzato si usa
// la domain-wide delegation (Google Workspace): il claim `sub` fa impersonare
// l'utente. Senza `subject` si leggono i calendari condivisi con il service
// account. Le stesse variabili di lib/google-calendar.ts.
// ===========================================================================

const TOKEN_URL_DEFAULT = "https://oauth2.googleapis.com/token";
const API_BASE_DEFAULT = "https://www.googleapis.com/calendar/v3";

// `calendar.events` copre events.list anche in lettura ed e' lo scope gia'
// usato dall'export: chi ha configurato la delegation non deve autorizzarne di
// nuovi. `calendarlist.readonly` serve al pannello, non all'import.
const SCOPE = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
].join(" ");

function tokenUrl(): string {
  return process.env.GOOGLE_OAUTH_TOKEN_URL || TOKEN_URL_DEFAULT;
}

function apiBase(): string {
  return process.env.GOOGLE_CALENDAR_API_BASE || API_BASE_DEFAULT;
}

export function credenzialiGooglePresenti(): boolean {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY);
}

export class ErroreGoogleImport extends Error {
  status: number;
  constructor(status: number, messaggio: string) {
    super(messaggio);
    this.name = "ErroreGoogleImport";
    this.status = status;
  }
}

// La PEM arriva con gli a-capo escapati (`\n` letterali) quando sta su una riga
// sola nel .env: vanno ripristinati.
function chiavePrivata(): KeyObject {
  const raw = process.env.GOOGLE_PRIVATE_KEY ?? "";
  if (!raw) throw new ErroreGoogleImport(503, "GOOGLE_PRIVATE_KEY mancante.");
  const pem = raw.includes("\\n") ? raw.replace(/\\n/g, "\n") : raw;
  try {
    return createPrivateKey({ key: pem, format: "pem" });
  } catch {
    throw new ErroreGoogleImport(
      503,
      "GOOGLE_PRIVATE_KEY non è una chiave PEM valida (controlla gli a-capo come \\n)."
    );
  }
}

function b64url(s: string): string {
  return Buffer.from(s).toString("base64url");
}

function costruisciJwt(email: string, subject: string | null, adessoMs: number): string {
  const iat = Math.floor(adessoMs / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim: Record<string, unknown> = {
    iss: email,
    scope: SCOPE,
    aud: tokenUrl(),
    iat,
    exp: iat + 3600,
  };
  // Domain-wide delegation: il service account agisce COME l'utente indicato.
  if (subject) claim.sub = subject;
  const payload = b64url(JSON.stringify(claim));
  const firma = firmaRsa("sha256", Buffer.from(`${header}.${payload}`), chiavePrivata())
    .toString("base64url");
  return `${header}.${payload}.${firma}`;
}

const MARGINE_MS = 5 * 60 * 1000;
// La cache e' per soggetto: token emessi per utenti diversi NON sono
// intercambiabili.
const cacheToken = new Map<string, { token: string; scadenza: number }>();

async function richiediToken(subject: string | null): Promise<{ token: string; scadenza: number }> {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "";
  if (!email) throw new ErroreGoogleImport(503, "GOOGLE_SERVICE_ACCOUNT_EMAIL mancante.");

  const adesso = Date.now();
  const jwt = costruisciJwt(email, subject, adesso);
  const res = await fetch(tokenUrl(), {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  const testo = await res.text();
  if (!res.ok) {
    throw new ErroreGoogleImport(res.status, `Token Google rifiutato (${res.status}): ${testo.slice(0, 300)}`);
  }
  let dati: { access_token?: string; expires_in?: number };
  try {
    dati = JSON.parse(testo) as { access_token?: string; expires_in?: number };
  } catch {
    throw new ErroreGoogleImport(502, "Risposta del token endpoint non leggibile.");
  }
  if (!dati.access_token) {
    throw new ErroreGoogleImport(502, "Il token endpoint non ha restituito access_token.");
  }
  return { token: dati.access_token, scadenza: adesso + (dati.expires_in ?? 3600) * 1000 };
}

async function getToken(subject: string | null): Promise<string> {
  const chiave = subject ?? "";
  const adesso = Date.now();
  const c = cacheToken.get(chiave);
  if (c && c.scadenza - MARGINE_MS > adesso) return c.token;
  const nuovo = await richiediToken(subject);
  cacheToken.set(chiave, nuovo);
  return nuovo.token;
}

// ---------------------------------------------------------------------------
// OAuth per-operatore (account personali): access token dal refresh token.
// Riusa il client OAuth delle caselle Gmail (GOOGLE_GMAIL_CLIENT_ID/SECRET):
// e' lo stesso "app" Google, cambia solo lo scope richiesto al consenso.
// ---------------------------------------------------------------------------

const cacheOauth = new Map<string, { token: string; scadenza: number }>();

async function getTokenOAuth(refreshToken: string): Promise<string> {
  const c = cacheOauth.get(refreshToken);
  if (c && c.scadenza - MARGINE_MS > Date.now()) return c.token;

  const clientId = process.env.GOOGLE_GMAIL_CLIENT_ID ?? "";
  const clientSecret = process.env.GOOGLE_GMAIL_CLIENT_SECRET ?? "";
  if (!clientId || !clientSecret) {
    throw new ErroreGoogleImport(
      503,
      "GOOGLE_GMAIL_CLIENT_ID / GOOGLE_GMAIL_CLIENT_SECRET non configurate."
    );
  }
  if (!refreshToken) throw new ErroreGoogleImport(401, "Refresh token OAuth mancante.");

  const res = await fetch(tokenUrl(), {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  const testo = await res.text();
  if (!res.ok) {
    throw new ErroreGoogleImport(
      res.status,
      `Refresh token Google rifiutato (${res.status}): ${testo.slice(0, 300)}`
    );
  }
  let dati: { access_token?: string; expires_in?: number };
  try {
    dati = JSON.parse(testo) as { access_token?: string; expires_in?: number };
  } catch {
    throw new ErroreGoogleImport(502, "Risposta del token endpoint non leggibile.");
  }
  if (!dati.access_token) {
    throw new ErroreGoogleImport(502, "Il token endpoint non ha restituito access_token.");
  }
  const nuovo = { token: dati.access_token, scadenza: Date.now() + (dati.expires_in ?? 3600) * 1000 };
  cacheOauth.set(refreshToken, nuovo);
  return nuovo.token;
}

// Come si autentica questa sorgente Google.
export type AuthGoogle =
  | { tipo: "service_account"; subject?: string | null }
  | { tipo: "oauth"; refreshToken: string };

async function accessToken(auth: AuthGoogle): Promise<string> {
  if (auth.tipo === "oauth") return getTokenOAuth(auth.refreshToken);
  return getToken(auth.subject ?? null);
}

export interface EventoGoogleGrezzo {
  id: string;
  status?: string;
  iCalUID?: string;
  recurringEventId?: string;
  recurrence?: string[];
  etag?: string;
  updated?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
}

// Payload in scrittura: si usa lo stesso formato di Google, con `date` per gli
// eventi tutto il giorno e `dateTime`+`timeZone` per quelli a orario.
export interface EventoGoogleDaScrivere {
  summary: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
}

export interface EsitoListaGoogle {
  eventi: EventoGoogleGrezzo[];
  syncToken: string | null;
}

// Scarica gli eventi. Due modalità:
//  - FULL (nessun syncToken): espande le ricorrenze (singleEvents=true) in una
//    finestra temporale. E' lo snapshot completo.
//  - DELTA (syncToken): solo le modifiche dall'ultimo giro, incluse le
//    cancellazioni (showDeleted=true). Google non consente di combinare
//    syncToken con singleEvents/orderBy/timeMin/timeMax.
// Un syncToken non piu' valido produce HTTP 410: il chiamante rifà il full.
export async function scaricaEventiGoogle(
  calendarId: string,
  auth: AuthGoogle,
  opts: { timeMin?: string; timeMax?: string; syncToken?: string | null }
): Promise<EsitoListaGoogle> {
  const eventi: EventoGoogleGrezzo[] = [];
  let pageToken: string | undefined;
  let nextSyncToken: string | null = null;
  const token = await accessToken(auth);

  do {
    const params = new URLSearchParams({ maxResults: "2500" });
    if (opts.syncToken) {
      params.set("syncToken", opts.syncToken);
      params.set("showDeleted", "true");
    } else {
      params.set("singleEvents", "true");
      params.set("orderBy", "startTime");
      params.set("showDeleted", "false");
      if (opts.timeMin) params.set("timeMin", opts.timeMin);
      if (opts.timeMax) params.set("timeMax", opts.timeMax);
    }
    if (pageToken) params.set("pageToken", pageToken);

    const url =
      `${apiBase()}/calendars/${encodeURIComponent(calendarId)}/events?` + params.toString();

    const res = await fetch(url, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    const testo = await res.text();
    if (!res.ok) {
      throw new ErroreGoogleImport(
        res.status,
        `Elenco eventi non riuscito (${res.status}): ${testo.slice(0, 300)}`
      );
    }
    let dati: {
      items?: EventoGoogleGrezzo[];
      nextPageToken?: string;
      nextSyncToken?: string;
    };
    try {
      dati = JSON.parse(testo) as typeof dati;
    } catch {
      throw new ErroreGoogleImport(502, "Risposta eventi Google non leggibile.");
    }
    if (Array.isArray(dati.items)) eventi.push(...dati.items);
    if (dati.nextSyncToken) nextSyncToken = dati.nextSyncToken;
    pageToken = dati.nextPageToken;
  } while (pageToken);

  return { eventi, syncToken: nextSyncToken };
}

// ---------------------------------------------------------------------------
// Scrittura (Fase 3, two-way). Solo per sorgenti Google "bidirezionali".
//
// Concorrenza ottimistica: se conosciamo l'etag dell'ultimo import, lo passiamo
// come `If-Match`. Google risponde 412 se l'evento e' cambiato nel frattempo:
// il chiamante lo traduce in un conflitto 409 e invita a ricaricare, invece di
// sovrascrivere silenziosamente.
// ---------------------------------------------------------------------------

export async function aggiornaEventoGoogle(
  calendarId: string,
  eventId: string,
  auth: AuthGoogle,
  evento: EventoGoogleDaScrivere,
  etag?: string | null
): Promise<EventoGoogleGrezzo> {
  const token = await accessToken(auth);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  if (etag) headers["If-Match"] = etag;

  const url =
    `${apiBase()}/calendars/${encodeURIComponent(calendarId)}/events/` +
    `${encodeURIComponent(eventId)}?sendUpdates=none`;
  const res = await fetch(url, {
    method: "PATCH",
    cache: "no-store",
    headers,
    body: JSON.stringify(evento),
    signal: AbortSignal.timeout(15000),
  });
  const testo = await res.text();
  if (res.status === 412) {
    throw new ErroreGoogleImport(
      412,
      "L'evento è stato modificato nel calendario alla fonte: ricarica e riprova."
    );
  }
  if (!res.ok) {
    throw new ErroreGoogleImport(
      res.status,
      `Aggiornamento evento non riuscito (${res.status}): ${testo.slice(0, 300)}`
    );
  }
  try {
    return JSON.parse(testo) as EventoGoogleGrezzo;
  } catch {
    throw new ErroreGoogleImport(502, "Risposta di Google non leggibile.");
  }
}

// Delete idempotente: 404/410 = gia' assente = successo.
export async function eliminaEventoGoogle(
  calendarId: string,
  eventId: string,
  auth: AuthGoogle,
  etag?: string | null
): Promise<void> {
  const token = await accessToken(auth);
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (etag) headers["If-Match"] = etag;

  const url =
    `${apiBase()}/calendars/${encodeURIComponent(calendarId)}/events/` +
    `${encodeURIComponent(eventId)}?sendUpdates=none`;
  const res = await fetch(url, {
    method: "DELETE",
    cache: "no-store",
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (res.ok || res.status === 404 || res.status === 410) return;
  if (res.status === 412) {
    throw new ErroreGoogleImport(
      412,
      "L'evento è stato modificato nel calendario alla fonte: ricarica e riprova."
    );
  }
  const testo = await res.text();
  throw new ErroreGoogleImport(
    res.status,
    `Eliminazione evento non riuscita (${res.status}): ${testo.slice(0, 300)}`
  );
}
