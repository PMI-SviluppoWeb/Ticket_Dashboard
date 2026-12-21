import { NextResponse } from "next/server";
import { join } from "path";
import { readFile } from "fs/promises";
import { deleteTicket, getTicket, listAssegnatariTicket, updateTicket, sanificaContatti } from "@/lib/tickets";
import { richiediOperatore } from "@/lib/auth";
import { getConfigSla } from "@/lib/sla-config";
import { inScadenza, valutaSla } from "@/lib/sla";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import {
  emailAssegnazione,
  emailChiusura,
  emailRiapertura,
  emailRisoluzione,
} from "@/lib/email-templates";
import { linkTrackingTicket } from "@/lib/tracking";
import { logEmail } from "@/lib/email-log";
import { completaContatti, emailValida, EMAIL_PLACEHOLDER } from "@/lib/contatti";
import { casellaPerTicket } from "@/lib/caselle";
import { createNotification, listaAdminAttivi } from "@/lib/notifications";
import { generaRapportinoDaTicket, getRapportinoPerTicket } from "@/lib/rapportini";
import { formattaDataOraItaliana } from "@/lib/tempo";
import type { Priorita, StatoTicket, Ticket, TicketUpdate, TechnicalNote } from "@/lib/types";

const UPLOADS_DIR = join(process.cwd(), "uploads");

