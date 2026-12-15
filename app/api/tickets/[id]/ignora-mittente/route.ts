import { NextResponse } from "next/server";
import { getTicket, sanificaContatti } from "@/lib/tickets";
import { richiediOperatore } from "@/lib/auth";
import { scriviImpostazione } from "@/lib/impostazioni";
import {
  CHIAVE_MITTENTI_IGNORATI,
  righeIgnorati,
} from "@/lib/email-ignorati-config";
import {
  eMittenteIgnorato,
  parseRegoleIgnorati,
} from "@/lib/email-ignorati";
import { normalizzaEmail } from "@/lib/email-interni";
import { EMAIL_PLACEHOLDER } from "@/lib/contatti";
import { registra } from "@/lib/registro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Aggiunge agli ignorati l'indirizzo del mittente del ticket. Disponibile a
// tutti gli operatori: quando si apre un ticket proveniente da un report
// automatico (es. stato del server) si può bloccare subito la creazione dei
// prossimi ticket da quello stesso indirizzo.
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
    const ticket = await sanificaContatti(found);
    const email = ticket.email?.trim();
    if (!email || email === EMAIL_PLACEHOLDER || !email.includes("@")) {
      return NextResponse.json(
        { error: "Il ticket non ha un indirizzo email valido da ignorare." },
        { status: 400 }
      );
    }

    const indirizzo = normalizzaEmail(email);
    const righe = await righeIgnorati();
    const regole = parseRegoleIgnorati(righe);
    const giaPresente = eMittenteIgnorato(indirizzo, regole);

    if (!giaPresente) {
      await scriviImpostazione(
        CHIAVE_MITTENTI_IGNORATI,
        JSON.stringify([...righe, indirizzo])
      );
    }

    await registra({
      operatoreId: auth.operatore.id,
      origine: "utente",
      azione: "email.mittente_ignorato_da_ticket",
      entita: "impostazioni",
      entitaId: CHIAVE_MITTENTI_IGNORATI,
      dettagli: {
        ticket_id: ticket.id,
        numero: ticket.numero,
        indirizzo,
        gia_presente: giaPresente,
      },
    });

    return NextResponse.json({ ok: true, indirizzo, giaPresente });
  } catch (err) {
    console.error("POST /api/tickets/[id]/ignora-mittente", err);
    return NextResponse.json(
      { error: "Errore interno del server." },
      { status: 500 }
    );
  }
}
