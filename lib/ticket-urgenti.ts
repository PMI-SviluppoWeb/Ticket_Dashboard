import "server-only";
import { db } from "./db";
import type { Priorita, StatoTicket, TicketUrgenteDashboard } from "./types";

export const SQL_TICKET_URGENTI = `
  SELECT t.id, t.numero, t.cliente, t.sommario_problema, t.priorita, t.stato,
         t.operatore, t.operatore_id, t.data_creazione, t.creato_il,
         CASE
           WHEN t.operatore_id = @operatore_id THEN 1
           WHEN EXISTS (
             SELECT 1 FROM ticket_assegnatari ta
             WHERE ta.ticket_id = t.id AND ta.operatore_id = @operatore_id
           ) THEN 1
           WHEN t.operatore_id IS NULL
             AND TRIM(COALESCE(t.operatore, '')) <> ''
             AND lower(trim(t.operatore)) = lower(trim(COALESCE((SELECT nome FROM operatori WHERE id = @operatore_id), '')))
           THEN 1
           ELSE 0
         END AS assegnato_a_me
  FROM tickets t
  WHERE t.eliminato_il IS NULL
    AND t.stato IN ('NUOVO', 'IN_CORSO')
    AND t.priorita = 'ALTA'
    AND (
      t.operatore_id = @operatore_id
      OR EXISTS (
        SELECT 1 FROM ticket_assegnatari ta
        WHERE ta.ticket_id = t.id AND ta.operatore_id = @operatore_id
      )
      OR (
        t.operatore_id IS NULL
        AND TRIM(COALESCE(t.operatore, '')) <> ''
        AND lower(trim(t.operatore)) = lower(trim(COALESCE((SELECT nome FROM operatori WHERE id = @operatore_id), '')))
      )
      OR (t.operatore_id IS NULL AND TRIM(COALESCE(t.operatore, '')) = '')
    )
  ORDER BY
    CASE WHEN t.operatore_id IS NULL AND TRIM(COALESCE(t.operatore, '')) = '' THEN 0 ELSE 1 END,
    COALESCE(t.creato_il, t.data_creazione) DESC
  LIMIT 30
`;

export function mappaTicketUrgente(row: Record<string, unknown>): TicketUrgenteDashboard {
  return {
    id: String(row.id),
    numero: String(row.numero ?? ""),
    cliente: String(row.cliente ?? ""),
    sommario: String(row.sommario_problema ?? ""),
    priorita: row.priorita as Priorita,
    stato: row.stato as StatoTicket,
    operatore:
      typeof row.operatore === "string" && row.operatore.length > 0
        ? row.operatore
        : null,
    assegnato_a_me: Boolean(row.assegnato_a_me),
    data_creazione: String(row.creato_il ?? row.data_creazione ?? ""),
  };
}

export async function listTicketUrgenti(
  operatoreId: string
): Promise<TicketUrgenteDashboard[]> {
  const rows = await db.prepare(SQL_TICKET_URGENTI).all({ operatore_id: operatoreId });
  return rows.map((row) => mappaTicketUrgente(row as Record<string, unknown>));
}
