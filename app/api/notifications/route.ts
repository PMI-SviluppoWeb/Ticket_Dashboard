import { NextResponse } from "next/server";
import {
  listNotificationsConConteggio,
  getUnreadCount,
  markAllAsRead,
  markThreadAsRead,
  createNotification,
} from "@/lib/notifications";
import { richiediOperatore } from "@/lib/auth";

export async function GET(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const { searchParams } = new URL(request.url);
    const soloNonLette = searchParams.get("solo_non_lette") === "true";
    const countOnly = searchParams.get("count") === "true";
    const categoria = searchParams.get("categoria") ?? undefined;
    const ticketId = searchParams.get("ticket_id") ?? undefined;
    const threadId = searchParams.get("thread_id") ?? undefined;
    const includiInviati = searchParams.get("includi_inviati") === "true";
    const limit = Math.min(
      Math.max(parseInt(searchParams.get("limit") ?? "50", 10) || 50, 1),
      200
    );
    const offset = Math.max(parseInt(searchParams.get("offset") ?? "0", 10) || 0, 0);
    const operatoreId = auth.operatore.id;

    if (countOnly) {
      const n = await getUnreadCount(operatoreId, { categoria });
      return NextResponse.json({ count: n });
    }

    const { notifications, count } = await listNotificationsConConteggio({
      operatoreId,
      solo_non_lette: soloNonLette,
      categoria,
      ticket_id: ticketId,
      thread_id: threadId,
      includi_inviati: includiInviati,
      limit,
      offset,
    });
    return NextResponse.json({ notifications, count });
  } catch (err) {
    console.error("GET /api/notifications", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const body = (await request.json().catch(() => ({}))) as {
      categoria?: string;
      ticket_id?: string;
      thread_id?: string;
    };
    const operatoreId = auth.operatore.id;

    if (typeof body.thread_id === "string" && body.thread_id) {
      await markThreadAsRead(body.thread_id, operatoreId);
    } else {
      await markAllAsRead(operatoreId, {
        categoria: typeof body.categoria === "string" ? body.categoria : undefined,
        ticket_id: typeof body.ticket_id === "string" ? body.ticket_id : undefined,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/notifications", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  // Una notifica "broadcast" arriva a tutti: solo un admin puo' crearla.
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const body = await request.json();
    const { titolo, messaggio, ticket_id, tipo, destinatario_id, categoria } = body as {
      titolo?: string;
      messaggio?: string;
      ticket_id?: string;
      tipo?: string;
      destinatario_id?: string | null;
      categoria?: string;
    };

    if (!titolo || !messaggio) {
      return NextResponse.json(
        { error: "Titolo e messaggio sono obbligatori." },
        { status: 400 }
      );
    }

    const notification = await createNotification({
      titolo,
      messaggio,
      ticket_id,
      tipo,
      categoria,
      destinatario_id: typeof destinatario_id === "string" ? destinatario_id : null,
    });
    return NextResponse.json({ notification }, { status: 201 });
  } catch (err) {
    console.error("POST /api/notifications", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
