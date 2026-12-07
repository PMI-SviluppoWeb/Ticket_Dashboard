import "server-only";
import { db } from "./db";
import { cifraSecret, decifraSecret, encryptionKeyConfigurata } from "./cifratura";
import type {
  CalendarioSorgente,
  CalendarioSorgenteInput,
  DirezioneSorgente,
  TipoSorgenteCalendario,
} from "./types";

// ===========================================================================
// CRUD dei calendari esterni collegati.
//
// Tipi supportati:
//  - "ics": feed iCal, URL segreto cifrato in `feed_url_cifrato`;
//  - "google_service_account": Google Calendar API, con il service account
//    esistente. Se `subject_email` e' valorizzato si usa la domain-wide
//    delegation (Workspace); altrimenti si legge un calendario condiviso con il
//    service account.
//
// "google_oauth" (consenso per-operatore sugli account personali) resta il
// prossimo ramo: il tipo e' censito ma non ancora selezionabile.
//
// L'URL del feed e' una CREDENZIALE e non esce MAI dalle API. Le sorgenti NON
// sono attivita': gli eventi importati stanno in `eventi_esterni` e non entrano
// nella sync Google in uscita.
// ===========================================================================

const TIPI: TipoSorgenteCalendario[] = ["ics", "google_service_account", "google_oauth"];
const DIREZIONI: DirezioneSorgente[] = ["import", "export", "bidirezionale"];
const TIPI_SUPPORTATI: TipoSorgenteCalendario[] = [
  "ics",
  "google_service_account",
  "google_oauth",
];
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function nowISO(): string {
  return new Date().toISOString();
}

function rowToSorgente(row: Record<string, unknown>): CalendarioSorgente {
  return {
    id: row.id as string,
    nome: row.nome as string,
    tipo: row.tipo as TipoSorgenteCalendario,
    calendar_id: (row.calendar_id as string | null) ?? null,
    subject_email: (row.subject_email as string | null) ?? null,
    owner_operatore_id: (row.owner_operatore_id as string | null) ?? null,
    owner_nome: (row.owner_nome as string | null) ?? null,
    colore: (row.colore as string) ?? "#6B7280",
    direzione: row.direzione as DirezioneSorgente,
    abilitato: Number(row.abilitato) === 1,
    timezone: (row.timezone as string) ?? "Europe/Rome",
    ultimo_sync: (row.ultimo_sync as string | null) ?? null,
    ultimo_errore: (row.ultimo_errore as string | null) ?? null,
    ha_feed: Boolean(row.feed_url_cifrato),
    ha_oauth: Boolean(row.oauth_refresh_token_cifrato),
    data_creazione: row.data_creazione as string,
    data_aggiornamento: row.data_aggiornamento as string,
  };
}

const SELECT_SORGENTE = `
  SELECT cs.id, cs.nome, cs.tipo, cs.calendar_id, cs.subject_email,
         cs.owner_operatore_id,
         cs.colore, cs.direzione, cs.abilitato, cs.timezone, cs.ultimo_sync,
         cs.ultimo_errore, cs.feed_url_cifrato, cs.oauth_refresh_token_cifrato,
         cs.data_creazione, cs.data_aggiornamento, o.nome AS owner_nome
  FROM calendari_sorgente cs
  LEFT JOIN operatori o ON o.id = cs.owner_operatore_id
`;

export async function listSorgenti(): Promise<CalendarioSorgente[]> {
  const rows = await db
    .prepare(`${SELECT_SORGENTE} ORDER BY cs.nome ASC`)
    .all();
  return (rows as unknown as Record<string, unknown>[]).map(rowToSorgente);
}

export async function getSorgente(id: string): Promise<CalendarioSorgente | null> {
  const row = await db.prepare(`${SELECT_SORGENTE} WHERE cs.id = @id`).get({ id });
  return row ? rowToSorgente(row as unknown as Record<string, unknown>) : null;
}

export interface SorgenteConFeed {
  sorgente: CalendarioSorgente;
  feedUrl: string;
}

