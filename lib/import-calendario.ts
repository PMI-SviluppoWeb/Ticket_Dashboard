import { getTursoClient } from "./turso-client";
import { decifraSecret } from "./cifratura";
import { parseIcs, TZ_OUTPUT_DEFAULT } from "./ics";
import {
  credenzialiGooglePresenti,
  ErroreGoogleImport,
  scaricaEventiGoogle,
  type AuthGoogle,
  type EventoGoogleGrezzo,
} from "./google-calendar-import";
import type { EsitoImportSorgente, TipoSorgenteCalendario } from "./types";

// ===========================================================================
// Import dei calendari esterni (sola lettura).
//
// Tipi supportati:
//  - "ics": feed iCal lungo (snapshot completo);
//  - "google_service_account": Google Calendar API, con o senza domain-wide
//    delegation (`subject_email`).
//
// QUESTO MODULO NON IMPORTA lib/db.ts ne lib/google-calendar.ts: gira anche nel
// worker (processo Node separato), dove "server-only" lancerebbe un errore.
//
// Strategia (comune) — SNAPSHOT:
//  1. ottieni l'elenco eventi nella finestra [-60, +400] giorni;
//  2. upsert con un `sync_batch` (timestamp del giro);
//  3. elimina gli eventi della sorgente con un batch diverso (spariti);
//  4. registra esito/errore sulla sorgente.
//
// Lo snapshot e' idempotente e gestisce cancellazioni e ricorrenze senza
// dipendere da uno stato incrementale. `sync_token` viene salvato per il
// prossimo passo (sync incrementale vero e proprio).
// ===========================================================================

const DDL_CALENDARIO = `
CREATE TABLE IF NOT EXISTS calendari_sorgente (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'ics',
  feed_url_cifrato TEXT,
  calendar_id TEXT,
  subject_email TEXT,
  sync_token TEXT,
  oauth_refresh_token_cifrato TEXT,
  owner_operatore_id TEXT,
  colore TEXT NOT NULL DEFAULT '#6B7280',
  direzione TEXT NOT NULL DEFAULT 'import',
  abilitato INTEGER NOT NULL DEFAULT 1,
  timezone TEXT NOT NULL DEFAULT 'Europe/Rome',
  ultimo_sync TEXT,
  ultimo_errore TEXT,
  data_creazione TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS eventi_esterni (
  id TEXT PRIMARY KEY,
  sorgente_id TEXT NOT NULL,
  external_event_id TEXT NOT NULL,
  ical_uid TEXT,
  titolo TEXT NOT NULL,
  descrizione TEXT,
  luogo TEXT,
  data_inizio TEXT NOT NULL,
  data_scadenza TEXT NOT NULL,
  tutto_il_giorno INTEGER NOT NULL DEFAULT 0,
  timezone TEXT NOT NULL DEFAULT 'Europe/Rome',
  inizio_utc TEXT,
  fine_utc TEXT,
  owner_operatore_id TEXT,
  stato TEXT NOT NULL DEFAULT 'confirmed',
  serie_id TEXT,
  etag TEXT,
  raw TEXT,
  sync_batch TEXT,
  data_creazione TEXT NOT NULL,
  data_aggiornamento TEXT NOT NULL,
  UNIQUE (sorgente_id, external_event_id)
);
`;

const GIORNI_PASSATI = 60;
const GIORNI_FUTURI = 400;
const MAX_BYTES_FEED = 15_000_000;

interface SorgenteImport {
  id: string;
  nome: string;
  tipo: TipoSorgenteCalendario;
  feed_url_cifrato: string | null;
  calendar_id: string | null;
  subject_email: string | null;
  sync_token: string | null;
  oauth_refresh_token_cifrato: string | null;
  owner_operatore_id: string | null;
  timezone: string;
}

