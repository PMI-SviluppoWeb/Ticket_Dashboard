import "server-only";
import { randomBytes } from "crypto";
import { db } from "./db";
import type {
  Priorita,
  StatoTicket,
  TrackingEvento,
  TrackingPubblico,
} from "./types";

// Tracciamento pubblico del ticket.
//
// Ogni ticket ha un token casuale (tracking_token) che diventa il link
// inviato al cliente nelle email: /traccia/<token>. Il token e' una
// capability: chi lo possiede vede la scheda pubblica del ticket, quindi
// trattarlo come un segreto (mai esporlo nelle API operatore o nei log).
// La colonna non compare in ROW_FIELDS: solo questo modulo la legge.

function baseUrl(): string {
  return (process.env.APP_BASE_URL ?? "").replace(/\/+$/, "");
}

export function linkTracking(token: string): string {
  return `${baseUrl()}/traccia/${encodeURIComponent(token)}`;
}

// Restituisce il token del ticket, creandolo alla prima richiesta. La UPDATE
// condizionale rende la creazione idempotente anche con invii concorrenti: il
// primo token scritto vince e viene riletto, cosi' tutte le email puntano allo
// stesso link.
export async function assicuraTokenTracking(
  ticketId: string
): Promise<string | null> {
  const riga = await db
    .prepare("SELECT tracking_token FROM tickets WHERE id = ?")
    .get(ticketId);
  if (!riga) return null;

  const esistente = riga.tracking_token;
  if (typeof esistente === "string" && esistente) return esistente;

  const token = randomBytes(32).toString("hex");
  await db
    .prepare(
      `UPDATE tickets SET tracking_token = @token
       WHERE id = @id AND (tracking_token IS NULL OR tracking_token = '')`
    )
    .run({ token, id: ticketId });

  const dopo = await db
    .prepare("SELECT tracking_token FROM tickets WHERE id = ?")
    .get(ticketId);
  const finale = dopo?.tracking_token;
  return typeof finale === "string" && finale ? finale : null;
}

export async function linkTrackingTicket(
  ticketId: string
): Promise<string | null> {
  const token = await assicuraTokenTracking(ticketId);
  return token ? linkTracking(token) : null;
}

interface RigaTracking {
  id: string;
  numero: string;
  cliente: string;
  modulo_software: string;
  sommario_problema: string;
  descrizione_dettagliata: string;
  priorita: Priorita;
  stato: StatoTicket;
  operatore: string | null;
  creato_il: string | null;
  data_creazione: string;
  aggiornato_il: string | null;
  data_aggiornamento: string;
  preso_in_carico_il: string | null;
  chiuso_il: string | null;
  data_chiusura: string | null;
}

interface NotaTracking {
  titolo: string;
  soluzione: string;
  data_creazione: string;
}

interface StoricoTracking {
  da_stato: string | null;
  a_stato: string;
  operatore: string | null;
  data: string;
}

const SELECT_TRACKING = `
  id, numero, cliente, modulo_software, sommario_problema, descrizione_dettagliata,
  priorita, stato, operatore, creato_il, data_creazione, aggiornato_il,
  data_aggiornamento, preso_in_carico_il, chiuso_il, data_chiusura
`;

// Le date del dominio convivono in due formati: ISO (colonne strutturate) e
// "gg/mm/aaaa, hh:mm" (colonne storiche). Il sort della timeline deve
// funzionare con entrambi.
function aMs(valore?: string | null): number {
  if (!valore) return 0;
  const iso = Date.parse(valore);
  if (Number.isFinite(iso)) return iso;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(\d{1,2}):(\d{2}))?/.exec(valore);
  if (!m) return 0;
  const [, giorno, mese, anno, ora = "0", minuto = "0"] = m;
  return new Date(
    Number(anno),
    Number(mese) - 1,
    Number(giorno),
    Number(ora),
    Number(minuto)
  ).getTime();
}