// Solo l'import la usa: decifra l'URL al momento del fetch.
export async function getSorgenteConFeed(id: string): Promise<SorgenteConFeed | null> {
  const row = await db
    .prepare(`${SELECT_SORGENTE} WHERE cs.id = @id`)
    .get({ id });
  if (!row) return null;
  const r = row as unknown as Record<string, unknown>;
  const cifrato = r.feed_url_cifrato as string | null;
  if (!cifrato) return null;
  return { sorgente: rowToSorgente(r), feedUrl: decifraSecret(cifrato) };
}

function validaUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function colore(valore: string | undefined): string {
  const v = (valore ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : "#6B7280";
}

export class ErroreSorgente extends Error {
  status: number;
  constructor(messaggio: string, status = 400) {
    super(messaggio);
    this.name = "ErroreSorgente";
    this.status = status;
  }
}

export async function creaSorgente(input: CalendarioSorgenteInput): Promise<CalendarioSorgente> {
  const nome = (input.nome ?? "").trim();
  if (!nome) throw new ErroreSorgente("Il nome del calendario è obbligatorio.");
  if (nome.length > 120) throw new ErroreSorgente("Nome troppo lungo (max 120).");

  const tipo = TIPI.includes(input.tipo as TipoSorgenteCalendario)
    ? (input.tipo as TipoSorgenteCalendario)
    : "ics";
  const direzione = DIREZIONI.includes(input.direzione as DirezioneSorgente)
    ? (input.direzione as DirezioneSorgente)
    : "import";

  if (!TIPI_SUPPORTATI.includes(tipo)) {
    throw new ErroreSorgente(
      `Il tipo "${tipo}" non è ancora supportato. Usa un feed ICS o un service account Google.`
    );
  }

  const calendarId = (input.calendar_id ?? "").trim() || null;
  const subjectEmail = (input.subject_email ?? "").trim() || null;
  if (tipo !== "ics" && !calendarId) {
    throw new ErroreSorgente(
      "Per un calendario Google serve l'ID del calendario (es. \"primary\" o l'email del calendario)."
    );
  }
  if (subjectEmail && !RE_EMAIL.test(subjectEmail)) {
    throw new ErroreSorgente("L'email dell'utente da impersonare non è valida.");
  }

  let feedCifrato: string | null = null;
  if (input.feed_url !== undefined && input.feed_url !== null && String(input.feed_url).trim() !== "") {
    const url = String(input.feed_url).trim();
    if (!validaUrl(url)) throw new ErroreSorgente("URL del feed non valido (http/https).");
    if (!encryptionKeyConfigurata()) {
      throw new ErroreSorgente(
        "ENCRYPTION_KEY non configurata: impossibile salvare l'URL segreto del feed.",
        503
      );
    }
    feedCifrato = cifraSecret(url);
  }

  const id = crypto.randomUUID();
  const ts = nowISO();
  await db
    .prepare(
      `INSERT INTO calendari_sorgente (
         id, nome, tipo, feed_url_cifrato, calendar_id, subject_email, sync_token,
         owner_operatore_id, colore, direzione, abilitato, timezone,
         ultimo_sync, ultimo_errore, data_creazione, data_aggiornamento
       ) VALUES (
         @id, @nome, @tipo, @feed, @calendar_id, @subject_email, NULL,
         @owner, @colore, @direzione, @abilitato, @timezone,
         NULL, NULL, @ts, @ts
       )`
    )
    .run({
      id,
      nome,
      tipo,
      feed: feedCifrato,
      calendar_id: calendarId,
      subject_email: subjectEmail,
      owner: input.owner_operatore_id || null,
      colore: colore(input.colore),
      direzione,
      abilitato: input.abilitato === false ? 0 : 1,
      timezone: (input.timezone ?? "").trim() || "Europe/Rome",
      ts,
    });

  const creato = await getSorgente(id);
  if (!creato) throw new ErroreSorgente("Creazione del calendario non riuscita.", 500);
  return creato;
}

export async function aggiornaSorgente(
  id: string,
  patch: Partial<CalendarioSorgenteInput>
): Promise<CalendarioSorgente | null> {
  const corrente = await getSorgente(id);
  if (!corrente) return null;

  const sets: string[] = [];
  const params: Record<string, string | number | null> = { id };

  if (patch.nome !== undefined) {
    const nome = patch.nome.trim();
    if (!nome) throw new ErroreSorgente("Il nome del calendario è obbligatorio.");
    sets.push("nome = @nome");
    params.nome = nome;
  }
  if (patch.tipo !== undefined) {
    if (!TIPI.includes(patch.tipo)) throw new ErroreSorgente("Tipo calendario non valido.");
    if (!TIPI_SUPPORTATI.includes(patch.tipo)) {
      throw new ErroreSorgente(
        `Il tipo "${patch.tipo}" non è ancora supportato. Usa un feed ICS o un service account Google.`
      );
    }
    sets.push("tipo = @tipo");
    params.tipo = patch.tipo;
  }
  if (patch.direzione !== undefined) {
    if (!DIREZIONI.includes(patch.direzione)) throw new ErroreSorgente("Direzione non valida.");
    sets.push("direzione = @direzione");
    params.direzione = patch.direzione;
  }
  if (patch.calendar_id !== undefined) {
    sets.push("calendar_id = @calendar_id");
    params.calendar_id = (patch.calendar_id ?? "").trim() || null;
  }
  if (patch.subject_email !== undefined) {
    const subject = (patch.subject_email ?? "").trim();
    if (subject && !RE_EMAIL.test(subject)) {
      throw new ErroreSorgente("L'email dell'utente da impersonare non è valida.");
    }
    sets.push("subject_email = @subject_email");
    params.subject_email = subject || null;
  }
  if (patch.owner_operatore_id !== undefined) {
    sets.push("owner_operatore_id = @owner");
    params.owner = patch.owner_operatore_id || null;
  }
  if (patch.colore !== undefined) {
    sets.push("colore = @colore");
    params.colore = colore(patch.colore);
  }
  if (patch.abilitato !== undefined) {
    sets.push("abilitato = @abilitato");
    params.abilitato = patch.abilitato ? 1 : 0;
  }
  if (patch.timezone !== undefined) {
    sets.push("timezone = @timezone");
    params.timezone = (patch.timezone ?? "").trim() || "Europe/Rome";
  }
  if (patch.feed_url !== undefined) {
    const url = (patch.feed_url ?? "").trim();
    if (url === "") {
      sets.push("feed_url_cifrato = NULL");
    } else {
      if (!validaUrl(url)) throw new ErroreSorgente("URL del feed non valido (http/https).");
      if (!encryptionKeyConfigurata()) {
        throw new ErroreSorgente(
          "ENCRYPTION_KEY non configurata: impossibile salvare l'URL segreto del feed.",
          503
        );
      }
      sets.push("feed_url_cifrato = @feed");
      params.feed = cifraSecret(url);
    }
  }

  if (sets.length === 0) return corrente;
  sets.push("data_aggiornamento = @ts");
  params.ts = nowISO();

  await db.prepare(`UPDATE calendari_sorgente SET ${sets.join(", ")} WHERE id = @id`).run(params);
  return getSorgente(id);
}

export async function eliminaSorgente(id: string): Promise<boolean> {
  const risultati = await db.batch([
    { sql: "DELETE FROM eventi_esterni WHERE sorgente_id = ?", params: [id] },
    { sql: "DELETE FROM calendari_sorgente WHERE id = ?", params: [id] },
  ]);
  return (risultati[1]?.changes ?? 0) > 0;
}

// Salva il refresh token OAuth di una sorgente (esito del consenso Google).
// Il token e' una credenziale: si cifra subito e non viene mai restituito.
export async function salvaOauthRefreshToken(id: string, refreshToken: string): Promise<void> {
  if (!refreshToken) throw new ErroreSorgente("Refresh token OAuth mancante.");
  if (!encryptionKeyConfigurata()) {
    throw new ErroreSorgente(
      "ENCRYPTION_KEY non configurata: impossibile salvare il token OAuth.",
      503
    );
  }
  const ts = nowISO();
  await db
    .prepare(
      `UPDATE calendari_sorgente
       SET oauth_refresh_token_cifrato = @token, data_aggiornamento = @ts
       WHERE id = @id`
    )
    .run({ id, token: cifraSecret(refreshToken), ts });
}

export async function registraEsitoSorgente(
  id: string,
  esito: { errore: string | null }
): Promise<void> {
  const ts = nowISO();
  await db
    .prepare(
      `UPDATE calendari_sorgente
       SET ultimo_sync = @ts, ultimo_errore = @errore, data_aggiornamento = @ts
       WHERE id = @id`
    )
    .run({ id, ts, errore: esito.errore });
}