export interface EventoDaImportare {
  externalId: string;
  icalUid: string | null;
  titolo: string;
  descrizione: string | null;
  luogo: string | null;
  dataInizio: string;
  dataScadenza: string;
  tuttoIlGiorno: boolean;
  inizioUtc: string | null;
  fineUtc: string | null;
  stato: string;
  serieId: string | null;
  etag: string | null;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function componentiOggi(timeZone: string): { y: number; mo: number; d: number } {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parti = fmt.formatToParts(new Date());
  const get = (tipo: string): number => {
    const p = parti.find((x) => x.type === tipo);
    return p ? parseInt(p.value, 10) : 0;
  };
  return { y: get("year"), mo: get("month"), d: get("day") };
}

function isoGiorno(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// Finestra naive (Europe/Rome) per il parser ICS.
export function finestraImport(
  timeZone = TZ_OUTPUT_DEFAULT
): { dal: string; al: string } {
  const { y, mo, d } = componentiOggi(timeZone);
  const base = Date.UTC(y, mo - 1, d);
  return {
    dal: `${isoGiorno(base - GIORNI_PASSATI * 86400000)}T00:00`,
    al: `${isoGiorno(base + GIORNI_FUTURI * 86400000)}T23:59`,
  };
}

// Finestra ISO/UTC per l'API Google (timeMin/timeMax).
function finestraImportUtc(): { timeMin: string; timeMax: string } {
  const adesso = Date.now();
  return {
    timeMin: new Date(adesso - GIORNI_PASSATI * 86400000).toISOString(),
    timeMax: new Date(adesso + GIORNI_FUTURI * 86400000).toISOString(),
  };
}

function naiveInFuso(iso: string, timeZone: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parti = fmt.formatToParts(new Date(ms));
  const get = (tipo: string): string => parti.find((x) => x.type === tipo)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function menoGiorno(dataYYYYMMDD: string): string {
  const m = dataYYYYMMDD.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dataYYYYMMDD;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  d.setUTCDate(d.getUTCDate() - 1);
  return isoGiorno(d.getTime());
}

async function caricaSorgenti(): Promise<SorgenteImport[]> {
  const client = getTursoClient();
  await client.executeMultiple(DDL_CALENDARIO);
  const res = await client.execute(
    `SELECT id, nome, tipo, feed_url_cifrato, calendar_id, subject_email,
            sync_token, oauth_refresh_token_cifrato, owner_operatore_id, timezone
     FROM calendari_sorgente
     WHERE abilitato = 1 AND tipo IN ('ics','google_service_account','google_oauth')
     ORDER BY nome ASC`
  );
  return res.rows.map((row) => {
    const r = row as unknown as Record<string, unknown>;
    return {
      id: r.id as string,
      nome: r.nome as string,
      tipo: r.tipo as TipoSorgenteCalendario,
      feed_url_cifrato: (r.feed_url_cifrato as string | null) ?? null,
      calendar_id: (r.calendar_id as string | null) ?? null,
      subject_email: (r.subject_email as string | null) ?? null,
      sync_token: (r.sync_token as string | null) ?? null,
      oauth_refresh_token_cifrato: (r.oauth_refresh_token_cifrato as string | null) ?? null,
      owner_operatore_id: (r.owner_operatore_id as string | null) ?? null,
      timezone: (r.timezone as string) || TZ_OUTPUT_DEFAULT,
    };
  });
}

async function leggiSorgente(id: string): Promise<SorgenteImport | null> {
  const client = getTursoClient();
  await client.executeMultiple(DDL_CALENDARIO);
  const res = await client.execute({
    sql: `SELECT id, nome, tipo, feed_url_cifrato, calendar_id, subject_email,
                 sync_token, oauth_refresh_token_cifrato, owner_operatore_id, timezone
          FROM calendari_sorgente WHERE id = ?`,
    args: [id],
  });
  const r = res.rows[0] as unknown as Record<string, unknown> | undefined;
  if (!r) return null;
  return {
    id: r.id as string,
    nome: r.nome as string,
    tipo: r.tipo as TipoSorgenteCalendario,
    feed_url_cifrato: (r.feed_url_cifrato as string | null) ?? null,
    calendar_id: (r.calendar_id as string | null) ?? null,
    subject_email: (r.subject_email as string | null) ?? null,
    sync_token: (r.sync_token as string | null) ?? null,
    oauth_refresh_token_cifrato: (r.oauth_refresh_token_cifrato as string | null) ?? null,
    owner_operatore_id: (r.owner_operatore_id as string | null) ?? null,
    timezone: (r.timezone as string) || TZ_OUTPUT_DEFAULT,
  };
}

async function registraEsito(
  id: string,
  esito: { errore: string | null }
): Promise<void> {
  const client = getTursoClient();
  const ts = new Date().toISOString();
  await client.execute({
    sql: `UPDATE calendari_sorgente
          SET ultimo_sync = ?, ultimo_errore = ?, data_aggiornamento = ?
          WHERE id = ?`,
    args: [ts, esito.errore, ts, id],
  });
}

async function salvaSyncToken(id: string, token: string | null): Promise<void> {
  const client = getTursoClient();
  await client.execute({
    sql: "UPDATE calendari_sorgente SET sync_token = ? WHERE id = ?",
    args: [token || null, id],
  });
}

function messaggioBreve(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 500);
  return String(err).slice(0, 500);
}

async function scaricaFeed(url: string): Promise<string> {
  const res = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "text/calendar, text/plain;q=0.8, */*;q=0.5" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    throw new Error(`Il feed ha risposto ${res.status}.`);
  }
  const testo = await res.text();
  if (testo.length > MAX_BYTES_FEED) {
    throw new Error("Il feed è troppo grande (oltre 15 MB): import annullato.");
  }
  if (!/BEGIN:VCALENDAR/i.test(testo)) {
    throw new Error("La risposta non sembra un calendario iCal (manca BEGIN:VCALENDAR).");
  }
  return testo;
}

function daIcs(e: ReturnType<typeof parseIcs>[number]): EventoDaImportare {
  return {
    externalId: `${e.uid}#${e.inizio}`,
    icalUid: e.uid,
    titolo: e.titolo,
    descrizione: e.descrizione,
    luogo: e.luogo,
    dataInizio: e.inizio,
    dataScadenza: e.fine,
    tuttoIlGiorno: e.tuttoIlGiorno,
    inizioUtc: e.inizioUtc,
    fineUtc: e.fineUtc,
    stato: e.stato || "confirmed",
    serieId: e.serieId,
    etag: null,
  };
}

export function mappaEventoGoogle(
  e: EventoGoogleGrezzo,
  timeZone: string
): EventoDaImportare | null {
  if (!e.id || e.status === "cancelled") return null;
  const titolo = (e.summary ?? "").trim() || "(Senza titolo)";

  // Tutto il giorno: Google usa `date` (YYYY-MM-DD) e END ESCLUSIVA.
  if (e.start?.date) {
    const inizio = e.start.date;
    const fineEsclusiva = e.end?.date ?? inizio;
    const ultimo = menoGiorno(fineEsclusiva);
    return {
      externalId: e.id,
      icalUid: e.iCalUID ?? e.id,
      titolo,
      descrizione: e.description ?? null,
      luogo: e.location ?? null,
      dataInizio: `${inizio}T00:00`,
      dataScadenza: `${ultimo >= inizio ? ultimo : inizio}T23:59`,
      tuttoIlGiorno: true,
      inizioUtc: null,
      fineUtc: null,
      stato: e.status ?? "confirmed",
      serieId: e.recurringEventId ?? null,
      etag: e.etag ?? null,
    };
  }

  if (!e.start?.dateTime) return null;
  const inizioNaive = naiveInFuso(e.start.dateTime, timeZone);
  const fineNaive = e.end?.dateTime
    ? naiveInFuso(e.end.dateTime, timeZone)
    : inizioNaive;
  if (!inizioNaive || !fineNaive) return null;
  const inizioMs = Date.parse(e.start.dateTime);
  const fineMs = e.end?.dateTime ? Date.parse(e.end.dateTime) : inizioMs;

  return {
    externalId: e.id,
    icalUid: e.iCalUID ?? e.id,
    titolo,
    descrizione: e.description ?? null,
    luogo: e.location ?? null,
    dataInizio: inizioNaive,
    dataScadenza: fineNaive <= inizioNaive ? inizioNaive : fineNaive,
    tuttoIlGiorno: false,
    inizioUtc: Number.isFinite(inizioMs) ? new Date(inizioMs).toISOString() : null,
    fineUtc: Number.isFinite(fineMs) ? new Date(fineMs).toISOString() : null,
    stato: e.status ?? "confirmed",
    serieId: e.recurringEventId ?? null,
    etag: e.etag ?? null,
  };
}

// Statement di upsert riusato sia dallo snapshot sia dal delta.
function statementUpsert(
  sorgente: SorgenteImport,
  e: EventoDaImportare,
  batch: string,
  ts: string
): { sql: string; args: (string | number | null)[] } {
  return {
    sql: `INSERT INTO eventi_esterni (
            id, sorgente_id, external_event_id, ical_uid, titolo, descrizione,
            luogo, data_inizio, data_scadenza, tutto_il_giorno, timezone,
            inizio_utc, fine_utc, owner_operatore_id, stato, serie_id, etag,
            raw, sync_batch, data_creazione, data_aggiornamento
          ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT (sorgente_id, external_event_id) DO UPDATE SET
            ical_uid = excluded.ical_uid,
            titolo = excluded.titolo,
            descrizione = excluded.descrizione,
            luogo = excluded.luogo,
            data_inizio = excluded.data_inizio,
            data_scadenza = excluded.data_scadenza,
            tutto_il_giorno = excluded.tutto_il_giorno,
            timezone = excluded.timezone,
            inizio_utc = excluded.inizio_utc,
            fine_utc = excluded.fine_utc,
            owner_operatore_id = excluded.owner_operatore_id,
            stato = excluded.stato,
            serie_id = excluded.serie_id,
            etag = excluded.etag,
            raw = excluded.raw,
            sync_batch = excluded.sync_batch,
            data_aggiornamento = excluded.data_aggiornamento`,
    args: [
      crypto.randomUUID(),
      sorgente.id,
      e.externalId,
      e.icalUid,
      e.titolo.slice(0, 500),
      e.descrizione,
      e.luogo,
      e.dataInizio,
      e.dataScadenza,
      e.tuttoIlGiorno ? 1 : 0,
      sorgente.timezone,
      e.inizioUtc,
      e.fineUtc,
      sorgente.owner_operatore_id,
      e.stato || "confirmed",
      e.serieId,
      e.etag,
      JSON.stringify(e),
      batch,
      ts,
      ts,
    ],
  };
}

// Scrive uno snapshot: upsert di tutti gli eventi + rimozione di quelli della
// sorgente non visti in questo giro. Vale sia per ICS sia per il full Google.
async function scriviSnapshot(
  sorgente: SorgenteImport,
  eventi: EventoDaImportare[],
  batch: string,
  ts: string
): Promise<{ eventi: number; rimossi: number }> {
  const client = getTursoClient();
  const upserts = eventi.map((e) => statementUpsert(sorgente, e, batch, ts));

  for (let i = 0; i < upserts.length; i += 100) {
    await client.batch(upserts.slice(i, i + 100));
  }

  const eliminati = await client.execute({
    sql: `DELETE FROM eventi_esterni
          WHERE sorgente_id = ? AND (sync_batch IS NULL OR sync_batch <> ?)`,
    args: [sorgente.id, batch],
  });

  return { eventi: eventi.length, rimossi: eliminati.rowsAffected ?? 0 };
}

// Applica un delta Google: upsert degli eventi cambiati dentro la finestra,
// cancellazione di quelli rimossi alla fonte o usciti dalla finestra.
async function applicaDelta(
  sorgente: SorgenteImport,
  eventi: EventoDaImportare[],
  cancellati: string[],
  dal: string,
  al: string,
  batch: string,
  ts: string
): Promise<{ eventi: number; rimossi: number }> {
  const client = getTursoClient();
  const dentroFinestra = (e: EventoDaImportare): boolean =>
    e.dataScadenza >= dal && e.dataInizio <= al;

  const daSalvare = eventi.filter(dentroFinestra);
  const fuori = eventi.filter((e) => !dentroFinestra(e));
  const daRimuovere = Array.from(
    new Set([...cancellati, ...fuori.map((e) => e.externalId)])
  ).filter(Boolean);

  const upserts = daSalvare.map((e) => statementUpsert(sorgente, e, batch, ts));
  for (let i = 0; i < upserts.length; i += 100) {
    await client.batch(upserts.slice(i, i + 100));
  }

  let rimossi = 0;
  for (let i = 0; i < daRimuovere.length; i += 200) {
    const blocco = daRimuovere.slice(i, i + 200);
    const segnaposti = blocco.map(() => "?").join(",");
    const res = await client.execute({
      sql: `DELETE FROM eventi_esterni
            WHERE sorgente_id = ? AND external_event_id IN (${segnaposti})`,
      args: [sorgente.id, ...blocco],
    });
    rimossi += res.rowsAffected ?? 0;
  }

  return { eventi: daSalvare.length, rimossi };
}

function authGoogle(sorgente: SorgenteImport): AuthGoogle {
  if (sorgente.tipo === "google_oauth") {
    if (!sorgente.oauth_refresh_token_cifrato) {
      throw new Error(
        "Account Google non collegato: apri il pannello Calendari e premi «Collega Google»."
      );
    }
    return {
      tipo: "oauth",
      refreshToken: decifraSecret(sorgente.oauth_refresh_token_cifrato),
    };
  }
  if (!credenzialiGooglePresenti()) {
    throw new Error(
      "Credenziali Google mancanti (GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY)."
    );
  }
  return { tipo: "service_account", subject: sorgente.subject_email };
}

type Raccolta =
  | { modo: "snapshot"; eventi: EventoDaImportare[]; syncToken: string | null }
  | {
      modo: "delta";
      eventi: EventoDaImportare[];
      cancellati: string[];
      syncToken: string | null;
    };

async function eventiDaSorgente(sorgente: SorgenteImport): Promise<Raccolta> {
  if (sorgente.tipo === "ics") {
    if (!sorgente.feed_url_cifrato) throw new Error("URL del feed non configurato.");
    const url = decifraSecret(sorgente.feed_url_cifrato);
    const testo = await scaricaFeed(url);
    const { dal, al } = finestraImport(sorgente.timezone);
    const eventi = parseIcs(testo, { timezone: sorgente.timezone, dal, al }).map(daIcs);
    return { modo: "snapshot", eventi, syncToken: null };
  }

  if (sorgente.tipo === "google_service_account" || sorgente.tipo === "google_oauth") {
    const auth = authGoogle(sorgente);
    if (!sorgente.calendar_id) throw new Error("ID calendario Google non configurato.");

    // Delta se c'e' un syncToken: piu' economico. Se Google risponde 410 il
    // token e' scaduto (o la finestra e' cambiata) e si rifa' lo snapshot.
    if (sorgente.sync_token) {
      try {
        const delta = await scaricaEventiGoogle(sorgente.calendar_id, auth, {
          syncToken: sorgente.sync_token,
        });
        // Un master ricorrente modificato non e' espanso in delta: per non
        // lasciare istanze stantie si rifa' lo snapshot completo.
        const haMasterRicorrenti = delta.eventi.some(
          (e) => Array.isArray(e.recurrence) && e.recurrence.length > 0
        );
        if (!haMasterRicorrenti) {
          const cancellati = delta.eventi
            .filter((e) => e.status === "cancelled")
            .map((e) => e.id)
            .filter(Boolean);
          const eventi = delta.eventi
            .filter((e) => e.status !== "cancelled")
            .map((e) => mappaEventoGoogle(e, sorgente.timezone))
            .filter((e): e is EventoDaImportare => e !== null);
          return {
            modo: "delta",
            eventi,
            cancellati,
            syncToken: delta.syncToken ?? sorgente.sync_token,
          };
        }
      } catch (err) {
        if (!(err instanceof ErroreGoogleImport) || err.status !== 410) throw err;
        // Token non piu' valido: si azzera e si prosegue con lo snapshot.
        await salvaSyncToken(sorgente.id, null);
      }
    }

    const { timeMin, timeMax } = finestraImportUtc();
    const full = await scaricaEventiGoogle(sorgente.calendar_id, auth, { timeMin, timeMax });
    const eventi = full.eventi
      .map((e) => mappaEventoGoogle(e, sorgente.timezone))
      .filter((e): e is EventoDaImportare => e !== null);
    return { modo: "snapshot", eventi, syncToken: full.syncToken };
  }

  throw new Error(`Tipo di calendario "${sorgente.tipo}" non supportato per l'import.`);
}

export async function sincronizzaSorgente(id: string): Promise<EsitoImportSorgente> {
  const sorgente = await leggiSorgente(id);
  if (!sorgente) {
    return { sorgente_id: id, nome: id, eventi: 0, rimossi: 0, errore: "Calendario non trovato." };
  }

  try {
    const raccolta = await eventiDaSorgente(sorgente);
    const ts = new Date().toISOString();
    const batch = `${ts}-${Math.random().toString(36).slice(2, 8)}`;
    const { dal, al } = finestraImport(sorgente.timezone);

    const esito =
      raccolta.modo === "delta"
        ? await applicaDelta(
            sorgente,
            raccolta.eventi,
            raccolta.cancellati,
            dal,
            al,
            batch,
            ts
          )
        : await scriviSnapshot(sorgente, raccolta.eventi, batch, ts);

    if (raccolta.syncToken !== null) {
      try {
        await salvaSyncToken(sorgente.id, raccolta.syncToken);
      } catch {
        // Il token serve solo al sync incrementale: non far fallire l'import.
      }
    }

    await registraEsito(sorgente.id, { errore: null });
    return {
      sorgente_id: sorgente.id,
      nome: sorgente.nome,
      eventi: esito.eventi,
      rimossi: esito.rimossi,
      errore: null,
    };
  } catch (err) {
    const messaggio = messaggioBreve(err);
    try {
      await registraEsito(sorgente.id, { errore: messaggio });
    } catch {
      // Se anche il salvataggio dell'errore fallisce, l'errore originale e'
      // comunque quello da mostrare.
    }
    return {
      sorgente_id: sorgente.id,
      nome: sorgente.nome,
      eventi: 0,
      rimossi: 0,
      errore: messaggio,
    };
  }
}

export async function sincronizzaTutte(): Promise<EsitoImportSorgente[]> {
  const sorgenti = await caricaSorgenti();
  const esiti: EsitoImportSorgente[] = [];
  for (const s of sorgenti) {
    esiti.push(await sincronizzaSorgente(s.id));
  }
  return esiti;
}
