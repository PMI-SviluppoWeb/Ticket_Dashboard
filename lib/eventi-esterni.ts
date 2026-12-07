import "server-only";
import { db } from "./db";
import type { EventoCalendario } from "./types";

// ===========================================================================
// Lettura degli eventi importati dai calendari esterni, proiettati nella stessa
// forma di `EventoCalendario` usata dal calendario interno.
//
// Gli eventi esterni sono SEMPRE read-only: `tipo: "esterno"`, `readonly: true`.
// Non hanno progetto/cliente ne' etichette locali; gli id appartengono alla
// tabella eventi_esterni, quindi non possono collidere con le attivita'.
//
// Il filtro `cs.abilitato = 1` nasconde gli eventi di una sorgente disattivata
// senza cancellarli: riattivandola ricompaiono all'import successivo.
// ===========================================================================

interface RigaEventoEsterno {
  id: string;
  sorgente_id: string;
  titolo: string;
  descrizione: string | null;
  luogo: string | null;
  data_inizio: string;
  data_scadenza: string;
  tutto_il_giorno: number;
  owner_operatore_id: string | null;
  stato: string;
  sorgente_nome: string;
  sorgente_colore: string;
  sorgente_tipo: string;
  sorgente_direzione: string;
  owner_nome: string | null;
  data_creazione: string;
  data_aggiornamento: string;
}

export async function listEventiEsterni(opts: {
  dal: string;
  al: string;
  sorgente_id?: string;
}): Promise<EventoCalendario[]> {
  const where: string[] = [
    "e.data_scadenza >= @dal",
    "e.data_scadenza <= @al",
    "cs.abilitato = 1",
  ];
  const params: Record<string, string> = { dal: opts.dal, al: opts.al };
  if (opts.sorgente_id) {
    where.push("e.sorgente_id = @sorgente_id");
    params.sorgente_id = opts.sorgente_id;
  }

  const rows = await db
    .prepare(
      `SELECT e.id, e.sorgente_id, e.titolo, e.descrizione, e.luogo, e.data_inizio,
              e.data_scadenza, e.tutto_il_giorno, e.owner_operatore_id, e.stato,
              e.data_creazione, e.data_aggiornamento,
              cs.nome AS sorgente_nome, cs.colore AS sorgente_colore,
              cs.tipo AS sorgente_tipo, cs.direzione AS sorgente_direzione,
              o.nome AS owner_nome
       FROM eventi_esterni e
       JOIN calendari_sorgente cs ON cs.id = e.sorgente_id
       LEFT JOIN operatori o ON o.id = e.owner_operatore_id
       WHERE ${where.join(" AND ")}
       ORDER BY e.data_scadenza ASC`
    )
    .all(params);

  return (rows as unknown as RigaEventoEsterno[]).map((r): EventoCalendario => {
    const titoloSorgente = r.owner_nome
      ? `${r.sorgente_nome} — ${r.owner_nome}`
      : r.sorgente_nome;
    return {
      id: r.id,
      progetto_id: null,
      cliente_id: null,
      titolo: r.titolo,
      descrizione: r.descrizione,
      stato: "DA_FARE",
      priorita: "MEDIA",
      data_inizio: r.data_inizio,
      data_scadenza: r.data_scadenza,
      data_completamento: null,
      // L'assegnatario dell'evento esterno e' il proprietario del calendario:
      // cosi' il filtro "persona" del calendario funziona anche su di loro.
      assegnatario: r.owner_nome,
      persone: [],
      data_creazione: r.data_creazione,
      data_aggiornamento: r.data_aggiornamento,
      progetto_nome: null,
      progetto_codice: null,
      cliente_ragione_sociale: null,
      etichette: [],
      tipo: "esterno",
      sorgente_id: r.sorgente_id,
      sorgente_nome: r.sorgente_nome,
      sorgente_colore: r.sorgente_colore,
      owner: r.owner_nome,
      // Gli eventi esterni sono read-only per default. Sono modificabili solo
      // quelli di una sorgente Google impostata come "bidirezionale": gli ICS
      // restano sempre in sola lettura.
      readonly: !(r.sorgente_tipo !== "ics" && r.sorgente_direzione === "bidirezionale"),
      modificabile: r.sorgente_tipo !== "ics" && r.sorgente_direzione === "bidirezionale",
      luogo: r.luogo,
      tutto_il_giorno: Number(r.tutto_il_giorno) === 1,
    };
  });
}