const PRIORITA: Priorita[] = ["BASSA", "MEDIA", "ALTA"];
const STATI: StatoTicket[] = ["NUOVO", "IN_CORSO", "RISOLTO", "CHIUSO"];

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const ticket = await getTicket(params.id);
  if (!ticket) {
    return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
  }
  const config = await getConfigSla();
  const esito = valutaSla(
    {
      id: ticket.id,
      numero: ticket.numero,
      priorita: ticket.priorita,
      stato: ticket.stato,
      creatoIl: ticket.creato_il ?? null,
      presoIl: ticket.preso_in_carico_il ?? null,
      chiusoIl: ticket.chiuso_il ?? null,
    },
    config
  );
  const slaEvidenza = esito
    ? esito.presaScaduta || esito.risoluzioneScaduta
      ? "scaduto"
      : inScadenza(esito, Date.now())
        ? "in_scadenza"
        : null
    : null;
  return NextResponse.json({
    ...(await sanificaContatti(ticket)),
    sla_evidenza: slaEvidenza,
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;
  const operator = auth.operatore;

  const existingTicket = await getTicket(params.id);
  if (!existingTicket) {
    return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
  }

  const body = (await request.json()) as TicketUpdate;

  const patch: TicketUpdate = {};
  if (body.stato !== undefined) {
    if (!STATI.includes(body.stato)) {
      return NextResponse.json({ error: "Stato non valido." }, { status: 400 });
    }
    patch.stato = body.stato;
  }
  if (body.priorita !== undefined) {
    if (!PRIORITA.includes(body.priorita)) {
      return NextResponse.json({ error: "Priorita' non valida." }, { status: 400 });
    }
    patch.priorita = body.priorita;
  }
  if (body.note !== undefined) patch.note = body.note;
  if (body.cliente !== undefined) patch.cliente = body.cliente;
  if (body.data_scadenza !== undefined) {
    const valore = body.data_scadenza;
    if (valore === null || valore === "") {
      patch.data_scadenza = null;
    } else if (typeof valore === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valore)) {
      patch.data_scadenza = valore;
    } else {
      return NextResponse.json({ error: "Data di scadenza non valida (YYYY-MM-DD)." }, { status: 400 });
    }
  }

  // -------------------------------------------------------------------
  // Assegnatari multipli (tutti uguali). La tabella ticket_assegnatari e'
  // la fonte di verita'; il campo legacy `operatore` viene accettato per
  // compatibilita' con i client vecchi.
  // -------------------------------------------------------------------
  const assegnatariEsistenti = existingTicket.assegnatari ?? (await listAssegnatariTicket(params.id));
  const idsEsistenti = assegnatariEsistenti.map((a) => a.id);
  let assegnatariFinali: string[] | undefined;

  if (Array.isArray(body.assegnatari_ids)) {
    assegnatariFinali = Array.from(
      new Set(body.assegnatari_ids.filter((id): id is string => typeof id === "string" && !!id))
    );
  } else if (body.operatore !== undefined) {
    if (body.operatore === null) {
      if (body.stato === "NUOVO" && idsEsistenti.length > 1) {
        // Rilascio da parte dell'operatore corrente: restano gli altri.
        const rimasti = idsEsistenti.filter((id) => id !== operator.id);
        assegnatariFinali = rimasti;
        if (rimasti.length > 0 && existingTicket.stato !== "NUOVO") {
          delete patch.stato;
        }
      } else {
        assegnatariFinali = [];
      }
    } else {
      const nome = String(body.operatore).trim();
      if (nome && nome === operator.nome && body.stato === "IN_CORSO") {
        // "Prendi in carico": aggiunge l'operatore corrente agli assegnatari.
        assegnatariFinali = idsEsistenti.includes(operator.id)
          ? idsEsistenti
          : [...idsEsistenti, operator.id];
      } else {
        const riga = await db
          .prepare(`SELECT id FROM operatori WHERE nome = ? AND attivo = 1`)
          .get(nome);
        if (!riga?.id) {
          return NextResponse.json({ error: "Operatore non trovato." }, { status: 400 });
        }
        assegnatariFinali = [String(riga.id)];
      }
    }
  } else if (body.stato === "IN_CORSO") {
    // Presa in carico senza indicare l'operatore: aggiunge chi agisce.
    assegnatariFinali = idsEsistenti.includes(operator.id)
      ? idsEsistenti
      : [...idsEsistenti, operator.id];
  } else if (body.stato === "NUOVO") {
    // Rilascio: toglie l'operatore corrente; se restano altri il ticket resta
    // nel loro stato, altrimenti torna NUOVO.
    const rimasti = idsEsistenti.filter((id) => id !== operator.id);
    assegnatariFinali = rimasti;
    if (rimasti.length > 0 && existingTicket.stato !== "NUOVO") {
      delete patch.stato;
    }
  }

  if (assegnatariFinali !== undefined) {
    patch.assegnatari_ids = assegnatariFinali;
  } else if (body.operatore !== undefined) {
    patch.operatore = body.operatore;
  }
  // Contatti: se toccati si completano con quelli nascosti nel testo del
  // contatto e si normalizza il telefono, come alla creazione.
  if (
    body.contatto !== undefined ||
    body.telefono !== undefined ||
    body.email !== undefined
  ) {
    const contatti = completaContatti(
      {
        contatto: body.contatto !== undefined ? body.contatto : existingTicket.contatto,
        email: body.email !== undefined ? body.email : existingTicket.email,
        telefono: body.telefono !== undefined ? body.telefono : existingTicket.telefono,
      },
      body.contatto ?? existingTicket.contatto
    );
    if (contatti.email && !emailValida(contatti.email)) {
      return NextResponse.json(
        { error: "L'email del cliente, se presente, deve essere valida." },
        { status: 400 }
      );
    }
    patch.contatto = contatti.contatto;
    patch.telefono = contatti.telefono;
    patch.email = contatti.email;
  }
  if (body.tempo_effettivo_minuti !== undefined) patch.tempo_effettivo_minuti = body.tempo_effettivo_minuti;

  const ticket = await updateTicket(params.id, patch, existingTicket, {
    operatoreId: auth.operatore.id,
    operatore: auth.operatore.nome,
  });
  if (!ticket) {
    return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
  }

  // Notifica in-app consolidata: una sola riga per salvataggio, con i campi
  // realmente cambiati. Il target è il nuovo assegnatario; se il ticket non è
  // assegnato, gli admin. L'autore dell'azione non si auto-notifica.
  const cambi: string[] = [];
  if (body.stato && body.stato !== existingTicket.stato) {
    cambi.push(`Stato: ${body.stato}`);
  }
  if (body.priorita && body.priorita !== existingTicket.priorita) {
    cambi.push(`Priorità: ${body.priorita}`);
  }
  if (assegnatariFinali !== undefined) {
    const prima = [...idsEsistenti].sort().join(",");
    const dopo = [...assegnatariFinali].sort().join(",");
    if (prima !== dopo) {
      const nomi = (ticket.assegnatari ?? []).map((a) => a.nome);
      cambi.push(nomi.length > 0 ? `Assegnatari: ${nomi.join(", ")}` : "Non assegnato");
    }
  } else if (patch.operatore !== undefined && patch.operatore !== existingTicket.operatore) {
    cambi.push(patch.operatore ? `Assegnato a ${patch.operatore}` : "Non assegnato");
  }
  if (cambi.length > 0) {
    const destinatariAsseg = (ticket.assegnatari ?? []).map((a) => a.id);
    const destinatari =
      destinatariAsseg.length > 0
        ? destinatariAsseg
        : ticket.operatore_id
          ? [String(ticket.operatore_id)]
          : await listaAdminAttivi();
    const destinatariNotifica: Array<string | null> =
      destinatari.length > 0 ? Array.from(new Set(destinatari)) : [null];
    for (const destinatario of destinatariNotifica) {
      if (destinatario === auth.operatore.id) continue;
      await createNotification({
        titolo: `${ticket.numero} aggiornato`,
        messaggio: cambi.join(" · "),
        ticket_id: ticket.id,
        tipo: "ticket_aggiornato",
        categoria: "ticket",
        destinatario_id: destinatario,
        mittente_id: auth.operatore.id,
        mittente_nome: auth.operatore.nome,
      });
    }
  }

  // Rapportino di chiusura: si genera quando il ticket passa a CHIUSO e si
  // aggiorna se l'operatore corregge le ore di un ticket gia' chiuso (il
  // tempo effettivo si inserisce spesso DOPO la chiusura). Non deve mai far
  // fallire il cambio di stato: un errore resta nel log e il ticket resta
  // chiuso correttamente.
  const chiusuraOra =
    body.stato === "CHIUSO" && existingTicket.stato !== "CHIUSO";
  const oreModificate =
    ticket.stato === "CHIUSO" && body.tempo_effettivo_minuti !== undefined;
  if (chiusuraOra || oreModificate) {
    try {
      await generaRapportinoDaTicket(ticket.id, {
        operatoreId: operator.id,
        operatore: operator.nome,
      });
    } catch (err) {
      console.error("Rapportino non generato:", ticket.id, err);
    }
  }

  // L'email e' un effetto collaterale, non parte della risposta: l'SMTP puo'
  // impiegare secondi e bloccava il cambio di stato. Parte in background e
  // l'esito resta tracciato in email_log (la dashboard lo mostra comunque).
  if (
    body.stato &&
    body.stato !== existingTicket.stato &&
    existingTicket.email &&
    existingTicket.email !== EMAIL_PLACEHOLDER
  ) {
    notificaCambioStato({
      ticket,
      precedente: existingTicket,
      nuovoStato: body.stato,
      operatore: patch.operatore ?? operator.nome,
    });
  }

  return NextResponse.json(ticket);
}