const TITOLI_STATO: Record<string, string> = {
  IN_CORSO: "Ticket preso in carico",
  RISOLTO: "Ticket risolto",
  CHIUSO: "Ticket chiuso",
  NUOVO: "Ticket riaperto",
};

export async function getTrackingDaToken(
  token: string
): Promise<TrackingPubblico | null> {
  if (!token || token.length < 16) return null;

  const riga = (await db
    .prepare(
      `SELECT ${SELECT_TRACKING} FROM tickets
       WHERE tracking_token = ? AND eliminato_il IS NULL`
    )
    .get(token)) as unknown as RigaTracking | undefined;
  if (!riga) return null;

  const [note, storico] = await db.batchRead([
    {
      sql: `SELECT titolo, soluzione, data_creazione FROM technical_notes
            WHERE ticket_id = ? ORDER BY data_creazione ASC`,
      params: [riga.id],
    },
    {
      sql: `SELECT da_stato, a_stato, operatore, data FROM tickets_storico_stati
            WHERE ticket_id = ? ORDER BY data ASC`,
      params: [riga.id],
    },
  ]);

  const eventi: TrackingEvento[] = [];

  eventi.push({
    data: riga.creato_il ?? riga.data_creazione,
    titolo: "Ticket aperto",
    dettaglio: null,
    tipo: "creazione",
  });

  // Transizioni reali dallo storico. La riga di creazione (da_stato NULL) e'
  // gia' coperta sopra.
  const risolto = (storico as unknown as StoricoTracking[]).find(
    (s) => s.a_stato === "RISOLTO"
  );
  for (const s of storico as unknown as StoricoTracking[]) {
    if (!s.da_stato) continue;
    const titolo = TITOLI_STATO[s.a_stato];
    if (!titolo) continue;
    eventi.push({
      data: s.data,
      titolo,
      dettaglio: s.operatore || null,
      tipo:
        s.a_stato === "IN_CORSO"
          ? "presa"
          : s.a_stato === "RISOLTO"
            ? "risoluzione"
            : s.a_stato === "CHIUSO"
              ? "chiusura"
              : "riapertura",
    });
  }

  // Ticket storici o percorsi senza storico: usa le date strutturate.
  if (riga.preso_in_carico_il && !eventi.some((e) => e.tipo === "presa")) {
    eventi.push({
      data: riga.preso_in_carico_il,
      titolo: "Ticket preso in carico",
      dettaglio: riga.operatore,
      tipo: "presa",
    });
  }
  if (
    (riga.chiuso_il || riga.data_chiusura) &&
    !eventi.some((e) => e.tipo === "chiusura")
  ) {
    eventi.push({
      data: riga.chiuso_il ?? riga.data_chiusura ?? "",
      titolo: "Ticket chiuso",
      dettaglio: null,
      tipo: "chiusura",
    });
  }

  for (const n of note as unknown as NotaTracking[]) {
    eventi.push({
      data: n.data_creazione,
      titolo: n.titolo,
      dettaglio: n.soluzione?.trim() ? n.soluzione : null,
      tipo: "nota",
    });
  }

  // Timeline dal piu' vecchio al piu' recente. A parita' di istante si tiene
  // l'ordine di inserimento (stabile).
  eventi.sort((a, b) => aMs(a.data) - aMs(b.data));

  return {
    numero: riga.numero,
    cliente: riga.cliente,
    modulo_software: riga.modulo_software,
    sommario: riga.sommario_problema,
    descrizione: riga.descrizione_dettagliata,
    priorita: riga.priorita,
    stato: riga.stato,
    creato_il: riga.creato_il ?? riga.data_creazione,
    aggiornato_il: riga.aggiornato_il ?? riga.data_aggiornamento,
    preso_in_carico_il: riga.preso_in_carico_il,
    risolto_il: risolto?.data ?? null,
    chiuso_il: riga.chiuso_il ?? riga.data_chiusura,
    eventi,
  };
}
