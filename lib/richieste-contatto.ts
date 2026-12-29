import { db } from "./db";
import { statoRichiestaContattoValido } from "./richieste-contatto-core";
import type {
  ConteggiRichiesteContatto,
  RichiestaContatto,
  StatoRichiestaContatto,
} from "./types";

type Riga = Record<string, unknown>;

const SELEZIONE = `
  SELECT r.id, r.canale, r.telefono, r.nome, r.messaggio, r.origine, r.riferimento,
         r.stato, r.gestito_da, r.gestito_il, r.cliente_id, r.ticket_id,
         r.ticket_origine_id, r.creato_il, r.aggiornato_il,
         o.nome AS gestito_da_nome, c.ragione_sociale AS cliente_nome,
         c.arca_cd_cf AS cliente_arca_cd_cf
  FROM richieste_contatto r
  LEFT JOIN operatori o ON o.id = r.gestito_da
  LEFT JOIN clienti c ON c.id = r.cliente_id
`;

function testo(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function mappaRiga(r: Riga): RichiestaContatto {
  return {
    id: String(r.id),
    canale: String(r.canale ?? "telefono"),
    telefono: testo(r.telefono),
    nome: testo(r.nome),
    messaggio: testo(r.messaggio),
    origine: String(r.origine ?? ""),
    riferimento: testo(r.riferimento),
    stato: (r.stato === "GESTITA" ? "GESTITA" : "DA_GESTIRE") as StatoRichiestaContatto,
    gestito_da: testo(r.gestito_da),
    gestito_da_nome: testo(r.gestito_da_nome),
    gestito_il: testo(r.gestito_il),
    cliente_id: testo(r.cliente_id),
    cliente_nome: testo(r.cliente_nome),
    cliente_arca_cd_cf: testo(r.cliente_arca_cd_cf),
    ticket_id: testo(r.ticket_id),
    ticket_origine_id: testo(r.ticket_origine_id),
    creato_il: String(r.creato_il ?? ""),
    aggiornato_il: String(r.aggiornato_il ?? ""),
  };
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export interface FiltriRichiesteContatto {
  stato?: StatoRichiestaContatto;
  limit?: number;
  offset?: number;
}

export async function listRichiesteContatto(
  opts: FiltriRichiesteContatto = {}
): Promise<{
  richieste: RichiestaContatto[];
  totale: number;
  conteggi: ConteggiRichiesteContatto;
}> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const filtro = opts.stato ? "WHERE r.stato = @stato" : "";
  const paramsFiltro: Record<string, string | number> = {
    limit,
    offset,
  };
  if (opts.stato) paramsFiltro.stato = opts.stato;

  const [righe, totaleRighe, conteggiRighe] = await db.batchRead([
    {
      sql: `${SELEZIONE}
            ${filtro}
            ORDER BY r.creato_il DESC
            LIMIT @limit OFFSET @offset`,
      params: paramsFiltro,
    },
    {
      sql: `SELECT COUNT(*) AS n FROM richieste_contatto r ${filtro}`,
      params: opts.stato ? { stato: opts.stato } : undefined,
    },
    {
      sql: `SELECT stato, COUNT(*) AS n
            FROM richieste_contatto
            GROUP BY stato`,
    },
  ]);

  const conteggi: ConteggiRichiesteContatto = { da_gestire: 0, gestite: 0 };
  for (const r of conteggiRighe) {
    if (r.stato === "GESTITA") conteggi.gestite = num(r.n);
    else if (r.stato === "DA_GESTIRE") conteggi.da_gestire = num(r.n);
  }

  return {
    richieste: righe.map(mappaRiga),
    totale: num(totaleRighe[0]?.n),
    conteggi,
  };
}

export async function getRichiestaContatto(id: string): Promise<RichiestaContatto | null> {
  const riga = await db
    .prepare(`${SELEZIONE} WHERE r.id = @id`)
    .get({ id });
  return riga ? mappaRiga(riga) : null;
}

export async function aggiornaStatoRichiestaContatto(
  id: string,
  stato: StatoRichiestaContatto,
  operatoreId: string
): Promise<RichiestaContatto | null> {
  if (!statoRichiestaContattoValido(stato)) return null;
  const adesso = new Date().toISOString();
  const esito = await db
    .prepare(
      `UPDATE richieste_contatto
       SET stato = @stato,
           gestito_da = CASE WHEN @stato = 'GESTITA' THEN @operatore_id ELSE NULL END,
           gestito_il = CASE WHEN @stato = 'GESTITA' THEN @adesso ELSE NULL END,
           aggiornato_il = @adesso
       WHERE id = @id`
    )
    .run({ id, stato, operatore_id: operatoreId, adesso });
  if (esito.changes === 0) return null;
  return getRichiestaContatto(id);
}

export async function aggiornaClienteRichiestaContatto(
  id: string,
  clienteId: string
): Promise<RichiestaContatto | null> {
  const adesso = new Date().toISOString();
  const esito = await db
    .prepare(
      `UPDATE richieste_contatto
       SET cliente_id = @cliente_id, aggiornato_il = @adesso
       WHERE id = @id`
    )
    .run({ id, cliente_id: clienteId, adesso });
  if (esito.changes === 0) return null;
  return getRichiestaContatto(id);
}

export async function contaRichiesteContattoDaGestire(): Promise<number> {
  const riga = await db
    .prepare(`SELECT COUNT(*) AS n FROM richieste_contatto WHERE stato = 'DA_GESTIRE'`)
    .get();
  return num(riga?.n);
}
