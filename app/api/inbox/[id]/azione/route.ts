import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { richiediOperatore } from "@/lib/auth";
import {
  createTicket,
  getTicket,
  getTicketByNumero,
  insertMessage,
  listAssegnatariTicket,
  updateTicket,
} from "@/lib/tickets";
import { createNotification } from "@/lib/notifications";
import { puoVedereCasella } from "@/lib/caselle";
import { registra } from "@/lib/registro";
import { completaContatti } from "@/lib/contatti";
import { trovaClienteDaEmail } from "@/lib/clienti-contatti";
import { analizzaCorpoEmail } from "@/lib/email-body";
import { spostaAllegatiInboxAMessaggio } from "@/lib/allegati-inbox";
import {
  contenutoMessaggioInbox,
  leggiRigaInbox,
  leggiThreadInbox,
  type RigaThreadInbox,
} from "@/lib/inbox-thread";
import type { Priorita } from "@/lib/types";

export const dynamic = "force-dynamic";

type Azione =
  | "crea_ticket"
  | "aggancia"
  | "ignora"
  | "recupera"
  | "gestisci"
  | "ripristina";

// Azioni umane sulla posta in arrivo. Valgono sull'intero thread: creare o
// agganciare un ticket dalla conversazione porta con se' anche le risposte
// collegate, cosi' non restano orfane in "Da verificare".
export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const body = (await request.json().catch(() => ({}))) as {
    azione?: Azione;
    ticketId?: string;
  };

  const azione = body.azione;
  if (
    !azione ||
    ![
      "crea_ticket",
      "aggancia",
      "ignora",
      "recupera",
      "gestisci",
      "ripristina",
    ].includes(azione)
  ) {
    return NextResponse.json({ error: "Azione non valida." }, { status: 400 });
  }

  const riga = await leggiRigaInbox(params.id);
  if (!riga) {
    return NextResponse.json({ error: "Email non trovata." }, { status: 404 });
  }
  if (!(await puoVedereCasella(auth.operatore, riga.casella_id))) {
    return NextResponse.json({ error: "Email non trovata." }, { status: 404 });
  }

  const correttoDa = auth.operatore.id;

  // Archiviazione reversibile della singola email nel client Posta: non
  // modifica lo stato del triage, semplicemente la toglie da "In arrivo" e
  // la sposta in "Gestite" (ripristinabile).
  if (azione === "gestisci" || azione === "ripristina") {
    try {
      const adesso = azione === "gestisci" ? new Date().toISOString() : null;
      await db
        .prepare(
          `UPDATE email_inbox
           SET gestita_il = @gestita_il,
               gestito_da = @gestito_da
           WHERE id = @id`
        )
        .run({
          id: riga.id,
          gestita_il: adesso,
          gestito_da: azione === "gestisci" ? correttoDa : null,
        });
      await registra({
        operatoreId: correttoDa,
        azione: azione === "gestisci" ? "triage.gestisci" : "triage.ripristina",
        entita: "email_inbox",
        entitaId: params.id,
        dettagli: { casella_id: riga.casella_id },
      });
      return NextResponse.json({ ok: true, gestita_il: adesso });
    } catch (err) {
      console.error("POST /api/inbox/[id]/azione", azione, err);
      return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
    }
  }

  const thread = await leggiThreadInbox(riga);
  const radice = riga.thread_root_id || riga.message_id;
  const messaggiDaProcessare = thread.filter(
    (r) => !r.ticket_id && r.stato_triage !== "ignora"
  );

  try {
    if (azione === "crea_ticket") {
      if (riga.ticket_id || thread.some((r) => r.ticket_id)) {
        return NextResponse.json(
          { error: "Questa conversazione ha gia' un ticket collegato." },
          { status: 409 }
        );
      }
      const messaggi = messaggiDaProcessare.length > 0 ? messaggiDaProcessare : [riga];
      const prima = messaggi[0];
      const ultima = messaggi[messaggi.length - 1];

      const cliente = await trovaClienteDaEmail(prima.from_email);
      const contatto = prima.from_nome || prima.from_email;
      const contatti = completaContatti(
        { contatto, email: prima.from_email, telefono: null },
        contatto,
        messaggi.map((m) => m.body_text ?? "").join(" ")
      );
      const descrizioneRaw =
        prima.body_text || prima.body_preview || prima.subject || "(nessun contenuto)";
      const descrizione = analizzaCorpoEmail(descrizioneRaw).testo || descrizioneRaw;

      const messaggiConId = messaggi.map((r) => ({
        id: crypto.randomUUID(),
        ruolo: "user" as const,
        contenuto: contenutoMessaggioInbox(r),
        data_creazione: r.data_creazione,
        email_message_id: r.message_id,
      }));

      const ticket = await createTicket({
        canale: "email",
        cliente: cliente?.cliente.ragione_sociale ?? contatto,
        cliente_id: cliente?.cliente.id ?? null,
        contatto: contatti.contatto,
        telefono: contatti.telefono,
        email: contatti.email ?? prima.from_email,
        modulo_software: "Generico",
        sommario_problema: (ultima.subject || prima.subject || "Email senza oggetto").slice(0, 120),
        descrizione_dettagliata: descrizione,
        priorita: "MEDIA" as Priorita,
        note: `[triage] Creato manualmente da Posta in arrivo. Esito AI: ${riga.esito_ai ?? "n/d"} (${riga.confidenza ?? "?"}) - ${riga.motivo ?? ""}`,
        operatore_id: correttoDa,
        messaggi: messaggiConId,
      });

      for (let i = 0; i < messaggi.length; i++) {
        await spostaAllegatiInboxAMessaggio(
          messaggi[i].message_id,
          messaggiConId[i].id,
          ticket.id
        );
      }

      await aggiornaRigheThread(messaggi, {
        ticket_id: ticket.id,
        stato: "processata",
        stato_triage: "ticket",
        ticket_suggerito_id: null,
        correzione_umana: "crea_ticket",
        corretto_da: correttoDa,
      });

      await createNotification({
        titolo: "Ticket creato da email",
        messaggio: `${ticket.numero} - ${ticket.sommario_problema} (${ticket.cliente})`,
        ticket_id: ticket.id,
        tipo: "nuovo_ticket",
      });

      await registra({
        operatoreId: correttoDa,
        azione: "triage.crea_ticket",
        entita: "email_inbox",
        entitaId: params.id,
        dettagli: {
          ticket_id: ticket.id,
          esito_ai: riga.esito_ai,
          messaggi_thread: messaggi.length,
        },
      });

      return NextResponse.json({
        ok: true,
        ticketId: ticket.id,
        numero: ticket.numero,
        messaggi: messaggi.length,
      });
    }

    if (azione === "aggancia") {
      const ticketId = typeof body.ticketId === "string" ? body.ticketId.trim() : "";
      if (!ticketId) {
        return NextResponse.json(
          { error: "ticketId obbligatorio per agganciare." },
          { status: 400 }
        );
      }
      let ticket = await getTicket(ticketId);
      if (!ticket) {
        const perNumero = await getTicketByNumero(ticketId);
        if (perNumero) ticket = await getTicket(perNumero.id);
      }
      if (!ticket) {
        return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
      }
      const ticketIdReale = ticket.id;
      const messaggi = messaggiDaProcessare.length > 0 ? messaggiDaProcessare : [riga];

      for (const m of messaggi) {
        const messaggioId = await insertMessage(ticketIdReale, {
          ruolo: "user",
          contenuto: contenutoMessaggioInbox(m),
          data_creazione: m.data_creazione,
          email_message_id: m.message_id,
        });
        await spostaAllegatiInboxAMessaggio(m.message_id, messaggioId, ticketIdReale);
      }

      let riaperto = false;
      if (ticket.stato === "CHIUSO" || ticket.stato === "RISOLTO") {
        await updateTicket(ticketIdReale, { stato: "IN_CORSO" }, ticket, {
          operatoreId: correttoDa,
          operatore: auth.operatore.nome,
        });
        riaperto = true;
        const assegnatari = await listAssegnatariTicket(ticketIdReale);
        const destinatariRiapertura: Array<string | null> =
          assegnatari.length > 0
            ? assegnatari.map((a) => a.id)
            : ticket.operatore_id
              ? [String(ticket.operatore_id)]
              : [null];
        for (const destinatario of destinatariRiapertura) {
          await createNotification({
            titolo: "Ticket riaperto dalla posta in arrivo",
            messaggio: `${ticket.numero} - ${ticket.sommario_problema} (${riga.from_email})`,
            ticket_id: ticketIdReale,
            tipo: "riapertura",
            destinatario_id: destinatario,
          });
        }
      }

      await aggiornaRigheThread(messaggi, {
        ticket_id: ticketIdReale,
        stato: "processata",
        stato_triage: "ticket",
        ticket_suggerito_id: null,
        correzione_umana: "aggancia",
        corretto_da: correttoDa,
      });

      await registra({
        operatoreId: correttoDa,
        azione: "triage.aggancia",
        entita: "email_inbox",
        entitaId: params.id,
        dettagli: {
          ticket_id: ticketId,
          riaperto,
          esito_ai: riga.esito_ai,
          messaggi_thread: messaggi.length,
        },
      });

      return NextResponse.json({
        ok: true,
        ticketId: ticketIdReale,
        numero: ticket.numero,
        riaperto,
        messaggi: messaggi.length,
      });
    }

    if (azione === "ignora") {
      const daIgnorare = thread.filter((r) => !r.ticket_id);
      await aggiornaRigheThread(daIgnorare, {
        stato: "ignorata",
        stato_triage: "ignora",
        ticket_suggerito_id: null,
        correzione_umana: "ignora",
        corretto_da: correttoDa,
      });

      await registra({
        operatoreId: correttoDa,
        azione: "triage.ignora",
        entita: "email_inbox",
        entitaId: params.id,
        dettagli: { esito_ai: riga.esito_ai, messaggi_thread: daIgnorare.length },
      });

      return NextResponse.json({ ok: true });
    }

    // recupera: riporta il thread ignorato nella coda "Da verificare".
    const daRecuperare = thread.filter(
      (r) => !r.ticket_id && r.stato_triage === "ignora"
    );
    await aggiornaRigheThread(daRecuperare.length > 0 ? daRecuperare : [riga], {
      stato: "processata",
      stato_triage: "da_verificare",
      correzione_umana: "recupera",
      corretto_da: correttoDa,
    });

    await registra({
      operatoreId: correttoDa,
      azione: "triage.recupera",
      entita: "email_inbox",
      entitaId: params.id,
      dettagli: { messaggi_thread: daRecuperare.length },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/inbox/[id]/azione", azione, err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

async function aggiornaRigheThread(
  righe: RigaThreadInbox[],
  patch: {
    ticket_id?: string | null;
    stato?: string;
    stato_triage?: string;
    ticket_suggerito_id?: string | null;
    correzione_umana?: string | null;
    corretto_da?: string | null;
  }
): Promise<void> {
  if (righe.length === 0) return;
  const statements = righe.map((r) => ({
    sql: `UPDATE email_inbox
          SET ticket_id = COALESCE(@ticket_id, ticket_id),
              stato = COALESCE(@stato, stato),
              stato_triage = COALESCE(@stato_triage, stato_triage),
              ticket_suggerito_id = @ticket_suggerito_id,
              correzione_umana = COALESCE(@correzione_umana, correzione_umana),
              corretto_da = COALESCE(@corretto_da, corretto_da)
          WHERE id = @id`,
    params: {
      id: r.id,
      ticket_id: patch.ticket_id === undefined ? null : patch.ticket_id,
      stato: patch.stato ?? null,
      stato_triage: patch.stato_triage ?? null,
      ticket_suggerito_id:
        patch.ticket_suggerito_id === undefined ? r.ticket_suggerito_id : patch.ticket_suggerito_id,
      correzione_umana: patch.correzione_umana ?? null,
      corretto_da: patch.corretto_da ?? null,
    },
  }));
  await db.batch(statements);
}
