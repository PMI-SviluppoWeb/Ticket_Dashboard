import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import {
  conteggiNotifiche,
  conteggioTicketNonLetteScoped,
  listNotifications,
  listThreadsMessaggi,
  type TicketScope,
} from "@/lib/notifications";
import { listTicketUrgenti } from "@/lib/ticket-urgenti";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Una sola richiesta per la pagina Notifiche: card KPI, lista notifiche,
// menzioni, aggiornamenti ticket (uno per ticket) e riepilogo chat. Tenere
// tutto qui evita 4-5 fetch separati e mantiene i pannelli coerenti.
export async function GET(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const { searchParams } = new URL(request.url);
    const soloNonLette = searchParams.get("filtro") === "non_lette";
    const limite = Math.min(
      Math.max(parseInt(searchParams.get("limite") ?? "100", 10) || 100, 1),
      200
    );
    const operatoreId = auth.operatore.id;
    const operatoreNome = auth.operatore.nome;
    const ticketScopeRaw = searchParams.get("ticket_scope");
    const ticketScope: TicketScope =
      ticketScopeRaw === "team" || ticketScopeRaw === "nuovi" || ticketScopeRaw === "assegnati"
        ? ticketScopeRaw
        : "assegnati";

    const [
      conteggiBase,
      notifiche,
      menzioni,
      ticketRaw,
      chat,
      ticketNonLette,
      ticketUrgenti,
    ] = await Promise.all([
      conteggiNotifiche(operatoreId),
      listNotifications({
        operatoreId,
        solo_non_lette: soloNonLette,
        limit: limite,
      }),
      listNotifications({ operatoreId, categoria: "menzione", limit: 8 }),
      listNotifications({
        operatoreId,
        categoria: "ticket",
        limit: 50,
        ticket_scope: ticketScope,
        operatore_nome: operatoreNome,
      }),
      listThreadsMessaggi(operatoreId, 50),
      conteggioTicketNonLetteScoped(operatoreId, operatoreNome, ticketScope),
      listTicketUrgenti(operatoreId),
    ]);

    const conteggi = {
      ...conteggiBase,
      ticket: ticketNonLette,
      totale:
        conteggiBase.sistema +
        conteggiBase.menzione +
        conteggiBase.messaggio +
        conteggiBase.richiesta_contatto +
        ticketNonLette,
    };

    // Un ticket può avere più notifiche (email, stato, priorità): nel pannello
    // si mostra solo l'aggiornamento più recente per ticket.
    const visti = new Set<string>();
    const ticket = ticketRaw
      .filter((n) => {
        const chiave = n.ticket_id ?? n.id;
        if (visti.has(chiave)) return false;
        visti.add(chiave);
        return true;
      })
      .slice(0, 8);

    return NextResponse.json({
      conteggi,
      notifiche,
      menzioni,
      ticket,
      ticket_urgenti: ticketUrgenti,
      chat,
    });
  } catch (err) {
    console.error("GET /api/notifications/panoramica", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