function notificaCambioStato(opts: {
  ticket: Ticket;
  precedente: Ticket;
  nuovoStato: StatoTicket;
  operatore: string;
}): void {
  const { ticket, precedente, nuovoStato, operatore } = opts;
  const ticketEmail = precedente.email;
  // Il placeholder dei ticket senza email non e' un recapito: non si scrive.
  if (!ticketEmail || ticketEmail === EMAIL_PLACEHOLDER) return;

  void inviaNotifica(ticket, precedente, nuovoStato, operatore, ticketEmail).catch(
    (err) => console.error("Notifica ticket fallita:", ticket.id, err)
  );
}

async function inviaNotifica(
  ticket: Ticket,
  precedente: Ticket,
  nuovoStato: StatoTicket,
  operatore: string,
  ticketEmail: string
): Promise<void> {
  // La casella che ha ricevuto la mail del ticket: le notifiche partono dallo
  // stesso account. Null se il ticket non nasce da email -> mittente default.
  const casellaId = (await casellaPerTicket(ticket.id)) ?? undefined;
  // Link pubblico di tracciamento: una sola generazione per tutte le email.
  const link = await linkTrackingTicket(ticket.id);

  if (nuovoStato === "IN_CORSO" && precedente.stato === "NUOVO") {
    const html = emailAssegnazione({
      numero: ticket.numero,
      cliente: ticket.cliente,
      operatore,
      link,
    });
    const oggetto = `[Support Desk] Ticket ${ticket.numero} preso in carico`;
    const result = await sendEmail({
      to: ticketEmail,
      subject: oggetto,
      html,
      casellaId,
      ticketId: ticket.id,
      autoSubmitted: "auto-generated",
    });
    if (!result.skipped) {
      await logEmail({
        ticket_id: ticket.id,
        tipo: "assegnazione",
        destinatario: ticketEmail,
        oggetto,
        corpo: html,
        stato: result.ok ? "inviata" : "errore",
        errore: result.error ?? null,
        message_id: result.messageId ?? null,
      });
    }
    return;
  }

  // Riapertura: un ticket chiuso o risolto torna in lavorazione.
  if (
    (precedente.stato === "CHIUSO" || precedente.stato === "RISOLTO") &&
    (nuovoStato === "IN_CORSO" || nuovoStato === "NUOVO")
  ) {
    const html = emailRiapertura({
      numero: ticket.numero,
      cliente: ticket.cliente,
      link,
    });
    const oggetto = `[Support Desk] Ticket ${ticket.numero} riaperto`;
    const result = await sendEmail({
      to: ticketEmail,
      subject: oggetto,
      html,
      casellaId,
      ticketId: ticket.id,
      autoSubmitted: "auto-generated",
    });
    if (!result.skipped) {
      await logEmail({
        ticket_id: ticket.id,
        tipo: "riapertura",
        destinatario: ticketEmail,
        oggetto,
        corpo: html,
        stato: result.ok ? "inviata" : "errore",
        errore: result.error ?? null,
        message_id: result.messageId ?? null,
      });
    }
    return;
  }

  // Risolto ma non ancora chiuso: il cliente puo' verificare e segnalare se
  // il problema persiste prima della chiusura definitiva.
  if (nuovoStato === "RISOLTO" && precedente.stato !== "RISOLTO") {
    const html = emailRisoluzione({
      numero: ticket.numero,
      cliente: ticket.cliente,
      sommario: ticket.sommario_problema,
      link,
    });
    const oggetto = `[Support Desk] Ticket ${ticket.numero} risolto`;
    const result = await sendEmail({
      to: ticketEmail,
      subject: oggetto,
      html,
      casellaId,
      ticketId: ticket.id,
      autoSubmitted: "auto-generated",
    });
    if (!result.skipped) {
      await logEmail({
        ticket_id: ticket.id,
        tipo: "risoluzione",
        destinatario: ticketEmail,
        oggetto,
        corpo: html,
        stato: result.ok ? "inviata" : "errore",
        errore: result.error ?? null,
        message_id: result.messageId ?? null,
      });
    }
    return;
  }

  if (nuovoStato !== "CHIUSO" || precedente.stato === "CHIUSO") return;

  // Note tecniche e allegati in parallelo; una sola query per gli allegati
  // (prima erano due identiche di fila) e lettura dei file in parallelo.
  const [noteTecniche, allAllegati] = await Promise.all([
    db
      .prepare(
        `SELECT id, titolo, soluzione, operatore FROM technical_notes WHERE ticket_id = ? ORDER BY data_creazione ASC`
      )
      .all(ticket.id) as unknown as Promise<TechnicalNote[]>,
    db
      .prepare(
        `SELECT nome_file, nome_originale FROM allegati WHERE ticket_id = ? ORDER BY data_creazione ASC`
      )
      .all(ticket.id) as unknown as Promise<{ nome_file: string; nome_originale: string }[]>,
  ]);

  const esistenti = await Promise.all(
    allAllegati.map(async (a) => {
      const filePath = join(UPLOADS_DIR, a.nome_file);
      try {
        await readFile(filePath);
        return { filename: a.nome_originale, path: filePath };
      } catch {
        // File not found on disk, skip
        return null;
      }
    })
  );
  const emailAttachments = esistenti.filter(
    (a): a is { filename: string; path: string } => a !== null
  );

  const html = emailChiusura({
    numero: ticket.numero,
    cliente: ticket.cliente,
    sommario: ticket.sommario_problema,
    dataChiusura: ticket.data_chiusura ?? formattaDataOraItaliana(new Date()),
    noteTecniche: noteTecniche.map((n) => ({
      titolo: n.titolo,
      soluzione: n.soluzione,
      operatore: n.operatore ?? "Operatore",
    })),
    allegati: allAllegati.map((a) => a.nome_originale),
    link,
  });
  const result = await sendEmail({
    to: ticketEmail,
    subject: `[Support Desk] Ticket ${ticket.numero} chiuso`,
    html,
    attachments: emailAttachments.length > 0 ? emailAttachments : undefined,
    casellaId,
    ticketId: ticket.id,
    autoSubmitted: "auto-generated",
  });
  if (!result.skipped) {
    await logEmail({
      ticket_id: ticket.id,
      tipo: "chiusura",
      destinatario: ticketEmail,
      oggetto: `[Support Desk] Ticket ${ticket.numero} chiuso`,
      corpo: html,
      stato: result.ok ? "inviata" : "errore",
      errore: result.error ?? null,
      message_id: result.messageId ?? null,
    });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  // Eliminazione definitiva (ticket + figli + file su disco).
  // In fase di test è consentita a qualsiasi operatore autenticato; il vincolo
  // Arca sotto resta obbligatorio per non perdere il legame con un documento
  // realmente inviato all'ERP.
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  // Il legame ticket <-> documento Arca vive solo nell'app (CreateDocEng non
  // espone i campi helpdesk). Eliminando il ticket si perderebbe il mapping
  // di un documento che esiste davvero in Arca: meglio fermarsi.
  const rapportino = await getRapportinoPerTicket(params.id);
  if (rapportino && (rapportino.arca_stato === "inviato" || rapportino.arca_id_dotes)) {
    return NextResponse.json(
      {
        error:
          `Il ticket ha un rapportino inviato ad Arca` +
          (rapportino.arca_numero_doc
            ? ` (documento n. ${rapportino.arca_numero_doc})`
            : "") +
          ". Elimina prima il documento in Arca o conserva il ticket.",
      },
      { status: 409 }
    );
  }

  const ok = await deleteTicket(params.id, { operatoreId: auth.operatore.id });
  if (!ok) {
    return NextResponse.json({ error: "Ticket non trovato." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