// ---------------------------------------------------------------------------
// Scrittura (Fase 3): riga evento + sorgente, e aggiornamento locale.
// ---------------------------------------------------------------------------

export interface EventoEsternoConSorgente {
  id: string;
  sorgente_id: string;
  external_event_id: string;
  titolo: string;
  descrizione: string | null;
  luogo: string | null;
  data_inizio: string;
  data_scadenza: string;
  tutto_il_giorno: boolean;
  etag: string | null;
  sorgente_tipo: string;
  sorgente_direzione: string;
  sorgente_calendar_id: string | null;
  sorgente_subject_email: string | null;
  sorgente_oauth_token_cifrato: string | null;
  sorgente_timezone: string;
  sorgente_nome: string;
}

export async function getEventoEsternoConSorgente(
  id: string
): Promise<EventoEsternoConSorgente | null> {
  const row = await db
    .prepare(
      `SELECT e.id, e.sorgente_id, e.external_event_id, e.titolo, e.descrizione,
              e.luogo, e.data_inizio, e.data_scadenza, e.tutto_il_giorno, e.etag,
              cs.tipo AS sorgente_tipo, cs.direzione AS sorgente_direzione,
              cs.calendar_id AS sorgente_calendar_id,
              cs.subject_email AS sorgente_subject_email,
              cs.oauth_refresh_token_cifrato AS sorgente_oauth_token_cifrato,
              cs.timezone AS sorgente_timezone, cs.nome AS sorgente_nome
       FROM eventi_esterni e
       JOIN calendari_sorgente cs ON cs.id = e.sorgente_id
       WHERE e.id = @id`
    )
    .get({ id });
  if (!row) return null;
  const r = row as unknown as Record<string, unknown>;
  return {
    id: r.id as string,
    sorgente_id: r.sorgente_id as string,
    external_event_id: r.external_event_id as string,
    titolo: r.titolo as string,
    descrizione: (r.descrizione as string | null) ?? null,
    luogo: (r.luogo as string | null) ?? null,
    data_inizio: r.data_inizio as string,
    data_scadenza: r.data_scadenza as string,
    tutto_il_giorno: Number(r.tutto_il_giorno) === 1,
    etag: (r.etag as string | null) ?? null,
    sorgente_tipo: r.sorgente_tipo as string,
    sorgente_direzione: r.sorgente_direzione as string,
    sorgente_calendar_id: (r.sorgente_calendar_id as string | null) ?? null,
    sorgente_subject_email: (r.sorgente_subject_email as string | null) ?? null,
    sorgente_oauth_token_cifrato:
      (r.sorgente_oauth_token_cifrato as string | null) ?? null,
    sorgente_timezone: (r.sorgente_timezone as string) || "Europe/Rome",
    sorgente_nome: r.sorgente_nome as string,
  };
}

export async function aggiornaEventoEsternoLocale(
  id: string,
  patch: {
    titolo: string;
    descrizione: string | null;
    luogo: string | null;
    data_inizio: string;
    data_scadenza: string;
    etag: string | null;
  }
): Promise<void> {
  const ts = new Date().toISOString();
  await db
    .prepare(
      `UPDATE eventi_esterni
       SET titolo = @titolo, descrizione = @descrizione, luogo = @luogo,
           data_inizio = @data_inizio, data_scadenza = @data_scadenza,
           etag = @etag, data_aggiornamento = @ts
       WHERE id = @id`
    )
    .run({
      id,
      titolo: patch.titolo,
      descrizione: patch.descrizione,
      luogo: patch.luogo,
      data_inizio: patch.data_inizio,
      data_scadenza: patch.data_scadenza,
      etag: patch.etag,
      ts,
    });
}

export async function eliminaEventoEsternoLocale(id: string): Promise<void> {
  await db.prepare("DELETE FROM eventi_esterni WHERE id = @id").run({ id });
}
