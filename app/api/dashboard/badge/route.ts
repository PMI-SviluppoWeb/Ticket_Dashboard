import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { richiediOperatore } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Conteggio leggero per il pallino sull'icona Dashboard: ticket nuovi non
// ancora presi in carico (stessa definizione della KPI "Ticket in arrivo").
export async function GET(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const row = await db
      .prepare(
        `SELECT COUNT(*) AS n
         FROM tickets
         WHERE stato = 'NUOVO'
           AND eliminato_il IS NULL
           AND TRIM(COALESCE(operatore, '')) = ''
           AND NOT EXISTS (
             SELECT 1 FROM ticket_assegnatari ta WHERE ta.ticket_id = tickets.id
           )`
      )
      .get();
    return NextResponse.json(
      { nuovi: Number(row?.n ?? 0) },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/dashboard/badge", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
