import { NextResponse } from "next/server";
import { getTicket, insertMessage } from "@/lib/tickets";
import { richiediOperatore } from "@/lib/auth";
import { notificaMenzioni } from "@/lib/notifications";
import {
  collegaAllegatiTemporanei,
  prendiAllegatiTemporanei,
} from "@/lib/allegati-file";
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
    allegati?: string[];
  };

  const contenuto = typeof body.contenuto === "string" ? body.contenuto.trim() : "";
  const allegatiIds = Array.isArray(body.allegati)
    ? Array.from(
        new Set(body.allegati.filter((x): x is string => typeof x === "string" && !!x))
      )
    : [];

  if (!contenuto && allegatiIds.length === 0) {
    return NextResponse.json(
      { error: "Il messaggio o almeno un allegato è obbligatorio." },
      { status: 400 }
    );
  }
  if (allegatiIds.length > 20) {
    return NextResponse.json(
      { error: "Puoi allegare al massimo 20 file." },
      { status: 400 }
    );
  }

  const ruolo: RuoloMessaggio = body.ruolo === "assistant" ? "assistant" : "user";

  const ticket = await getTicket(params.id);
  if (!ticket) {
    return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
  }

  if (allegatiIds.length > 0) {
    const allegati = await prendiAllegatiTemporanei(allegatiIds);
    if (allegati.length !== allegatiIds.length) {
      return NextResponse.json(
        { error: "Uno o più allegati non sono più disponibili: ricaricali e riprova." },
        { status: 400 }
      );
    }
  }

  const messaggioId = await insertMessage(params.id, { ruolo, contenuto });
  if (allegatiIds.length > 0) {
    await collegaAllegatiTemporanei(allegatiIds, "messaggio", messaggioId, ticket.id);
  }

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
