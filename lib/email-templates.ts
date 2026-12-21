const HEADER = `
<div style="background:#f1f5f9;padding:24px;text-align:center">
  <h1 style="margin:0;font-family:sans-serif;font-size:20px;color:#1e293b">Support Desk</h1>
  <p style="margin:4px 0 0;font-family:sans-serif;font-size:12px;color:#64748b">Gestione Ticket</p>
</div>`;

const FOOTER = `
<div style="background:#f1f5f9;padding:16px;text-align:center;font-family:sans-serif;font-size:11px;color:#94a3b8">
  Questa email e' stata inviata automaticamente dal sistema Support Desk.<br>
  Per assistenza contatta il nostro team di supporto.
</div>`;

// Ogni valore che arriva dal DB o dall'input utente passa da qui. Senza,
// un ticket con "<script>" nel sommario (o un allegato chiamato "<img onerror=...>")
// verrebbe eseguito nel client di posta del cliente.
function esc(valore: unknown): string {
  return String(valore ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Pulsante "segui il ticket": presente in tutte le email al cliente quando il
// server riesce a generare il link pubblico di tracciamento.
function bloccoLink(link?: string | null): string {
  if (!link) return "";
  return `
    <div style="margin-top:20px;text-align:center">
      <a href="${esc(link)}"
         style="display:inline-block;background:#151515;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:999px;font-size:13px;font-weight:600">
        Segui l'avanzamento del ticket
      </a>
      <p style="margin:8px 0 0;font-size:11px;color:#94a3b8;word-break:break-all">
        Oppure apri questo indirizzo: ${esc(link)}
      </p>
    </div>`;
}

function wrap(title: string, body: string): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:sans-serif;color:#334155">
  ${HEADER}
  <div style="padding:24px;max-width:600px;margin:0 auto">
    <h2 style="margin:0 0 16px;font-size:18px;color:#1e293b">${esc(title)}</h2>
    ${body}
  </div>
  ${FOOTER}
</body>
</html>`;
}

export function emailNuovoTicket(opts: {
  numero: string;
  cliente: string;
  sommario: string;
  descrizione: string;
  priorita: string;
  link?: string | null;
}): string {
  return wrap("Ticket Ricevuto", `
    <p style="margin:0 0 12px;font-size:14px">Gentile <strong>${esc(opts.cliente)}</strong>,</p>
    <p style="margin:0 0 16px;font-size:14px">
      Il tuo ticket <strong>${esc(opts.numero)}</strong> e' stato ricevuto e sara' elaborato al piu' presto.
    </p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b;width:120px">Numero</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px;font-weight:600">${esc(opts.numero)}</td>
      </tr>
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b">Problema</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px">${esc(opts.sommario)}</td>
      </tr>
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b">Priorita'</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px">${esc(opts.priorita)}</td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;color:#64748b">
      Ti notifyeremo quando ci sara' un aggiornamento sul tuo ticket.
    </p>
    ${bloccoLink(opts.link)}
  `);
}

export function emailAssegnazione(opts: {
  numero: string;
  cliente: string;
  operatore: string;
  link?: string | null;
}): string {
  return wrap("Ticket Preso in Carico", `
    <p style="margin:0 0 12px;font-size:14px">Gentile <strong>${esc(opts.cliente)}</strong>,</p>
    <p style="margin:0 0 16px;font-size:14px">
      Il tuo ticket <strong>${esc(opts.numero)}</strong> e' stato preso in carico dal nostro operatore
      <strong>${esc(opts.operatore)}</strong>.
    </p>
    <p style="margin:0 0 16px;font-size:14px">
      Riceverai ulteriori aggiornamenti man mano che il problema verra' risolto.
    </p>
    <p style="margin:0;font-size:13px;color:#64748b">
      Grazie per la pazienza.
    </p>
    ${bloccoLink(opts.link)}
  `);
}

// Template pensato per il CLIENTE: a differenza del vecchio emailNuovaNota
// (rimosso, mostrava campo "soluzione" e nome operatore) non espone i dettagli
// dell'intervento. Il testo arriva editato dall'operatore nella dialog di conferma.
export function emailAggiornamentoCliente(opts: {
  numero: string;
  cliente: string;
  titolo: string;
  messaggio: string;
  allegati?: string[];
  link?: string | null;
}): string {
  let attachmentsHtml = "";
  if (opts.allegati && opts.allegati.length > 0) {
    const rows = opts.allegati
      .map((a) => `<li style="margin:4px 0;font-size:13px;color:#475569">${esc(a)}</li>`)
      .join("");
    attachmentsHtml = `
      <div style="margin-top:16px">
        <p style="margin:0 0 8px;font-size:13px;font-weight:600;color:#1e293b">File allegati (${opts.allegati.length}):</p>
        <ul style="margin:0;padding-left:20px">${rows}</ul>
      </div>`;
  }

  return wrap(`Aggiornamento ticket ${esc(opts.numero)}`, `
    <p style="margin:0 0 12px;font-size:14px">Gentile <strong>${esc(opts.cliente)}</strong>,</p>
    <p style="margin:0 0 16px;font-size:14px">
      Abbiamo un aggiornamento sul ticket <strong>${esc(opts.numero)}</strong>.
    </p>
    <p style="margin:0 0 8px;font-size:14px;font-weight:600;color:#1e293b">${esc(opts.titolo)}</p>
    <div data-email-body="true" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:12px;margin-bottom:16px;font-size:14px;color:#475569;line-height:1.6;white-space:pre-wrap">${esc(opts.messaggio)}</div>
    ${attachmentsHtml}
    <p style="margin:16px 0 0;font-size:13px;color:#64748b">
      Per maggiori dettagli accedi alla piattaforma di supporto.
    </p>
    ${bloccoLink(opts.link)}
  `);
}

export function emailChiusura(opts: {
  numero: string;
  cliente: string;
  sommario: string;
  dataChiusura: string;
  noteTecniche?: { titolo: string; soluzione: string; operatore: string }[];
  allegati?: string[];
  link?: string | null;
}): string {
  let notesHtml = "";
  if (opts.noteTecniche && opts.noteTecniche.length > 0) {
    const rows = opts.noteTecniche
      .map(
        (n) => `
      <div style="margin-bottom:12px;padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px">
        <p style="margin:0 0 4px;font-size:13px;font-weight:600;color:#1e293b">${esc(n.titolo)}</p>
        <p style="margin:0 0 6px;font-size:11px;color:#94a3b8">Operatore: ${esc(n.operatore)}</p>
        <div style="font-size:13px;color:#475569;line-height:1.6;white-space:pre-wrap">${esc(n.soluzione)}</div>
      </div>`
      )
      .join("");
    notesHtml = `
      <div style="margin-top:16px">
        <p style="margin:0 0 8px;font-size:14px;font-weight:600;color:#1e293b">Riepilogo interventi:</p>
        ${rows}
      </div>`;
  }

  let attachmentsHtml = "";
  if (opts.allegati && opts.allegati.length > 0) {
    const items = opts.allegati
      .map((a) => `<li style="margin:4px 0;font-size:13px;color:#475569">${esc(a)}</li>`)
      .join("");
    attachmentsHtml = `
      <div style="margin-top:16px">
        <p style="margin:0 0 8px;font-size:14px;font-weight:600;color:#1e293b">File allegati (${opts.allegati.length}):</p>
        <ul style="margin:0;padding-left:20px">${items}</ul>
      </div>`;
  }

  return wrap("Ticket Chiuso", `
    <p style="margin:0 0 12px;font-size:14px">Gentile <strong>${esc(opts.cliente)}</strong>,</p>
    <p style="margin:0 0 16px;font-size:14px">
      Il tuo ticket <strong>${esc(opts.numero)}</strong> e' stato risolto e chiuso.
    </p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b;width:120px">Numero</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px;font-weight:600">${esc(opts.numero)}</td>
      </tr>
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b">Problema</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px">${esc(opts.sommario)}</td>
      </tr>
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b">Chiuso il</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px">${esc(opts.dataChiusura)}</td>
      </tr>
    </table>
    ${notesHtml}
    ${attachmentsHtml}
    <p style="margin:16px 0 0;font-size:14px">
      Se il problema non e' stato risolto in modo soddisfacente, puoi riaprire un ticket contattando il supporto.
    </p>
    <p style="margin:8px 0 0;font-size:13px;color:#64748b">
      Grazie per averci contattato.
    </p>
    ${bloccoLink(opts.link)}
  `);
}

export function emailManuale(opts: {
  numero: string;
  cliente: string;
  oggetto: string;
  messaggio: string;
  link?: string | null;
}): string {
  return wrap(opts.oggetto, `
    <p style="margin:0 0 12px;font-size:14px">Gentile <strong>${esc(opts.cliente)}</strong>,</p>
    <div data-email-body="true" style="margin:0 0 16px;font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(opts.messaggio)}</div>
    <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b;width:120px">Ticket</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px;font-weight:600">${esc(opts.numero)}</td>
      </tr>
    </table>
    ${bloccoLink(opts.link)}
  `);
}

export function emailAutoReply(opts: {
  numero: string;
  cliente: string;
  oggettoOriginale: string;
  link?: string | null;
}): string {
  return wrap("Ricevuto la tua richiesta", `
    <p style="margin:0 0 12px;font-size:14px">Gentile <strong>${esc(opts.cliente)}</strong>,</p>
    <p style="margin:0 0 16px;font-size:14px">
      Abbiamo ricevuto la tua email e le abbiamo assegnato il ticket <strong>${esc(opts.numero)}</strong>.
    </p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b;width:120px">Ticket</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px;font-weight:600">${esc(opts.numero)}</td>
      </tr>
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b">Oggetto</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px">${esc(opts.oggettoOriginale)}</td>
      </tr>
    </table>
    <p style="margin:0 0 16px;font-size:14px">
      Un operatore prendera' in carco la tua richiesta al piu' presto.
      Riceverai ulteriori aggiornamenti man mano che il problema verra' esaminato.
    </p>
    <p style="margin:0;font-size:13px;color:#64748b">
      Per urgenze, contattaci telefonicamente.
    </p>
    ${bloccoLink(opts.link)}
  `);
}

// Il ticket e' stato risolto ma non ancora chiuso: il cliente puo' verificare
// cosa e' stato fatto e segnalare se il problema persiste.
export function emailRisoluzione(opts: {
  numero: string;
  cliente: string;
  sommario: string;
  link?: string | null;
}): string {
  return wrap("Ticket Risolto", `
    <p style="margin:0 0 12px;font-size:14px">Gentile <strong>${esc(opts.cliente)}</strong>,</p>
    <p style="margin:0 0 16px;font-size:14px">
      Il tuo ticket <strong>${esc(opts.numero)}</strong> e' stato risolto e
      sara' chiuso a breve.
    </p>
    <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b;width:120px">Ticket</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px;font-weight:600">${esc(opts.numero)}</td>
      </tr>
      <tr>
        <td style="padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#64748b">Problema</td>
        <td style="padding:8px 12px;border:1px solid #e2e8f0;font-size:13px">${esc(opts.sommario)}</td>
      </tr>
    </table>
    <p style="margin:0 0 16px;font-size:14px">
      Se il problema non e' stato risolto in modo soddisfacente, rispondi a
      questa email o apri il link qui sotto: riapriremo il ticket.
    </p>
    ${bloccoLink(opts.link)}
    <p style="margin:16px 0 0;font-size:13px;color:#64748b">
      Grazie per averci contattato.
    </p>
  `);
}

// Il ticket e' tornato aperto: il cliente sa che il lavoro riprende.
export function emailRiapertura(opts: {
  numero: string;
  cliente: string;
  link?: string | null;
}): string {
  return wrap("Ticket Riaperto", `
    <p style="margin:0 0 12px;font-size:14px">Gentile <strong>${esc(opts.cliente)}</strong>,</p>
    <p style="margin:0 0 16px;font-size:14px">
      Il tuo ticket <strong>${esc(opts.numero)}</strong> e' stato riaperto:
      il nostro team sta riprendendo in carico la richiesta.
    </p>
    <p style="margin:0 0 16px;font-size:14px">
      Riceverai ulteriori aggiornamenti man mano che il problema verra'
      esaminato.
    </p>
    ${bloccoLink(opts.link)}
    <p style="margin:16px 0 0;font-size:13px;color:#64748b">
      Grazie per la pazienza.
    </p>
  `);
}

// Questionario conoscitivo inviato al cliente: link pubblico con scadenza.
export function emailQuestionario(opts: {
  azienda: string;
  titolo: string;
  messaggio: string | null;
  link: string;
  scadenza: string;
}): string {
  return wrap(opts.titolo, `
    <p style="margin:0 0 12px;font-size:14px">Gentile <strong>${esc(opts.azienda)}</strong>,</p>
    <p style="margin:0 0 16px;font-size:14px">
      per conoscerci meglio e capire come possiamo esserti utile, ti chiediamo
      qualche minuto per compilare questo breve questionario.
    </p>
    ${opts.messaggio ? `<p style="margin:0 0 16px;font-size:14px;white-space:pre-wrap">${esc(opts.messaggio)}</p>` : ""}
    <p style="margin:0 0 20px;text-align:center">
      <a href="${esc(opts.link)}"
         style="display:inline-block;background:#151515;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-size:14px;font-weight:600">
        Compila il questionario
      </a>
    </p>
    <p style="margin:0 0 8px;font-size:13px;color:#64748b">
      Il link e' valido fino al <strong>${esc(opts.scadenza)}</strong>.
    </p>
    <p style="margin:0 0 16px;font-size:12px;color:#94a3b8;word-break:break-all">
      Se il pulsante non funziona, copia e incolla questo indirizzo nel browser:<br>
      ${esc(opts.link)}
    </p>
    <p style="margin:0;font-size:12px;color:#64748b">
      I dati inseriti saranno utilizzati solo per migliorare il servizio e
      non saranno condivisi con terzi.
    </p>
  `);
}
