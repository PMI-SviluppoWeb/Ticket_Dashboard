import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { getThread, markThreadAsRead } from "@/lib/notifications";

export const dynamic = "force-dynamic";

// Thread di messaggi interni. L'accesso è già filtrato da getThread:
// l'operatore deve essere mittente o destinatario (o il messaggio è broadcast).
// Aprire il thread segna letti tutti i suoi messaggi per l'operatore.
export async function GET(
  request: Request,
  { params }: { params: { threadId: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const messaggi = await getThread(params.threadId, auth.operatore.id);
    if (messaggi.length === 0) {
      return NextResponse.json({ error: "Conversazione non trovata." }, { status: 404 });
    }
    await markThreadAsRead(params.threadId, auth.operatore.id);
    return NextResponse.json({ messaggi });
  } catch (err) {
    console.error("GET /api/messaggi/[threadId]", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
