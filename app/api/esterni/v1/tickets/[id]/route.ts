import { NextResponse } from "next/server";
import { richiediChiaveApi, ticketAppartieneAChiave } from "@/lib/chiavi-api";
import { getTicket, getTicketByNumero } from "@/lib/tickets";
import { registra } from "@/lib/registro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/esterni/v1/tickets/{id}
// Il bot riceve SOLO lo stato di un ticket che HA CREATO (canale whatsapp):
// nessun contenuto, nessun dato di altri canali, clienti o bot.
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediChiaveApi(request, "tickets:read");
  if (!auth.ok) return auth.risposta;

  try {
    let ticket = await getTicket(params.id);
    if (!ticket) {
      const perNumero = await getTicketByNumero(params.id);
      if (perNumero) ticket = await getTicket(perNumero.id);
    }
    // Ownership: la chiave vede solo i ticket che ha creato lei. Un ticket
    // di un altro bot (o non-API) resta "non trovato", senza rivelarne
    // l'esistenza.
    if (
      !ticket ||
      ticket.canale !== "whatsapp" ||
      !ticketAppartieneAChiave(ticket, auth.chiave.id)
    ) {
      return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
    }

    await registra({
      origine: "api",
      azione: "api.ticket.letto",
      entita: "ticket",
      entitaId: ticket.id,
      dettagli: { chiave_id: auth.chiave.id },
    });

    return NextResponse.json({
      id: ticket.id,
      numero: ticket.numero,
      stato: ticket.stato,
      aggiornato_il: ticket.aggiornato_il ?? ticket.data_aggiornamento,
    });
  } catch (err) {
    console.error("GET /api/esterni/v1/tickets/[id]", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
