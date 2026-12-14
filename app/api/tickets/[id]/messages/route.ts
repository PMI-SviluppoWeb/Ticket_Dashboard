import { NextResponse } from "next/server";
import { getTicket, insertMessage } from "@/lib/tickets";
import { richiediOperatore } from "@/lib/auth";
import { notificaMenzioni } from "@/lib/notifications";
import type { RuoloMessaggio } from "@/lib/types";

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const body = (await request.json()) as {
    ruolo?: string;
    contenuto?: string;
    menzioni?: string[];
  };

  const contenuto = typeof body.contenuto === "string" ? body.contenuto.trim() : "";
  if (!contenuto) {
    return NextResponse.json({ error: "Il messaggio non può essere vuoto." }, { status: 400 });
  }

  const ruolo: RuoloMessaggio = body.ruolo === "assistant" ? "assistant" : "user";

  const ticket = await getTicket(params.id);
  if (!ticket) {
    return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
  }

  await insertMessage(params.id, { ruolo, contenuto });

  // Le menzioni valgono per le note interne (assistant), non per i messaggi
  // del cliente.
  if (ruolo === "assistant" && Array.isArray(body.menzioni) && body.menzioni.length > 0) {
    await notificaMenzioni({
      menzioni: body.menzioni,
      autoreId: auth.operatore.id,
      autoreNome: auth.operatore.nome,
      ticketId: ticket.id,
      ticketNumero: ticket.numero,
      testo: contenuto,
    });
  }

  return NextResponse.json(await getTicket(params.id));
}
