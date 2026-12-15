import { NextResponse } from "next/server";
import { getTicket, sanificaContatti, updateTicket } from "@/lib/tickets";
import { richiediOperatore } from "@/lib/auth";
import { getCliente } from "@/lib/clienti";
import {
  aggiungiContattoCliente,
  emailContattoValida,
  risolviCollegamentoTicket,
} from "@/lib/clienti-contatti";
import { EMAIL_PLACEHOLDER } from "@/lib/contatti";
import { registra } from "@/lib/registro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Collega il ticket a un'anagrafica Arca e, se richiesto, ricorda il mittente
// in clienti_contatti per i prossimi ticket. Nessuna scrittura su Arca.
export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const body = (await request.json().catch(() => ({}))) as {
      clienteId?: unknown;
      ricordaMittente?: unknown;
      sovrascrivi?: unknown;
    };
    const clienteId = typeof body.clienteId === "string" ? body.clienteId.trim() : "";
    if (!clienteId) {
      return NextResponse.json(
        { error: "clienteId obbligatorio." },
        { status: 400 }
      );
    }

    const found = await getTicket(params.id);
    if (!found) {
      return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
    }
    const ticket = await sanificaContatti(found);

    const target = await getCliente(clienteId);
    if (!target) {
      return NextResponse.json({ error: "Anagrafica non trovata." }, { status: 404 });
    }
    if (!target.attivo || !String(target.arca_cd_cf ?? "").trim()) {
      return NextResponse.json(
        { error: "Seleziona un'anagrafica attiva collegata ad Arca." },
        { status: 400 }
      );
    }

    const emailTicket =
      ticket.email && ticket.email !== EMAIL_PLACEHOLDER
        ? emailContattoValida(ticket.email)
        : null;
    const ricorda =
      body.ricordaMittente !== false && Boolean(emailTicket);
    let contatto = null;

    if (ricorda && emailTicket) {
      const esitoMappa = await aggiungiContattoCliente({
        clienteId: target.id,
        email: emailTicket,
        nome: ticket.contatto || null,
        note: `Collegato dal ticket ${ticket.numero}`,
        operatoreId: auth.operatore.id,
        sovrascrivi: body.sovrascrivi === true,
      });
      if (!esitoMappa.ok) {
        return NextResponse.json(
          { error: esitoMappa.error, conflitto: esitoMappa.conflitto ?? null },
          { status: esitoMappa.status }
        );
      }
      contatto = esitoMappa.contatto;
    }

    const vecchioCliente = ticket.cliente;
    const vecchioClienteId = ticket.cliente_id ?? null;
    const aggiornato = await updateTicket(
      ticket.id,
      { cliente: target.ragione_sociale, cliente_id: target.id },
      ticket,
      {
        operatoreId: auth.operatore.id,
        operatore: auth.operatore.nome,
        origine: "utente",
      }
    );
    if (!aggiornato) {
      return NextResponse.json(
        { error: "Collegamento del ticket non riuscito." },
        { status: 500 }
      );
    }

    await registra({
      operatoreId: auth.operatore.id,
      origine: "utente",
      azione: "ticket.collegato_anagrafica",
      entita: "ticket",
      entitaId: ticket.id,
      dettagli: {
        numero: ticket.numero,
        da_cliente: vecchioCliente,
        da_cliente_id: vecchioClienteId,
        a_cliente_id: target.id,
        a_ragione_sociale: target.ragione_sociale,
        arca_cd_cf: target.arca_cd_cf,
        mittente_ricordato: Boolean(ricorda && contatto),
        email_mittente: emailTicket,
      },
    });

    const collegamento = await risolviCollegamentoTicket({
      clienteId: target.id,
      email: ticket.email,
    });

    return NextResponse.json({
      ok: true,
      ticket: aggiornato,
      collegamento,
      avviso:
        !emailTicket && body.ricordaMittente !== false
          ? "Il ticket non ha un'email valida: il collegamento non sarà automatico per i prossimi ticket."
          : null,
    });
  } catch (err) {
    console.error("POST /api/tickets/[id]/collega-anagrafica", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
