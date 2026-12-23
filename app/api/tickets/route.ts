import { NextResponse } from "next/server";
import { createTicket, listTickets } from "@/lib/tickets";
import { richiediOperatore } from "@/lib/auth";
import { createNotification } from "@/lib/notifications";
import { sendEmail } from "@/lib/email";
import { emailNuovoTicket } from "@/lib/email-templates";
import { logEmail } from "@/lib/email-log";
import { linkTrackingTicket } from "@/lib/tracking";
import { completaContatti, emailValida } from "@/lib/contatti";
import type { Priorita, StatoTicket, TicketInput } from "@/lib/types";

const PRIORITA: Priorita[] = ["BASSA", "MEDIA", "ALTA"];
const STATI: StatoTicket[] = ["NUOVO", "IN_CORSO", "RISOLTO", "CHIUSO"];

export async function GET(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const operatorId = auth.operatore.id;
  const operatorRole = auth.operatore.ruolo;
  const url = new URL(request.url);

  const stato = (url.searchParams.get("stato") ?? "TUTTI") as StatoTicket | "TUTTI";
  const priorita = (url.searchParams.get("priorita") ?? "TUTTE") as Priorita | "TUTTE";
  const q = url.searchParams.get("q") ?? "";
  const modulo = url.searchParams.get("modulo") ?? "";
  let operatore = url.searchParams.get("operatore") ?? "";
  const pagina = parseInt(url.searchParams.get("pagina") ?? "1", 10);
  const paginaSize = parseInt(url.searchParams.get("paginaSize") ?? "25", 10);
  const ordina = url.searchParams.get("ordina") ?? "attivita";
  const includiChiusi = url.searchParams.get("includi_chiusi") === "1";
  const soloRisposteCliente = url.searchParams.get("risposta_cliente") === "1";

  if (operatore === "TUTTI") {
    operatore = "";
  } else if (!operatore) {
    // Default per ruolo: l'admin vede tutto, l'operatore i suoi + i non
    // assegnati. Un filtro esplicito (nome o __UNASSIGNED__) viene invece
    // rispettato anche per l'admin: serve alle due liste della dashboard.
    operatore =
      operatorRole === "admin"
        ? ""
        : `__MY_AND_UNASSIGNED__:${auth.operatore.nome}`;
  }

  const result = await listTickets({
    stato: STATI.includes(stato as StatoTicket) ? (stato as StatoTicket) : "TUTTI",
    includiChiusi,
    priorita: PRIORITA.includes(priorita as Priorita)
      ? (priorita as Priorita)
      : "TUTTE",
    q,
    modulo,
    operatore,
    operatoreId: operatorId,
    soloRisposteCliente,
    pagina,
    paginaSize,
    ordina,
  });

  return NextResponse.json(result);
}

export async function POST(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const body = (await request.json()) as Partial<TicketInput> & { invia_conferma?: boolean };

    if (!body.cliente || !body.sommario_problema || !body.descrizione_dettagliata) {
      return NextResponse.json(
        { error: "Campi obbligatori mancanti: cliente, sommario_problema, descrizione_dettagliata." },
        { status: 400 }
      );
    }

    // Email OPZIONALE: un ticket preso al telefono non ha sempre un indirizzo.
    // Se presente deve pero' essere valida, perche' e' la destinazione delle
    // risposte e dell'autorisposta. Email e telefono arrivano anche nascosti
    // dentro il testo libero del contatto: in quel caso li si estrae.
    const contatti = completaContatti(
      { contatto: body.contatto, email: body.email, telefono: body.telefono },
      body.contatto,
      body.descrizione_dettagliata
    );

    if (contatti.email && !emailValida(contatti.email)) {
      return NextResponse.json(
        { error: "L'email del cliente, se presente, deve essere valida." },
        { status: 400 }
      );
    }

    const priorita: Priorita = PRIORITA.includes(body.priorita as Priorita)
      ? (body.priorita as Priorita)
      : "BASSA";

    let dataScadenza: string | null = null;
    if (body.data_scadenza !== undefined && body.data_scadenza !== null && body.data_scadenza !== "") {
      if (
        typeof body.data_scadenza !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.data_scadenza)
      ) {
        return NextResponse.json(
          { error: "Data di scadenza non valida (YYYY-MM-DD)." },
          { status: 400 }
        );
      }
      dataScadenza = body.data_scadenza;
    }

    // Id e numero sono SEMPRE generati dal server: un client non puo'
    // sceglierli (numeri duplicati o id arbitrari romperebbero i riferimenti).
    const ticket = await createTicket({
      cliente: body.cliente,
      contatto: contatti.contatto,
      telefono: contatti.telefono,
      // La colonna email e' NOT NULL in DB: senza email (ticket da telefono)
      // si riprende lo stesso placeholder usato dalla migrazione storica.
      email: contatti.email ?? "sconosciuto@placeholder.it",
      modulo_software: body.modulo_software || "Generico",
      sommario_problema: body.sommario_problema,
      descrizione_dettagliata: body.descrizione_dettagliata,
      priorita,
      note: body.note,
      data_scadenza: dataScadenza,
      messaggi: body.messaggi,
    });

    await createNotification({
      titolo: "Nuovo ticket creato",
      messaggio: `${ticket.numero} - ${ticket.sommario_problema} (${ticket.cliente})`,
      ticket_id: ticket.id,
      tipo: "nuovo_ticket",
    });

    // Autorisposta al cliente: di default si, ma chi crea il ticket da UI
    // (telefono, senza email, o senza voler scrivere) puo' sceglierlo.
    const email = contatti.email;
    if (body.invia_conferma !== false && email) {
      const link = await linkTrackingTicket(ticket.id);
      const html = emailNuovoTicket({
        numero: ticket.numero,
        cliente: ticket.cliente,
        sommario: ticket.sommario_problema,
        descrizione: ticket.descrizione_dettagliata,
        priorita: ticket.priorita,
        link,
      });
      const result = await sendEmail({
        to: email,
        subject: `[Support Desk] Ticket ${ticket.numero} ricevuto`,
        html,
        ticketId: ticket.id,
        autoSubmitted: "auto-generated",
      });
      if (!result.skipped) {
        await logEmail({
          ticket_id: ticket.id,
          tipo: "nuovo_ticket",
          destinatario: email,
          oggetto: `[Support Desk] Ticket ${ticket.numero} ricevuto`,
          corpo: html,
          stato: result.ok ? "inviata" : "errore",
          errore: result.error ?? null,
          message_id: result.messageId ?? null,
        });
      }
    }

    return NextResponse.json(ticket, { status: 201 });
  } catch (err) {
    console.error("POST /api/tickets", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
