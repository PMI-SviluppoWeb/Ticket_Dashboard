import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { richiediOperatore } from "@/lib/auth";
import { createNotification, getThread } from "@/lib/notifications";
import { registra } from "@/lib/registro";

export const dynamic = "force-dynamic";

// Invio di un messaggio interno (1:1) o di un broadcast (solo admin).
// Il messaggio vive nello stesso feed delle notifiche: categoria='messaggio',
// mittente valorizzato e thread_id per raggruppare la conversazione.
export async function POST(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const body = (await request.json()) as {
      destinatario_id?: string | null;
      oggetto?: string;
      messaggio?: string;
      ticket_id?: string | null;
      thread_id?: string | null;
    };

    const mittente = auth.operatore;
    const testo = typeof body.messaggio === "string" ? body.messaggio.trim() : "";
    if (!testo) {
      return NextResponse.json({ error: "Il messaggio non può essere vuoto." }, { status: 400 });
    }

    let destinatarioId =
      typeof body.destinatario_id === "string" && body.destinatario_id
        ? body.destinatario_id
        : null;
    let threadId =
      typeof body.thread_id === "string" && body.thread_id ? body.thread_id : null;
    let oggetto = typeof body.oggetto === "string" ? body.oggetto.trim() : "";

    if (threadId) {
      // Risposta: l'operatore deve partecipare al thread; il destinatario è
      // l'altro partecipante. A un broadcast si risponde in 1:1 con l'autore,
      // così la risposta non finisce a tutti.
      const thread = await getThread(threadId, mittente.id);
      if (thread.length === 0) {
        return NextResponse.json({ error: "Conversazione non trovata." }, { status: 404 });
      }
      const ultimo = thread[thread.length - 1];
      if (ultimo.destinatario_id === null) {
        if (!ultimo.mittente_id || ultimo.mittente_id === mittente.id) {
          return NextResponse.json(
            { error: "Non puoi rispondere a un comunicato che hai inviato tu." },
            { status: 400 }
          );
        }
        destinatarioId = ultimo.mittente_id;
        threadId = crypto.randomUUID();
      } else {
        destinatarioId =
          ultimo.mittente_id === mittente.id
            ? ultimo.destinatario_id
            : ultimo.mittente_id;
      }
      if (!oggetto) oggetto = ultimo.titolo;
    }

    if (!oggetto) {
      return NextResponse.json({ error: "L'oggetto è obbligatorio." }, { status: 400 });
    }

    if (!destinatarioId) {
      // Nessun destinatario = comunicazione a tutti: solo admin.
      if (mittente.ruolo !== "admin") {
        return NextResponse.json(
          { error: "Solo un admin può inviare un comunicato a tutti." },
          { status: 403 }
        );
      }
    } else {
      if (destinatarioId === mittente.id) {
        return NextResponse.json(
          { error: "Non puoi inviare un messaggio a te stesso." },
          { status: 400 }
        );
      }
      const attivo = await db
        .prepare(`SELECT 1 AS uno FROM operatori WHERE id = ? AND attivo = 1`)
        .get(destinatarioId);
      if (!attivo) {
        return NextResponse.json({ error: "Destinatario non trovato." }, { status: 404 });
      }
    }

    const ticketId =
      typeof body.ticket_id === "string" && body.ticket_id ? body.ticket_id : null;
    if (ticketId) {
      const ticket = await db
        .prepare(`SELECT 1 AS uno FROM tickets WHERE id = ? AND eliminato_il IS NULL`)
        .get(ticketId);
      if (!ticket) {
        return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
      }
    }

    const thread = threadId ?? crypto.randomUUID();
    const notifica = await createNotification({
      titolo: oggetto,
      messaggio: testo,
      ticket_id: ticketId ?? undefined,
      tipo: "messaggio",
      categoria: "messaggio",
      destinatario_id: destinatarioId,
      mittente_id: mittente.id,
      mittente_nome: mittente.nome,
      thread_id: thread,
    });

    await registra({
      operatoreId: mittente.id,
      azione: "messaggio.inviato",
      entita: "notifica",
      entitaId: notifica.id,
      dettagli: {
        destinatario_id: destinatarioId,
        thread_id: thread,
        ticket_id: ticketId,
        broadcast: destinatarioId === null,
      },
    });

    return NextResponse.json({ messaggio: notifica }, { status: 201 });
  } catch (err) {
    console.error("POST /api/messaggi", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
