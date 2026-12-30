import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { puoVedereCasella } from "@/lib/caselle";
import { richiediOperatore } from "@/lib/auth";
import { htmlToPlainText } from "@/lib/email-body";
import {
  dettaglioThreadInbox,
  leggiThreadInbox,
  type RigaThreadInbox,
} from "@/lib/inbox-thread";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Dettaglio di una singola email in arrivo. Serve alla Posta in arrivo per
// mostrare il messaggio completo prima di decidere se creare il ticket.
// Il corpo HTML non viene restituito al client: viene convertito in testo
// (niente HTML non fidato renderizzato nell'app).
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const row = await db
      .prepare(
        `SELECT i.id, i.message_id, i.from_email, i.from_nome, i.subject,
                i.body_preview, i.body_text, i.body_html, i.ticket_id, i.ticket_suggerito_id,
                i.thread_root_id, i.casella_id,
                i.stato, i.stato_triage, i.esito_ai, i.confidenza, i.motivo,
                i.in_reply_to, i.riferimenti, i.correzione_umana, i.corretto_da,
                i.gestita_il, i.gestito_da, i.data_creazione,
                t.numero AS numero_ticket,
                ts.numero AS numero_ticket_suggerito,
                c.etichetta AS casella_etichetta,
                c.indirizzo AS casella_indirizzo
         FROM email_inbox i
         LEFT JOIN tickets t ON t.id = i.ticket_id
         LEFT JOIN tickets ts ON ts.id = i.ticket_suggerito_id
         LEFT JOIN caselle_email c ON c.id = i.casella_id
         WHERE i.id = ?`
      )
      .get(params.id);

    if (!row) {
      const uscita = await db
        .prepare(
          `SELECT u.id, u.message_id, u.destinatario, u.oggetto, u.corpo_testo, u.corpo_html,
                  u.casella_id, u.operatore_id, u.stato, u.errore, u.data_creazione,
                  c.etichetta AS casella_etichetta, c.indirizzo AS casella_indirizzo
           FROM email_uscita u
           LEFT JOIN caselle_email c ON c.id = u.casella_id
           WHERE u.id = ?`
        )
        .get(params.id);
      if (!uscita) {
        return NextResponse.json({ error: "Email non trovata." }, { status: 404 });
      }
      if (
        !(await puoVedereCasella(
          auth.operatore,
          uscita.casella_id ? String(uscita.casella_id) : null
        ))
      ) {
        return NextResponse.json({ error: "Email non trovata." }, { status: 404 });
      }
      const testoUscita = String(uscita.corpo_testo ?? "").trim();
      const htmlUscita = uscita.corpo_html ? String(uscita.corpo_html) : "";
      return NextResponse.json({
        email: {
          id: String(uscita.id),
          message_id: String(uscita.message_id ?? ""),
          from_email: uscita.casella_indirizzo ? String(uscita.casella_indirizzo) : "",
          from_nome: uscita.casella_etichetta ? String(uscita.casella_etichetta) : null,
          subject: String(uscita.oggetto ?? ""),
          body_preview: null,
          body_text:
            testoUscita || (htmlUscita ? htmlToPlainText(htmlUscita) : ""),
          body_html: htmlUscita || null,
          body_html_disponibile: Boolean(htmlUscita),
          html_convertito: !testoUscita && Boolean(htmlUscita),
          inviata: true,
          destinatario: String(uscita.destinatario ?? ""),
          ticket_id: null,
          numero_ticket: null,
          ticket_suggerito_id: null,
          numero_ticket_suggerito: null,
          thread_root_id: null,
          thread_count: 1,
          thread: [
            {
              id: String(uscita.id),
              message_id: String(uscita.message_id ?? ""),
              from_email: uscita.casella_indirizzo
                ? String(uscita.casella_indirizzo)
                : "",
              from_nome: uscita.casella_etichetta
                ? String(uscita.casella_etichetta)
                : "Inviati",
              subject: String(uscita.oggetto ?? ""),
              body_text:
                testoUscita || (htmlUscita ? htmlToPlainText(htmlUscita) : ""),
              body_preview: null,
              data_creazione: String(uscita.data_creazione),
              allegati: [],
              e_risposta: true,
              inviata: true,
            },
          ],
          ticket_suggeriti: [],
          casella_id: uscita.casella_id ? String(uscita.casella_id) : null,
          casella_etichetta: uscita.casella_etichetta
            ? String(uscita.casella_etichetta)
            : null,
          casella_indirizzo: uscita.casella_indirizzo
            ? String(uscita.casella_indirizzo)
            : null,
          stato: String(uscita.stato ?? "inviata"),
          stato_triage: "inviata",
          esito_ai: null,
          confidenza: null,
          motivo: null,
          in_reply_to: null,
          riferimenti: null,
          correzione_umana: null,
          corretto_da: null,
          gestita_il: null,
          gestito_da: null,
          data_creazione: String(uscita.data_creazione),
        },
      });
    }

    // Accesso: l'admin vede tutto; l'operatore solo le caselle assegnate.
    // 404 (non 403) per non confermare l'esistenza di email non accessibili.
    if (
      !(await puoVedereCasella(
        auth.operatore,
        row.casella_id ? String(row.casella_id) : null
      ))
    ) {
      return NextResponse.json({ error: "Email non trovata." }, { status: 404 });
    }

    // Corpo COMPLETO: nessun taglio di citazioni/inoltri. Nel client Posta
    // l'utente deve vedere esattamente tutto il messaggio ricevuto.
    const bodyText = String(row.body_text ?? "").trim();
    const bodyHtml = row.body_html ? String(row.body_html) : "";
    const testoCompleto =
      bodyText ||
      (bodyHtml ? htmlToPlainText(bodyHtml) : String(row.body_preview ?? ""));
    const threadRows = await leggiThreadInbox(row as unknown as RigaThreadInbox);
    const { messaggi, ticketSuggeriti } = await dettaglioThreadInbox(threadRows);

    // Risposte inviate dal client Posta nello stesso thread.
    const radiceThread = String(row.thread_root_id || row.message_id || "");
    const risposteUscita = await db
      .prepare(
        `SELECT u.id, u.message_id, u.oggetto, u.corpo_testo, u.data_creazione,
                c.indirizzo AS casella_indirizzo, c.etichetta AS casella_etichetta
         FROM email_uscita u
         LEFT JOIN caselle_email c ON c.id = u.casella_id
         WHERE u.thread_root_id = @radice
         ORDER BY u.data_creazione ASC`
      )
      .all({ radice: radiceThread });
    const messaggiCompleti = [
      ...messaggi,
      ...(risposteUscita as unknown as Array<{
        id: string;
        message_id: string | null;
        oggetto: string;
        corpo_testo: string | null;
        data_creazione: string;
        casella_indirizzo: string | null;
        casella_etichetta: string | null;
      }>).map((u) => ({
        id: u.id,
        message_id: u.message_id ?? "",
        from_email: u.casella_indirizzo ?? "",
        from_nome: u.casella_etichetta ?? "Inviati",
        subject: u.oggetto,
        body_text: u.corpo_testo ?? "",
        body_preview: null,
        data_creazione: u.data_creazione,
        allegati: [],
        e_risposta: true,
        inviata: true,
      })),
    ].sort((a, b) => String(a.data_creazione).localeCompare(String(b.data_creazione)));

    return NextResponse.json({
      email: {
        id: String(row.id),
        message_id: String(row.message_id),
        from_email: String(row.from_email),
        from_nome: row.from_nome ? String(row.from_nome) : null,
        subject: String(row.subject),
        body_preview: row.body_preview ? String(row.body_preview) : null,
        body_text: testoCompleto,
        body_html: bodyHtml || null,
        body_html_disponibile: Boolean(bodyHtml),
        html_convertito: !bodyText && Boolean(bodyHtml),
        inviata: false,
        destinatario: null,
        gestita_il: row.gestita_il ? String(row.gestita_il) : null,
        gestito_da: row.gestito_da ? String(row.gestito_da) : null,
        ticket_id: row.ticket_id ? String(row.ticket_id) : null,
        numero_ticket: row.numero_ticket ? String(row.numero_ticket) : null,
        ticket_suggerito_id: row.ticket_suggerito_id ? String(row.ticket_suggerito_id) : null,
        numero_ticket_suggerito: row.numero_ticket_suggerito
          ? String(row.numero_ticket_suggerito)
          : null,
        thread_root_id: row.thread_root_id ? String(row.thread_root_id) : null,
        thread_count: messaggiCompleti.length,
        thread: messaggiCompleti,
        ticket_suggeriti: ticketSuggeriti,
        casella_id: row.casella_id ? String(row.casella_id) : null,
        casella_etichetta: row.casella_etichetta ? String(row.casella_etichetta) : null,
        casella_indirizzo: row.casella_indirizzo ? String(row.casella_indirizzo) : null,
        stato: String(row.stato),
        stato_triage: row.stato_triage ? String(row.stato_triage) : null,
        esito_ai: row.esito_ai ? String(row.esito_ai) : null,
        confidenza: row.confidenza != null ? Number(row.confidenza) : null,
        motivo: row.motivo ? String(row.motivo) : null,
        in_reply_to: row.in_reply_to ? String(row.in_reply_to) : null,
        riferimenti: row.riferimenti ? String(row.riferimenti) : null,
        correzione_umana: row.correzione_umana ? String(row.correzione_umana) : null,
        corretto_da: row.corretto_da ? String(row.corretto_da) : null,
        data_creazione: String(row.data_creazione),
      },
    });
  } catch (err) {
    console.error("GET /api/inbox/[id]", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
