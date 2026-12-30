import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { puoVedereCasella } from "@/lib/caselle";
import { richiediOperatore } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface EmailInboxRiga {
  id: string;
  message_id: string;
  from_email: string;
  from_nome: string | null;
  subject: string;
  body_preview: string | null;
  ticket_id: string | null;
  ticket_suggerito_id: string | null;
  numero_ticket: string | null;
  numero_ticket_suggerito: string | null;
  thread_root_id?: string | null;
  thread_count?: number;
  casella_id: string | null;
  casella_etichetta: string | null;
  casella_indirizzo: string | null;
  stato: string;
  stato_triage: string | null;
  esito_ai: string | null;
  confidenza: number | null;
  motivo: string | null;
  correzione_umana: string | null;
  data_creazione: string;
  gestita_il?: string | null;
  gestito_da?: string | null;
  ha_allegati?: boolean;
  inviata?: boolean;
  destinatario?: string | null;
}

export interface ConteggiCaselle {
  arrivo: number;
  da_verificare: number;
  ticket: number;
  gestite: number;
  ignorate: number;
  errori: number;
  inviati: number;
}

const IGNORATA_SQL = `(COALESCE(i.stato_triage, '') = 'ignora'
  OR (i.stato_triage IS NULL AND i.stato = 'ignorata'))`;
const TICKET_SQL = `(i.stato_triage = 'ticket'
  OR (i.stato_triage IS NULL AND i.stato = 'processata'))`;

