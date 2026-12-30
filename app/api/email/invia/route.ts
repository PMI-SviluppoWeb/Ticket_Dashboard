import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { join } from "path";
import { db } from "@/lib/db";
import { richiediOperatore } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { getCasella, getCasellaDefault, puoVedereCasella } from "@/lib/caselle";
import { emailValida } from "@/lib/contatti";
import { logEmail } from "@/lib/email-log";
import { registra } from "@/lib/registro";
import {
  collegaAllegatiTemporanei,
  prendiAllegatiTemporanei,
} from "@/lib/allegati-file";

export const dynamic = "force-dynamic";

const UPLOADS_DIR = join(process.cwd(), "uploads");

function testoInHtml(testo: string): string {
  const escape = testo
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.5">${escape.replace(/\r?\n/g, "<br>")}</div>`;
}

function oggettoRisposta(oggetto: string): string {
  return /^\s*(re|r|rif)\s*:/i.test(oggetto) ? oggetto : `Re: ${oggetto}`;
}

// Invio email dal client Posta: nuovo messaggio o risposta a una email in
// arrivo. Non richiede un ticket; se il messaggio e' una risposta a un'email
// collegata a un ticket, tiene sincronizzato anche l'email_log del ticket.
export async function POST(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const body = (await request.json().catch(() => ({}))) as {
      casellaId?: string;
      a?: string;
      oggetto?: string;
      messaggio?: string;
      allegati?: string[];
      rispondiA?: string;
      segnaGestita?: boolean;
    };

    const destinatario = String(body.a ?? "").trim();
    const messaggio = String(body.messaggio ?? "").trim();
    const allegatiIds = Array.isArray(body.allegati)
      ? Array.from(
          new Set(
            body.allegati.filter((x): x is string => typeof x === "string" && !!x)
          )
        )
      : [];

    if (!emailValida(destinatario)) {
      return NextResponse.json(
        { error: "Indirizzo del destinatario non valido." },
        { status: 400 }
      );
    }
    if (!messaggio && allegatiIds.length === 0) {
      return NextResponse.json(
        { error: "Scrivi un messaggio o aggiungi almeno un allegato." },
        { status: 400 }
      );
    }
    if (allegatiIds.length > 20) {
      return NextResponse.json(
        { error: "Puoi allegare al massimo 20 file." },
        { status: 400 }
      );
    }

    let rigaRisposta: {
      id: string;
      message_id: string;
      subject: string;
      casella_id: string | null;
      thread_root_id: string | null;
      in_reply_to: string | null;
      riferimenti: string | null;
      ticket_id: string | null;
    } | null = null;

    if (body.rispondiA) {
      const row = await db
        .prepare(
          `SELECT id, message_id, subject, casella_id, thread_root_id,
                  in_reply_to, riferimenti, ticket_id
           FROM email_inbox WHERE id = ?`
        )
        .get(body.rispondiA);
      if (!row) {
        return NextResponse.json({ error: "Email da rispondere non trovata." }, { status: 404 });
      }
      if (
        !(await puoVedereCasella(
          auth.operatore,
          row.casella_id ? String(row.casella_id) : null
        ))
      ) {
        return NextResponse.json({ error: "Email da rispondere non trovata." }, { status: 404 });
      }
      rigaRisposta = {
        id: String(row.id),
        message_id: String(row.message_id),
        subject: String(row.subject ?? ""),
        casella_id: row.casella_id ? String(row.casella_id) : null,
        thread_root_id: row.thread_root_id ? String(row.thread_root_id) : null,
        in_reply_to: row.in_reply_to ? String(row.in_reply_to) : null,
        riferimenti: row.riferimenti ? String(row.riferimenti) : null,
        ticket_id: row.ticket_id ? String(row.ticket_id) : null,
      };
    }

    const casellaRichiesta = (body.casellaId || rigaRisposta?.casella_id || "").trim();
    const casella = casellaRichiesta
      ? await getCasella(casellaRichiesta)
      : await getCasellaDefault();
    if (!casella || !casella.abilitata) {
      return NextResponse.json(
        { error: "Scegli una casella mittente abilitata." },
        { status: 400 }
      );
    }
    if (!(await puoVedereCasella(auth.operatore, casella.id))) {
      return NextResponse.json(
        { error: "Non hai accesso a questa casella email." },
        { status: 403 }
      );
    }

    const oggetto = String(
      body.oggetto ?? (rigaRisposta ? oggettoRisposta(rigaRisposta.subject) : "")
    ).trim();
    if (!oggetto) {
      return NextResponse.json({ error: "L'oggetto è obbligatorio." }, { status: 400 });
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

    const riferimenti: string[] = [];
    if (rigaRisposta) {
      if (rigaRisposta.riferimenti) {
        riferimenti.push(
          ...rigaRisposta.riferimenti
            .split(/\s+/)
            .map((x) => x.trim())
            .filter(Boolean)
        );
      }
      if (rigaRisposta.in_reply_to) riferimenti.push(rigaRisposta.in_reply_to);
      riferimenti.push(rigaRisposta.message_id);
    }

    const html = testoInHtml(messaggio);
    const result = await sendEmail({
      to: destinatario,
      subject: oggetto,
      html,
      attachments: emailAttachments.length > 0 ? emailAttachments : undefined,
      casellaId: casella.id,
      inReplyTo: rigaRisposta?.message_id ?? null,
      riferimenti: Array.from(new Set(riferimenti)),
    });

    const uscitaId = randomUUID();
    const adesso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO email_uscita
           (id, casella_id, operatore_id, destinatario, oggetto, corpo_testo,
            corpo_html, thread_root_id, in_reply_to, riferimenti, message_id,
            ticket_id, stato, errore, data_creazione)
         VALUES (@id, @casella_id, @operatore_id, @destinatario, @oggetto,
                 @corpo_testo, @corpo_html, @thread_root_id, @in_reply_to,
                 @riferimenti, @message_id, @ticket_id, @stato, @errore,
                 @data_creazione)`
      )
      .run({
        id: uscitaId,
        casella_id: casella.id,
        operatore_id: auth.operatore.id,
        destinatario,
        oggetto,
        corpo_testo: messaggio,
        corpo_html: html,
        thread_root_id:
          rigaRisposta?.thread_root_id ?? rigaRisposta?.message_id ?? null,
        in_reply_to: rigaRisposta?.message_id ?? null,
        riferimenti: riferimenti.length > 0 ? riferimenti.join(" ") : null,
        message_id: result.messageId ?? null,
        ticket_id: rigaRisposta?.ticket_id ?? null,
        stato: result.ok ? "inviata" : "errore",
        errore: result.error ?? null,
        data_creazione: adesso,
      });

    if (result.ok && allegatiIds.length > 0) {
      await collegaAllegatiTemporanei(
        allegatiIds,
        "email",
        uscitaId,
        rigaRisposta?.ticket_id ?? null
      );
    }

    if (result.ok && rigaRisposta?.ticket_id) {
      try {
        await logEmail({
          ticket_id: rigaRisposta.ticket_id,
          tipo: "manuale",
          destinatario,
          oggetto,
          corpo: html,
          corpo_testo: messaggio,
          stato: "inviata",
          errore: null,
          message_id: result.messageId ?? null,
        });
      } catch (err) {
        console.error("Log email ticket fallito (invio comunque riuscito):", err);
      }
    }

    if (result.ok && body.segnaGestita && rigaRisposta) {
      await db
        .prepare(
          `UPDATE email_inbox
           SET gestita_il = @adesso, gestito_da = @operatore
           WHERE id = @id`
        )
        .run({
          adesso,
          operatore: auth.operatore.id,
          id: rigaRisposta.id,
        });
    }

    if (result.ok) {
      await registra({
        operatoreId: auth.operatore.id,
        azione: "email.inviata",
        entita: "email_uscita",
        entitaId: uscitaId,
        dettagli: {
          casella_id: casella.id,
          destinatario,
          ticket_id: rigaRisposta?.ticket_id ?? null,
          risposta: Boolean(rigaRisposta),
        },
      });
      return NextResponse.json({ ok: true, id: uscitaId, messageId: result.messageId ?? null });
    }

    return NextResponse.json(
      { error: `Errore invio email: ${result.error ?? "sconosciuto"}` },
      { status: 502 }
    );
  } catch (err) {
    console.error("POST /api/email/invia", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
