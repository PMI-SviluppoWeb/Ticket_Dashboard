import { NextResponse } from "next/server";
import { getCliente } from "@/lib/clienti";
import {
  deleteProgetto,
  insertProgetto,
  linkTicket,
  listProgettiTicket,
  STATI_PROGETTO,
} from "@/lib/progetti";
import { getTicket } from "@/lib/tickets";
import { parsePersone } from "@/lib/persone";
import { richiediOperatore } from "@/lib/auth";
import { registra } from "@/lib/registro";
import { RE_DATETIME_LOCAL } from "@/lib/calendario";
import type { Priorita, ProgettoInput } from "@/lib/types";

export const dynamic = "force-dynamic";

const PRIORITA: Priorita[] = ["BASSA", "MEDIA", "ALTA"];

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const ticket = await getTicket(params.id);
    if (!ticket) {
      return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
    }
    const progetti = await listProgettiTicket(params.id);
    return NextResponse.json({ progetti });
  } catch (err) {
    console.error("GET /api/tickets/[id]/progetti", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

// Crea un progetto direttamente dal ticket e lo collega subito.
export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const ticket = await getTicket(params.id);
    if (!ticket) {
      return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
    }

    const body = (await request.json().catch(() => ({}))) as Partial<ProgettoInput>;
    const nome = typeof body.nome === "string" ? body.nome.trim() : "";
    if (!nome) {
      return NextResponse.json(
        { error: "Il nome del progetto è obbligatorio." },
        { status: 400 }
      );
    }

    const clienteId =
      typeof body.cliente_id === "string" && body.cliente_id.trim()
        ? body.cliente_id.trim()
        : ticket.cliente_id ?? "";
    if (!clienteId) {
      return NextResponse.json({ error: "Il cliente è obbligatorio." }, { status: 400 });
    }

    const cliente = await getCliente(clienteId);
    if (!cliente) {
      return NextResponse.json({ error: "Cliente non trovato." }, { status: 400 });
    }

    if (body.stato !== undefined && !STATI_PROGETTO.includes(body.stato)) {
      return NextResponse.json({ error: "Stato non valido." }, { status: 400 });
    }
    if (body.priorita !== undefined && !PRIORITA.includes(body.priorita)) {
      return NextResponse.json({ error: "Priorita' non valida." }, { status: 400 });
    }
    if (body.persone !== undefined && !Array.isArray(body.persone)) {
      return NextResponse.json({ error: "Formato persone non valido." }, { status: 400 });
    }
    for (const campo of ["data_inizio", "data_fine"] as const) {
      const v = body[campo];
      if (
        v !== undefined &&
        v !== null &&
        v !== "" &&
        (typeof v !== "string" || !RE_DATETIME_LOCAL.test(v))
      ) {
        return NextResponse.json({ error: "Formato data non valido." }, { status: 400 });
      }
    }

    const progetto = await insertProgetto({
      nome,
      descrizione: body.descrizione ?? null,
      cliente_id: clienteId,
      stato: body.stato,
      priorita: body.priorita,
      responsabile: body.responsabile ?? null,
      persone: parsePersone(body.persone),
      data_inizio: body.data_inizio || null,
      data_fine: body.data_fine || null,
      note: body.note ?? null,
    });

    try {
      const link = await linkTicket(progetto.id, ticket.id);
      await registra({
        operatoreId: auth.operatore.id,
        azione: "progetto.creato_da_ticket",
        entita: "progetto",
        entitaId: progetto.id,
        dettagli: { ticket_id: ticket.id, ticket_numero: ticket.numero },
      });
      return NextResponse.json({ progetto, link }, { status: 201 });
    } catch (err) {
      // Il collegamento e' parte dell'operazione: se fallisce non lasciamo un
      // progetto orfano.
      try {
        await deleteProgetto(progetto.id);
      } catch {
        /* best effort */
      }
      throw err;
    }
  } catch (err) {
    console.error("POST /api/tickets/[id]/progetti", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