// Posta in arrivo.
//
// Due modalita':
//  - legacy (?stato=da_verificare|processata|ignorata[&limit=...]): comportamento
//    storico usato da dashboard e notifiche (raggruppa i thread in Da verificare).
//  - client Posta (?cartella=arrivo|da_verificare|ticket|gestite|ignorate|errori|inviati):
//    una riga per email, paginazione, ricerca e contatori per cartella.
//
// L'admin vede tutto. Un operatore vede SOLO le email delle caselle assegnate
// (caselle_operatori): il filtro e' server-side.
export async function GET(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const isAdmin = auth.operatore.ruolo === "admin";
  const { searchParams } = new URL(request.url);
  const casellaId = searchParams.get("casella_id");

  if (casellaId && !(await puoVedereCasella(auth.operatore, casellaId))) {
    return NextResponse.json({ error: "Casella non accessibile." }, { status: 403 });
  }

  const cartella = searchParams.get("cartella");
  if (!cartella) {
    return listaStorica(searchParams, isAdmin, auth.operatore.id, casellaId);
  }

  try {
    const filtroQ = (searchParams.get("q") ?? "").trim();
    const pagina = Math.max(1, parseInt(searchParams.get("pagina") ?? "1", 10) || 1);
    const limit = Math.min(
      Math.max(1, parseInt(searchParams.get("limit") ?? "50", 10) || 50),
      200
    );
    const offset = (pagina - 1) * limit;

    const visInbox: string[] = [];
    const visUscita: string[] = [];
    const baseParams: Record<string, string | number> = {};
    if (!isAdmin) {
      visInbox.push(
        "i.casella_id IN (SELECT casella_id FROM caselle_operatori WHERE operatore_id = @operatore_id)"
      );
      visUscita.push(
        "u.casella_id IN (SELECT casella_id FROM caselle_operatori WHERE operatore_id = @operatore_id)"
      );
      baseParams.operatore_id = auth.operatore.id;
    }
    if (casellaId) {
      visInbox.push("i.casella_id = @casella_id");
      visUscita.push("u.casella_id = @casella_id");
      baseParams.casella_id = casellaId;
    }

    const whereBaseInbox = visInbox.length > 0 ? `WHERE ${visInbox.join(" AND ")}` : "";
    const whereBaseUscita = visUscita.length > 0 ? `WHERE ${visUscita.join(" AND ")}` : "";

    const condizioniCartella: Record<string, string> = {
      arrivo: `i.gestita_il IS NULL AND NOT ${IGNORATA_SQL}`,
      da_verificare: `i.stato_triage = 'da_verificare'`,
      ticket: TICKET_SQL,
      gestite: `i.gestita_il IS NOT NULL`,
      ignorate: IGNORATA_SQL,
      errori: `i.stato = 'errore'`,
    };

    const filtri: string[] = [];
    if (whereBaseInbox) filtri.push(whereBaseInbox.replace(/^WHERE\s+/, ""));
    if (cartella !== "inviati") {
      filtri.push(condizioniCartella[cartella] ?? condizioniCartella.arrivo);
    }
    const params: Record<string, string | number> = { ...baseParams, limit, offset };
    if (filtroQ) {
      if (cartella === "inviati") {
        filtri.push(
          "(u.destinatario LIKE @q OR u.oggetto LIKE @q OR COALESCE(u.corpo_testo, '') LIKE @q)"
        );
      } else {
        filtri.push(
          "(i.from_email LIKE @q OR COALESCE(i.from_nome, '') LIKE @q OR i.subject LIKE @q OR COALESCE(i.body_preview, '') LIKE @q OR COALESCE(i.body_text, '') LIKE @q)"
        );
      }
      params.q = `%${filtroQ}%`;
    }

    const listaSql =
      cartella === "inviati"
        ? `SELECT u.id, COALESCE(u.message_id, '') AS message_id,
                  COALESCE(c.indirizzo, '') AS from_email,
                  COALESCE(c.etichetta, 'Inviati') AS from_nome,
                  u.oggetto AS subject,
                  substr(COALESCE(u.corpo_testo, ''), 1, 300) AS body_preview,
                  u.ticket_id, NULL AS ticket_suggerito_id,
                  NULL AS numero_ticket, NULL AS numero_ticket_suggerito,
                  NULL AS thread_root_id,
                  u.casella_id, c.etichetta AS casella_etichetta,
                  c.indirizzo AS casella_indirizzo,
                  u.stato, 'inviata' AS stato_triage, NULL AS esito_ai,
                  NULL AS confidenza, NULL AS motivo, NULL AS correzione_umana,
                  u.data_creazione, NULL AS gestita_il, NULL AS gestito_da,
                  0 AS ha_allegati, 1 AS inviata, u.destinatario
           FROM email_uscita u
           LEFT JOIN caselle_email c ON c.id = u.casella_id
           ${filtri.length ? `WHERE ${filtri.join(" AND ")}` : ""}
           ORDER BY u.data_creazione DESC, u.rowid DESC
           LIMIT @limit OFFSET @offset`
        : `SELECT i.id, i.message_id, i.from_email, i.from_nome, i.subject, i.body_preview,
                  i.ticket_id, i.ticket_suggerito_id, i.thread_root_id,
                  t.numero AS numero_ticket, ts.numero AS numero_ticket_suggerito,
                  i.casella_id, c.etichetta AS casella_etichetta, c.indirizzo AS casella_indirizzo,
                  i.stato, i.stato_triage, i.esito_ai, i.confidenza, i.motivo,
                  i.correzione_umana, i.data_creazione, i.gestita_il, i.gestito_da,
                  EXISTS (
                    SELECT 1 FROM allegati_inbox a WHERE a.message_id = i.message_id
                  ) AS ha_allegati,
                  0 AS inviata, NULL AS destinatario
           FROM email_inbox i
           LEFT JOIN tickets t ON t.id = i.ticket_id
           LEFT JOIN tickets ts ON ts.id = i.ticket_suggerito_id
           LEFT JOIN caselle_email c ON c.id = i.casella_id
           ${filtri.length ? `WHERE ${filtri.join(" AND ")}` : ""}
           ORDER BY i.data_creazione DESC, i.rowid DESC
           LIMIT @limit OFFSET @offset`;

    const conteggiSql = `SELECT
        COALESCE(SUM(CASE WHEN i.gestita_il IS NULL AND NOT ${IGNORATA_SQL} THEN 1 ELSE 0 END), 0) AS arrivo,
        COALESCE(SUM(CASE WHEN i.stato_triage = 'da_verificare' THEN 1 ELSE 0 END), 0) AS da_verificare,
        COALESCE(SUM(CASE WHEN ${TICKET_SQL} THEN 1 ELSE 0 END), 0) AS ticket,
        COALESCE(SUM(CASE WHEN i.gestita_il IS NOT NULL THEN 1 ELSE 0 END), 0) AS gestite,
        COALESCE(SUM(CASE WHEN ${IGNORATA_SQL} THEN 1 ELSE 0 END), 0) AS ignorate,
        COALESCE(SUM(CASE WHEN i.stato = 'errore' THEN 1 ELSE 0 END), 0) AS errori,
        0 AS inviati
      FROM email_inbox i
      ${whereBaseInbox}`;

    const inviatiCountSql = `SELECT COUNT(*) AS n FROM email_uscita u ${whereBaseUscita}`;

    const [righeLista, righeConteggi, righeInviatiCount] = await db.batchRead([
      { sql: listaSql, params },
      { sql: conteggiSql, params: baseParams },
      { sql: inviatiCountSql, params: baseParams },
    ]);

    const lista = (righeLista as unknown as EmailInboxRiga[]).map((r) => ({
      ...r,
      ha_allegati: Boolean(r.ha_allegati),
      inviata: Boolean(r.inviata),
      thread_root_id: r.thread_root_id ?? null,
      thread_count: 1,
    }));

    const c = (righeConteggi[0] ?? {}) as Record<string, unknown>;
    const conteggi: ConteggiCaselle = {
      arrivo: Number(c.arrivo ?? 0),
      da_verificare: Number(c.da_verificare ?? 0),
      ticket: Number(c.ticket ?? 0),
      gestite: Number(c.gestite ?? 0),
      ignorate: Number(c.ignorate ?? 0),
      errori: Number(c.errori ?? 0),
      inviati: Number(righeInviatiCount[0]?.n ?? 0),
    };

    return NextResponse.json(
      {
        inbox: lista,
        totale:
          cartella in conteggi
            ? conteggi[cartella as keyof ConteggiCaselle]
            : conteggi.arrivo,
        pagina,
        paginaSize: limit,
        cartella,
        conteggi,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/inbox", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

async function listaStorica(
  searchParams: URLSearchParams,
  isAdmin: boolean,
  operatoreId: string,
  casellaId: string | null
): Promise<NextResponse> {
  const filtro = searchParams.get("stato") ?? "";
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "100", 10) || 100, 500);

  const condizioni: string[] = [];
  const params: Record<string, string | number> = { limit };

  if (!isAdmin) {
    condizioni.push(
      `i.casella_id IN (SELECT casella_id FROM caselle_operatori WHERE operatore_id = @operatore_id)`
    );
    params.operatore_id = operatoreId;
  }
  if (casellaId) {
    condizioni.push("i.casella_id = @casella_id");
    params.casella_id = casellaId;
  }

  if (filtro === "da_verificare") {
    condizioni.push("i.stato_triage = 'da_verificare'");
  } else if (filtro === "processata") {
    condizioni.push(TICKET_SQL);
  } else if (filtro === "ignorata") {
    condizioni.push(IGNORATA_SQL);
  } else if (filtro === "errore") {
    condizioni.push("i.stato = 'errore'");
  }

  try {
    const rows = await db
      .prepare(
        `SELECT i.id, i.message_id, i.from_email, i.from_nome, i.subject, i.body_preview,
                i.ticket_id, i.ticket_suggerito_id, i.thread_root_id, t.numero AS numero_ticket,
                ts.numero AS numero_ticket_suggerito, i.casella_id,
                c.etichetta AS casella_etichetta, c.indirizzo AS casella_indirizzo,
                i.stato, i.stato_triage, i.esito_ai, i.confidenza, i.motivo,
                i.correzione_umana, i.data_creazione, i.gestita_il, i.gestito_da
         FROM email_inbox i
         LEFT JOIN tickets t ON t.id = i.ticket_id
         LEFT JOIN tickets ts ON ts.id = i.ticket_suggerito_id
         LEFT JOIN caselle_email c ON c.id = i.casella_id
         ${condizioni.length ? `WHERE ${condizioni.join(" AND ")}` : ""}
         ORDER BY i.data_creazione DESC
         LIMIT @limit`
      )
      .all(params);
    const lista = rows as unknown as EmailInboxRiga[];

    const risultato =
      filtro === "da_verificare"
        ? raggruppaPerThread(lista)
        : lista.map((r) => ({
            ...r,
            thread_root_id: r.thread_root_id ?? r.message_id,
            thread_count: 1,
          }));

    return NextResponse.json({ inbox: risultato }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    console.error("GET /api/inbox", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

function raggruppaPerThread(righe: EmailInboxRiga[]): EmailInboxRiga[] {
  const gruppi = new Map<string, EmailInboxRiga[]>();
  for (const riga of righe) {
    const chiave = riga.thread_root_id || riga.message_id;
    const lista = gruppi.get(chiave);
    if (lista) lista.push(riga);
    else gruppi.set(chiave, [riga]);
  }

  const out: EmailInboxRiga[] = [];
  for (const [chiave, messaggi] of Array.from(gruppi.entries())) {
    // Le righe arrivano ordinate per data DESC: la prima e' la piu' recente.
    const recente = messaggi[0];
    const conSuggerito = messaggi.find((m) => m.ticket_suggerito_id);
    out.push({
      ...recente,
      thread_root_id: chiave,
      thread_count: messaggi.length,
      ticket_suggerito_id: conSuggerito?.ticket_suggerito_id ?? null,
      numero_ticket_suggerito: conSuggerito?.numero_ticket_suggerito ?? null,
      stato_triage: "da_verificare",
      motivo: messaggi.length > 1
        ? `Thread di ${messaggi.length} messaggi: ${recente.motivo ?? "in attesa di verifica"}`
        : recente.motivo,
    });
  }
  out.sort((a, b) => String(b.data_creazione).localeCompare(String(a.data_creazione)));
  return out;
}
