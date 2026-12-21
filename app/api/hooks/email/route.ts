import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import { db } from "@/lib/db";
import { createTicket, getTicket, insertMessage, listAssegnatariTicket, updateTicket } from "@/lib/tickets";
import { createNotification, destinatariEmailCasella, listaAdminAttivi } from "@/lib/notifications";
import { sendEmail } from "@/lib/email";
import { emailAutoReply } from "@/lib/email-templates";
import { logEmail } from "@/lib/email-log";
import { linkTrackingTicket } from "@/lib/tracking";
import { classifyEmail, regoleTriage } from "@/lib/email-classifier";
import { completaContatti } from "@/lib/contatti";
import { configTriageCasella } from "@/lib/caselle";
import { mittenteInterno } from "@/lib/email-interni-config";
import { mittenteIgnorato } from "@/lib/email-ignorati-config";
import { trovaClienteDaEmail } from "@/lib/clienti-contatti";
import {
  estraiRiferimenti,
  normalizzaMessageId,
  risolviRadiceThread,
  risolviThread,
} from "@/lib/threading";
import { estensione, mimeDaNome, nomeOriginaleSicuro } from "@/lib/allegati";
import { salvaAllegatiInbox } from "@/lib/allegati-inbox";
import { registra } from "@/lib/registro";
import { corpoTroppoGrande } from "@/lib/http-guard";
import type { Priorita } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPLOADS_DIR = join(process.cwd(), "uploads");
const MAX_ALLEGATO_BYTES = 10 * 1024 * 1024;

interface AllegatoIngresso {
  filename: string;
  // Contenuto base64: il worker legge il MIME e lo serializza.
  contentBase64: string;
  contentType?: string;
}

interface IncomingEmail {
  messageId: string;
  from: string;
  fromName?: string;
  subject: string;
  body: string;
  bodyHtml?: string;
  date?: string;
  casellaId?: string;
  // Header utili al triage (Auto-Submitted, Precedence, List-Unsubscribe).
  headers?: Record<string, string>;
  // Threading.
  inReplyTo?: string;
  references?: string;
  attachments?: AllegatoIngresso[];
}

// Fail-closed: in produzione un WEBHOOK_SECRET mancante blocca tutto.
function verificaSegreto(request: Request): { ok: true } | { ok: false; status: number; error: string } {
  const segreto = process.env.WEBHOOK_SECRET;
  if (!segreto) {
    if (process.env.NODE_ENV === "production") {
      return { ok: false, status: 503, error: "WEBHOOK_SECRET non configurata sul server." };
    }
    return { ok: true };
  }
  const ricevuto = request.headers.get("x-webhook-secret") ?? "";
  const a = Buffer.from(segreto, "utf8");
  const b = Buffer.from(ricevuto, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "Segreto webhook non valido." };
  }
  return { ok: true };
}

async function trovaCliente(email: string): Promise<{ id: string; nome: string } | null> {
  const esito = await trovaClienteDaEmail(email);
  if (!esito) return null;
  return { id: esito.cliente.id, nome: esito.cliente.ragione_sociale };
}

async function idOperatorePerNome(nome: string | null): Promise<string | null> {
  if (!nome) return null;
  const row = await db.prepare(`SELECT id FROM operatori WHERE nome = ?`).get(nome);
  return row ? String(row.id) : null;
}

// Salva gli allegati arrivati per email nella tabella dedicata (non in
// `allegati`, che richiede una nota tecnica). Stesse regole MIME dei caricamenti.
async function salvaAllegatiInArrivo(
  allegati: AllegatoIngresso[] | undefined,
  ticketId: string,
  messaggioId: string
): Promise<number> {
  if (!allegati || allegati.length === 0) return 0;
  await mkdir(UPLOADS_DIR, { recursive: true });
  let salvati = 0;

  for (const a of allegati) {
    if (!a || typeof a.filename !== "string" || typeof a.contentBase64 !== "string") continue;
    let buffer: Buffer;
    try {
      buffer = Buffer.from(a.contentBase64, "base64");
    } catch {
      continue;
    }
    if (buffer.length === 0 || buffer.length > MAX_ALLEGATO_BYTES) continue;

    const nomeOriginale = nomeOriginaleSicuro(a.filename);
    const mime = mimeDaNome(nomeOriginale);
    if (!mime) continue; // tipo non ammesso: si scarta, non si serve mai

    const id = crypto.randomUUID();
    const ext = estensione(nomeOriginale);
    const nomeFile = `${id}.${ext}`;
    try {
      await writeFile(join(UPLOADS_DIR, nomeFile), buffer);
      await db
        .prepare(
          `INSERT INTO allegati_messaggi
             (id, messaggio_id, ticket_id, nome_file, nome_originale, dimensione, tipo_mime, data_creazione)
           VALUES (@id, @messaggio_id, @ticket_id, @nome_file, @nome_originale, @dimensione, @tipo_mime, @data_creazione)`
        )
        .run({
          id,
          messaggio_id: messaggioId,
          ticket_id: ticketId,
          nome_file: nomeFile,
          nome_originale: nomeOriginale,
          dimensione: buffer.length,
          tipo_mime: mime,
          data_creazione: new Date().toISOString(),
        });
      salvati += 1;
    } catch (err) {
      console.error("Allegato in ingresso non salvato:", nomeOriginale, err);
    }
  }
  return salvati;
}

