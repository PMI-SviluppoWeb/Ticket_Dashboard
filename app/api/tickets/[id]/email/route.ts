import { NextResponse } from "next/server";
import { join } from "path";
import { getTicket, sanificaContatti } from "@/lib/tickets";
import { sendEmail } from "@/lib/email";
import { emailManuale } from "@/lib/email-templates";
import { logEmail, getEmailLog } from "@/lib/email-log";
import { linkTrackingTicket } from "@/lib/tracking";
import { EMAIL_PLACEHOLDER } from "@/lib/contatti";
import { scegliCasellaInvio } from "@/lib/caselle";
import { richiediOperatore } from "@/lib/auth";
import {
  collegaAllegatiTemporanei,
  prendiAllegatiTemporanei,
} from "@/lib/allegati-file";

const UPLOADS_DIR = join(process.cwd(), "uploads");

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const log = await getEmailLog(params.id);
    return NextResponse.json({ log });
  } catch (err) {
    console.error("GET /api/tickets/[id]/email", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const found = await getTicket(params.id);
    if (!found) {
      return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
    }
    // Anche qui si estraggono i recapiti dal testo, cosi' l'invio funziona
    // senza dover prima passare dalla pagina del ticket.
    const ticket = await sanificaContatti(found);

    if (!ticket.email || ticket.email === EMAIL_PLACEHOLDER) {
      return NextResponse.json(
        {
          error:
            "Il ticket non ha un indirizzo email valido: aggiungilo nei Dettagli Cliente e riprova.",
        },
        { status: 400 }
      );
    }

    const body = (await request.json()) as {
      oggetto?: string;
      messaggio?: string;
      casellaId?: string;
      allegati?: string[];
    };

    const oggetto = body.oggetto?.trim() || "Aggiornamento ticket";
    const messaggio = body.messaggio?.trim() ?? "";
    const allegatiIds = Array.isArray(body.allegati)
      ? Array.from(
          new Set(body.allegati.filter((x): x is string => typeof x === "string" && !!x))
        )
      : [];

    if (!oggetto || (!messaggio && allegatiIds.length === 0)) {
      return NextResponse.json(
        { error: "Oggetto e messaggio sono obbligatori." },
        { status: 400 }
      );
    }
    if (allegatiIds.length > 20) {
      return NextResponse.json(
        { error: "Puoi allegare al massimo 20 file." },
        { status: 400 }
      );
    }

    const allegati = await prendiAllegatiTemporanei(allegatiIds);
    if (allegati.length !== allegatiIds.length) {
      return NextResponse.json(
        { error: "Uno o più allegati non sono più disponibili: ricaricali e riprova." },
        { status: 400 }
      );
    }
    const emailAttachments = allegati.map((a) => ({
      filename: a.nome_originale,
      path: join(UPLOADS_DIR, a.nome_file),
    }));

    const sceltaCasella = await scegliCasellaInvio(auth.operatore, {
      ticketId: ticket.id,
      casellaId: body.casellaId,
    });
    if (!sceltaCasella.ok) {
      return NextResponse.json(
        { error: sceltaCasella.error },
        { status: sceltaCasella.status }
      );
    }

    const html = emailManuale({
      numero: ticket.numero,
      cliente: ticket.cliente,
      oggetto,
      messaggio,
      link: await linkTrackingTicket(ticket.id),
    });

    const result = await sendEmail({
      to: ticket.email,
      subject: `[Support Desk] ${oggetto} - ${ticket.numero}`,
      html,
      attachments: emailAttachments.length > 0 ? emailAttachments : undefined,
      casellaId: sceltaCasella.casellaId ?? undefined,
      ticketId: ticket.id,
    });

    const log = await logEmail({
      ticket_id: ticket.id,
      tipo: "manuale",
      destinatario: ticket.email,
      oggetto: `[Support Desk] ${oggetto} - ${ticket.numero}`,
      corpo: html,
      corpo_testo: messaggio,
      stato: result.ok ? "inviata" : "errore",
      errore: result.error ?? null,
      message_id: result.messageId ?? null,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: `Errore invio email: ${result.error}` },
        { status: 500 }
      );
    }

    if (allegatiIds.length > 0) {
      await collegaAllegatiTemporanei(allegatiIds, "email", log.id, ticket.id);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/tickets/[id]/email", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