// Upsert della riga di posta in arrivo: il secondo tentativo di un UID fallito
// aggiorna la stessa riga invece di duplicarla.
async function salvaInbox(data: {
  messageId: string;
  fromEmail: string;
  fromNome: string | null;
  subject: string;
  bodyPreview: string;
  bodyText: string | null;
  bodyHtml: string | null;
  ticketId: string | null;
  // Candidato unico ma ambiguo: la UI lo mostra come "ticket suggerito".
  ticketSuggeritoId?: string | null;
  // Message-ID della radice del thread (default: il messaggio stesso).
  threadRootId?: string | null;
  casellaId: string | null;
  // Valori ammessi dal CHECK storico della colonna.
  stato: "processata" | "errore" | "ignorata";
  // Esito finale del triage (colonna nuova, additiva).
  statoTriage: "ticket" | "da_verificare" | "ignora";
  esitoAi: string | null;
  confidenza: number | null;
  motivo: string | null;
  inReplyTo: string | null;
  riferimenti: string | null;
  correzioneUmana?: string | null;
}): Promise<string> {
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO email_inbox
         (id, message_id, from_email, from_nome, subject, body_preview, body_text, body_html,
          ticket_id, ticket_suggerito_id, thread_root_id, casella_id, stato, stato_triage, esito_ai, confidenza, motivo, in_reply_to, riferimenti,
          correzione_umana, data_creazione)
       VALUES
         (@id, @message_id, @from_email, @from_nome, @subject, @body_preview, @body_text, @body_html,
          @ticket_id, @ticket_suggerito_id, @thread_root_id, @casella_id, @stato, @stato_triage, @esito_ai, @confidenza, @motivo, @in_reply_to, @riferimenti,
          @correzione_umana, @data_creazione)
       ON CONFLICT (message_id) DO UPDATE SET
         from_email = excluded.from_email,
         from_nome = excluded.from_nome,
         subject = excluded.subject,
         body_preview = excluded.body_preview,
         body_text = excluded.body_text,
         body_html = excluded.body_html,
         ticket_id = excluded.ticket_id,
         ticket_suggerito_id = excluded.ticket_suggerito_id,
         thread_root_id = COALESCE(excluded.thread_root_id, email_inbox.thread_root_id),
         casella_id = excluded.casella_id,
         stato = excluded.stato,
         stato_triage = excluded.stato_triage,
         esito_ai = excluded.esito_ai,
         confidenza = excluded.confidenza,
         motivo = excluded.motivo,
         in_reply_to = excluded.in_reply_to,
         riferimenti = excluded.riferimenti,
         correzione_umana = COALESCE(excluded.correzione_umana, email_inbox.correzione_umana)`
    )
    .run({
      id,
      message_id: data.messageId,
      from_email: data.fromEmail,
      from_nome: data.fromNome,
      subject: data.subject,
      body_preview: data.bodyPreview,
      body_text: data.bodyText,
      body_html: data.bodyHtml,
      ticket_id: data.ticketId,
      ticket_suggerito_id: data.ticketSuggeritoId ?? null,
      thread_root_id: data.threadRootId ?? data.messageId,
      casella_id: data.casellaId,
      stato: data.stato,
      stato_triage: data.statoTriage,
      esito_ai: data.esitoAi,
      confidenza: data.confidenza,
      motivo: data.motivo,
      in_reply_to: data.inReplyTo,
      riferimenti: data.riferimenti,
      correzione_umana: data.correzioneUmana ?? null,
      data_creazione: new Date().toISOString(),
    });
  // In caso di conflitto la riga esistente mantiene il suo id: rileggiamo
  // quello reale, così la notifica punta sempre alla riga giusta.
  const salvata = await db
    .prepare(`SELECT id FROM email_inbox WHERE message_id = ?`)
    .get(data.messageId);
  return salvata?.id ? String(salvata.id) : id;
}

async function notificaEmailDaVerificare(opts: {
  casellaId: string | null;
  titolo: string;
  messaggio: string;
  emailInboxId: string;
}): Promise<void> {
  const destinatari = await destinatariEmailCasella(opts.casellaId);
  for (const destinatario of destinatari) {
    await createNotification({
      titolo: opts.titolo,
      messaggio: opts.messaggio,
      tipo: "triage",
      destinatario_id: destinatario,
      email_inbox_id: opts.emailInboxId,
    });
  }
}

export async function POST(request: Request) {
  try {
    const segreto = verificaSegreto(request);
    if (!segreto.ok) {
      return NextResponse.json({ error: segreto.error }, { status: segreto.status });
    }

    // Il worker allega il contenuto base64 (fino a 10 MB per file): si consente
    // un margine ampio, ma si rifiuta il caso enormemente fuori scala PRIMA di
    // parsare il JSON.
    if (corpoTroppoGrande(request, 25 * 1024 * 1024)) {
      return NextResponse.json({ error: "Payload troppo grande." }, { status: 413 });
    }

    const email: IncomingEmail = await request.json();

    if (!email.messageId || !email.from || !email.subject) {
      return NextResponse.json(
        { error: "Campi obbligatori mancanti: messageId, from, subject." },
        { status: 400 }
      );
    }

    // Deduplicazione: una riga in errore puo' essere ritentata; una gia'
    // processata/ignorata (o in attesa) viene saltata.
    const esistente = await db
      .prepare("SELECT id, stato FROM email_inbox WHERE message_id = ?")
      .get(email.messageId);
    if (esistente && esistente.stato !== "errore") {
      return NextResponse.json({ ok: true, skipped: "duplicato" });
    }

    const inReplyTo =
      normalizzaMessageId(email.inReplyTo) ??
      estraiRiferimenti(email.references).slice(-1)[0] ??
      null;
    const riferimenti = email.references ?? null;
    const casellaId =
      typeof email.casellaId === "string" && email.casellaId ? email.casellaId : null;
    const radiceThread = await risolviRadiceThread({
      messageId: email.messageId,
      inReplyTo,
      riferimenti,
    });
    const threadRootId = radiceThread.rootMessageId;

    // -------------------------------------------------------------------
    // 0. Mittenti interni: non creano ticket.
    // Se la mail e' una risposta dentro un thread, viene agganciata al ticket
    // come messaggio in uscita (ruolo assistant), senza notifiche ne'
    // autorisposte. Se non ha un thread, viene ignorata e registrata.
    // -------------------------------------------------------------------
    if (await mittenteInterno(email.from)) {
      const threadingInterno = await risolviThread({
        inReplyTo,
        riferimenti,
        subject: email.subject,
        fromEmail: email.from,
        consentiTokenSenzaMittente: true,
      });
      const ticketThread = threadingInterno.ticketId;

      if (ticketThread) {
        const ticket = await getTicket(ticketThread);
        if (ticket && !ticket.eliminato_il) {
          // Una copia di un'email che abbiamo gia' inviato e registrato in
          // email_log non va duplicata nei messaggi del ticket.
          const duplicato = await db
            .prepare(
              `SELECT 1 AS uno FROM email_log WHERE ticket_id = ? AND message_id = ?`
            )
            .get([ticket.id, email.messageId]);

          let allegati = 0;
          if (!duplicato) {
            const contenuto = `Risposta inviata da ${email.from}:\n\nOggetto: ${email.subject}\n\n${email.body || "(nessun corpo testuale)"}`;
            const messaggioId = await insertMessage(ticket.id, {
              ruolo: "assistant",
              contenuto,
              data_creazione: new Date().toISOString(),
              email_message_id: email.messageId,
            });
            allegati = await salvaAllegatiInArrivo(
              email.attachments,
              ticket.id,
              messaggioId
            );
          }

          await salvaInbox({
            messageId: email.messageId,
            fromEmail: email.from,
            fromNome: email.fromName ?? null,
            subject: email.subject,
            bodyPreview: (email.body || email.subject).slice(0, 500),
            bodyText: email.body || null,
            bodyHtml: email.bodyHtml ?? null,
            ticketId: ticket.id,
            casellaId,
            stato: "processata",
            statoTriage: "ticket",
            esitoAi: null,
            confidenza: null,
            motivo: duplicato
              ? "Copia di un messaggio interno gia' registrato."
              : "Messaggio interno agganciato al ticket.",
            inReplyTo,
            riferimenti,
            threadRootId,
            correzioneUmana: "interno",
          });

          await registra({
            origine: "sistema",
            azione: duplicato ? "email.interna_duplicata" : "email.interna_agganciata",
            entita: "ticket",
            entitaId: ticket.id,
            dettagli: { message_id: email.messageId, allegati },
          });

          return NextResponse.json({
            ok: true,
            ticket: ticket.numero,
            esito: "interno_agganciato",
            duplicato: Boolean(duplicato),
          });
        }
      }

      await salvaInbox({
        messageId: email.messageId,
        fromEmail: email.from,
        fromNome: email.fromName ?? null,
        subject: email.subject,
        bodyPreview: (email.body || email.subject).slice(0, 500),
        bodyText: email.body || null,
        bodyHtml: email.bodyHtml ?? null,
        ticketId: null,
        casellaId,
        stato: "ignorata",
        statoTriage: "ignora",
        esitoAi: null,
        confidenza: null,
        motivo: "Messaggio inviato da un indirizzo interno.",
        inReplyTo,
        riferimenti,
        threadRootId,
        correzioneUmana: "interno",
      });

      await registra({
        origine: "sistema",
        azione: "email.interna_ignorata",
        entita: "email_inbox",
        entitaId: email.messageId,
        dettagli: { from: email.from, subject: email.subject },
      });

      return NextResponse.json({ ok: true, skipped: "interno" });
    }

    // -------------------------------------------------------------------
    // 0b. Mittenti nell'elenco da ignorare: non creano ticket (es. report
    // automatici del server). Restano visibili in Posta in arrivo -> Ignorate.
    // -------------------------------------------------------------------
    if (await mittenteIgnorato(email.from)) {
      await salvaInbox({
        messageId: email.messageId,
        fromEmail: email.from,
        fromNome: email.fromName ?? null,
        subject: email.subject,
        bodyPreview: (email.body || email.subject).slice(0, 500),
        bodyText: email.body || null,
        bodyHtml: email.bodyHtml ?? null,
        ticketId: null,
        casellaId,
        stato: "ignorata",
        statoTriage: "ignora",
        esitoAi: null,
        confidenza: null,
        motivo: "Mittente nell'elenco da ignorare per la creazione dei ticket.",
        inReplyTo,
        riferimenti,
        threadRootId,
        correzioneUmana: "ignorato",
      });
      await registra({
        origine: "sistema",
        azione: "email.mittente_ignorato",
        entita: "email_inbox",
        entitaId: email.messageId,
        dettagli: { from: email.from, subject: email.subject },
      });
      return NextResponse.json({ ok: true, skipped: "mittente_ignorato" });
    }

    const cliente = await trovaCliente(email.from);

    // -------------------------------------------------------------------
    // 1. Risposta a un ticket esistente (threading)
    // -------------------------------------------------------------------
    const threading = await risolviThread({
      inReplyTo,
      riferimenti,
      subject: email.subject,
      fromEmail: email.from,
    });
    const ticketId = threading.ticketId;

    if (ticketId) {
      const ticket = await getTicket(ticketId);
      if (ticket && !ticket.eliminato_il) {
        const contenuto = `Email ricevuta da ${email.from}:\n\nOggetto: ${email.subject}\n\n${email.body || "(nessun corpo testuale)"}`;
        const messaggioId = await insertMessage(ticketId, {
          ruolo: "user",
          contenuto,
          data_creazione: new Date().toISOString(),
          email_message_id: email.messageId,
        });
        const allegati = await salvaAllegatiInArrivo(
          email.attachments,
          ticketId,
          messaggioId
        );

        let riaperto = false;
        // Destinatari dell'aggiornamento: assegnatario; se il ticket non è
        // assegnato, gli admin. Se non c'è nessun admin attivo si usa il
        // broadcast (destinatario_id NULL).
        const destinatari = ticket.operatore_id
          ? [String(ticket.operatore_id)]
          : await listaAdminAttivi();
        const assegnatari = await listAssegnatariTicket(ticketId);
        const destinatariBase =
          assegnatari.length > 0
            ? assegnatari.map((a) => a.id)
            : destinatari;
        const destinatariNotifica: Array<string | null> =
          destinatariBase.length > 0 ? destinatariBase : [null];

        if (ticket.stato === "CHIUSO" || ticket.stato === "RISOLTO") {
          await updateTicket(
            ticketId,
            { stato: "IN_CORSO" },
            ticket,
            { origine: "sistema", operatore: ticket.operatore }
          );
          riaperto = true;
          for (const destinatario of destinatariNotifica) {
            await createNotification({
              titolo: "Ticket riaperto da una risposta email",
              messaggio: `${ticket.numero} - ${ticket.sommario_problema} (${email.from})`,
              ticket_id: ticketId,
              tipo: "riapertura",
              categoria: "ticket",
              destinatario_id: destinatario,
            });
          }
        } else {
          // Ticket già aperto: l'aggiornamento va notificato comunque, così
          // non si perde la risposta del cliente.
          for (const destinatario of destinatariNotifica) {
            await createNotification({
              titolo: `Nuova email su ${ticket.numero}`,
              messaggio: `${email.from}: ${email.subject}`,
              ticket_id: ticketId,
              tipo: "aggiornamento_ticket",
              categoria: "ticket",
              destinatario_id: destinatario,
            });
          }
        }

        await salvaInbox({
          messageId: email.messageId,
          fromEmail: email.from,
          fromNome: email.fromName ?? null,
          subject: email.subject,
          bodyPreview: (email.body || email.subject).slice(0, 500),
          bodyText: email.body || null,
          bodyHtml: email.bodyHtml ?? null,
          ticketId,
          casellaId,
          stato: "processata",
          statoTriage: "ticket",
          esitoAi: "ticket",
          confidenza: 1,
          motivo: "Risposta agganciata a un ticket esistente.",
          inReplyTo,
          riferimenti,
          threadRootId,
        });

        await registra({
          origine: "sistema",
          azione: "email.agganciata",
          entita: "ticket",
          entitaId: ticketId,
          dettagli: { message_id: email.messageId, riaperto, allegati },
        });

        return NextResponse.json({
          ok: true,
          ticket: ticket.numero,
          esito: "agganciata",
          riaperto,
        });
      }
    }

    // -------------------------------------------------------------------
    // 1b. E' una risposta, ma il thread non e' riconoscibile.
    // Non si crea un ticket nuovo (sarebbe un doppione della conversazione) e
    // non si spreca una chiamata AI: la mail va in "Da verificare" con
    // l'eventuale ticket suggerito. L'umano conferma con "Aggancia a ticket".
    // -------------------------------------------------------------------
    const sembraRispostaAlThread =
      Boolean(inReplyTo) || estraiRiferimenti(riferimenti).length > 0;
    if (sembraRispostaAlThread) {
      const suggerito = threading.suggeritoTicketId ?? radiceThread.rootSuggeritoTicketId ?? null;
      const motivo = suggerito
        ? "Risposta in un thread non riconosciuto: c'e' un ticket suggerito."
        : radiceThread.rootExists
          ? "Risposta in un thread gia' in attesa di verifica."
          : "Risposta in un thread non presente in archivio.";

      const inboxId = await salvaInbox({
        messageId: email.messageId,
        fromEmail: email.from,
        fromNome: email.fromName ?? null,
        subject: email.subject,
        bodyPreview: (email.body || email.subject).slice(0, 500),
        bodyText: email.body || null,
        bodyHtml: email.bodyHtml ?? null,
        ticketId: null,
        ticketSuggeritoId: suggerito,
        threadRootId,
        casellaId,
        stato: "processata",
        statoTriage: "da_verificare",
        esitoAi: "da_verificare",
        confidenza: null,
        motivo,
        inReplyTo,
        riferimenti,
      });
      // Gli allegati delle email in attesa non devono andare persi: restano
      // in uploads/allegati_inbox finche' la conversazione non diventa ticket.
      await salvaAllegatiInbox(email.attachments, email.messageId);

      // Una sola notifica per thread: le risposte successive aggiornano il
      // gruppo in coda senza moltiplicare gli avvisi.
      if (!radiceThread.rootExists || radiceThread.rootStatoTriage !== "da_verificare") {
        await notificaEmailDaVerificare({
          casellaId,
          titolo: "Email da verificare",
          messaggio: `${email.subject} — ${email.from}`,
          emailInboxId: inboxId,
        });
      }

      await registra({
        origine: "sistema",
        azione: "email.risposta_non_riconosciuta",
        entita: "email_inbox",
        entitaId: email.messageId,
        dettagli: {
          from: email.from,
          subject: email.subject,
          motivo_threading: threading.motivo,
          suggerito,
          thread_root_id: threadRootId,
        },
      });

      return NextResponse.json({
        ok: true,
        skipped: "da_verificare",
        suggerito,
      });
    }

    // -------------------------------------------------------------------
    // 2. Triage di un messaggio nuovo
    // -------------------------------------------------------------------
    const config = await configTriageCasella(casellaId);
    const regola = regoleTriage({
      from: email.from,
      subject: email.subject,
      headers: email.headers,
    });

    let classification = await classifyEmail({
      from: email.from,
      subject: email.subject,
      body: email.body,
      bodyHtml: email.bodyHtml,
      headers: email.headers,
    });

    // Mittente in anagrafica: alza la fiducia (il dominio e' noto).
    if (cliente) {
      classification = {
        ...classification,
        confidenza: Math.min(1, classification.confidenza + 0.2),
      };
    }

    const soglia = config.soglia;
    let decisione: "ticket" | "da_verificare" | "ignorata";

    // L'esito dell'AI vale SEMPRE, anche in "osservazione". L'osservazione
    // serve a registrare la classificazione, non a forzare un ticket su una
    // email che il triage ha giudicato da ignorare (era il caso delle email
    // personali/promozionali che finivano comunque in coda).
    if (!config.attivo) {
      decisione = "ticket";
    } else if (classification.esito === "ignora" && classification.confidenza >= soglia) {
      decisione = "ignorata";
    } else if (classification.esito === "ticket" && classification.confidenza >= soglia) {
      decisione = "ticket";
    } else {
      decisione = "da_verificare";
    }

    // Un mittente presente in anagrafica non viene MAI scartato in silenzio:
    // se il triage lo ignora, finisce nella coda "Da verificare". Evita di
    // perdere una richiesta vera finita in un'email dall'aspetto promozionale.
    if (cliente && decisione === "ignorata") {
      decisione = "da_verificare";
    }

    const baseInbox = {
      messageId: email.messageId,
      fromEmail: email.from,
      fromNome: email.fromName ?? null,
      subject: email.subject,
      bodyPreview: (email.body || email.subject).slice(0, 500),
      bodyText: email.body || null,
      bodyHtml: email.bodyHtml ?? null,
      casellaId,
      confidenza: classification.confidenza,
      motivo: regola?.motivo ?? classification.motivo,
      inReplyTo,
      riferimenti,
      threadRootId,
    };

    if (decisione === "ignorata") {
      await salvaInbox({
        ...baseInbox,
        ticketId: null,
        stato: "ignorata",
        statoTriage: "ignora",
        esitoAi: classification.esito,
      });
      await registra({
        origine: "sistema",
        azione: "email.ignorata",
        entita: "email_inbox",
        entitaId: email.messageId,
        dettagli: { from: email.from, subject: email.subject },
      });
      return NextResponse.json({ ok: true, skipped: "ignorata" });
    }

    if (decisione === "da_verificare") {
      const inboxId = await salvaInbox({
        ...baseInbox,
        ticketId: null,
        stato: "processata",
        statoTriage: "da_verificare",
        esitoAi: classification.esito,
      });
      await salvaAllegatiInbox(email.attachments, email.messageId);
      await notificaEmailDaVerificare({
        casellaId,
        titolo: "Email da verificare",
        messaggio: `${email.subject} — ${email.from}`,
        emailInboxId: inboxId,
      });
      await registra({
        origine: "sistema",
        azione: "email.da_verificare",
        entita: "email_inbox",
        entitaId: email.messageId,
        dettagli: { from: email.from, subject: email.subject, confidenza: classification.confidenza },
      });
      return NextResponse.json({ ok: true, skipped: "da_verificare" });
    }

    // -------------------------------------------------------------------
    // 3. Creazione del ticket
    // -------------------------------------------------------------------
    const clienteNome =
      cliente?.nome ?? email.fromName ?? email.from.split("@")[0];
    const contatto = email.fromName || email.from;
    const contatti = completaContatti(
      { contatto, email: email.from, telefono: null },
      contatto,
      email.body
    );

    const priorita: Priorita = config.priorita ?? classification.priorita;
    const operatoreId = await idOperatorePerNome(config.operatore);
    const messaggioId = crypto.randomUUID();

    // Il ragionamento del triage resta in email_inbox/registro, NON nel campo
    // note del ticket: quella nota e' visibile all'operatore come "Risposta
    // Rapida" e non deve contenere testo generato dall'AI.
    const ticket = await createTicket({
      canale: "email",
      cliente: clienteNome,
      contatto: contatti.contatto,
      telefono: contatti.telefono,
      email: contatti.email ?? email.from,
      modulo_software: classification.modulo_suggerito,
      sommario_problema: classification.sommario,
      descrizione_dettagliata: email.body || email.subject,
      priorita,
      operatore_id: operatoreId,
      cliente_id: cliente?.id ?? null,
      messaggi: [
        {
          id: messaggioId,
          ruolo: "user",
          contenuto: `Email ricevuta da ${email.from}:\n\nOggetto: ${email.subject}\n\n${email.body || "(nessun corpo testuale)"}`,
          data_creazione: new Date().toISOString(),
          email_message_id: email.messageId,
        },
      ],
    });

    const allegati = await salvaAllegatiInArrivo(email.attachments, ticket.id, messaggioId);

    await salvaInbox({
      ...baseInbox,
      ticketId: ticket.id,
      stato: "processata",
      statoTriage: "ticket",
      esitoAi: classification.esito,
    });

    const prioritaLabel = priorita === "ALTA" ? " ALTA" : "";
    await createNotification({
      titolo: `Nuovo ticket da email${prioritaLabel}`,
      messaggio: `${ticket.numero} - ${classification.sommario} (${clienteNome})`,
      ticket_id: ticket.id,
      tipo: "nuovo_ticket",
      destinatario_id: operatoreId,
    });

    // Autorisposta: cita il messaggio appena ricevuto cosi' la prossima
    // risposta del cliente resta nello stesso thread.
    const autoReplyHtml = emailAutoReply({
      numero: ticket.numero,
      cliente: clienteNome,
      oggettoOriginale: email.subject,
      link: await linkTrackingTicket(ticket.id),
    });
    const replySubject = `[Support Desk] ${ticket.numero} - Ricevuto la tua richiesta`;
    const replyResult = await sendEmail({
      to: email.from,
      subject: replySubject,
      html: autoReplyHtml,
      casellaId: casellaId ?? undefined,
      ticketId: ticket.id,
      inReplyTo: normalizzaMessageId(email.messageId),
      autoSubmitted: "auto-replied",
    });
    if (replyResult.skipped) {
      await registra({
        origine: "sistema",
        azione: "email.autoriposta_disattivata",
        entita: "ticket",
        entitaId: ticket.id,
        dettagli: { motivo: "EMAIL_AUTOMATICHE_DISATTIVATE" },
      });
    } else {
      await logEmail({
        ticket_id: ticket.id,
        tipo: "nuovo_ticket",
        destinatario: email.from,
        oggetto: replySubject,
        corpo: autoReplyHtml,
        stato: replyResult.ok ? "inviata" : "errore",
        errore: replyResult.error ?? null,
        message_id: replyResult.messageId ?? null,
        in_reply_to: normalizzaMessageId(email.messageId),
        riferimenti: email.messageId,
      });
    }

    await registra({
      origine: "sistema",
      azione: "ticket.creato_da_email",
      entita: "ticket",
      entitaId: ticket.id,
      dettagli: {
        message_id: email.messageId,
        esito_ai: classification.esito,
        confidenza: classification.confidenza,
        osservazione: config.osservazione,
        allegati,
      },
    });

    return NextResponse.json({
      ok: true,
      ticket: ticket.numero,
      esito: classification.esito,
      confidenza: classification.confidenza,
      osservazione: config.osservazione,
      classification: {
        intent: classification.intent,
        priorita,
        requiresHumanReview: classification.requiresHumanReview,
      },
    });
  } catch (err) {
    console.error("POST /api/hooks/email", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
