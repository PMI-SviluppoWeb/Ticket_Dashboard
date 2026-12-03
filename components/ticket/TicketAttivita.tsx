"use client";

import type { EmailLog, Ticket } from "@/lib/types";

interface Evento {
  key: string;
  label: string;
  detail?: string;
  when: string;
  sort: number;
  dot: string;
}

function sortKey(value?: string | null): number {
  if (!value) return 0;
  const t = Date.parse(value);
  return Number.isNaN(t) ? 0 : t;
}

function quando(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return value;
}

// Cronologia compatta ricavata dai dati già presenti sul ticket: creazione,
// presa in carico, note, email e chiusura. Non aggiunge richieste al server:
// serve a dare una lettura "a linea del tempo" senza duplicare la conversazione.
export default function TicketAttivita({
  ticket,
  emailLog,
}: {
  ticket: Ticket;
  emailLog: EmailLog[];
}) {
  const eventi: Evento[] = [];

  eventi.push({
    key: "creato",
    label: "Ticket creato",
    detail: ticket.canale ? `Canale: ${ticket.canale}` : undefined,
    when: quando(ticket.creato_il ?? ticket.data_creazione),
    sort: sortKey(ticket.creato_il) || sortKey(ticket.data_creazione),
    dot: "bg-stato-info-testo",
  });

  if (ticket.preso_in_carico_il || ticket.data_inizio_lavoro) {
    eventi.push({
      key: "preso",
      label: "Preso in carico",
      detail: ticket.operatore ?? undefined,
      when: quando(ticket.preso_in_carico_il ?? ticket.data_inizio_lavoro),
      sort: sortKey(ticket.preso_in_carico_il) || sortKey(ticket.data_inizio_lavoro),
      dot: "bg-stato-malva-testo",
    });
  }

  for (const nota of ticket.note_tecniche ?? []) {
    eventi.push({
      key: `nota-${nota.id}`,
      label: `Nota tecnica: ${nota.titolo}`,
      detail: nota.operatore ?? undefined,
      when: quando(nota.data_creazione),
      sort: sortKey(nota.data_creazione),
      dot: "bg-lime-scuro",
    });
  }

  for (const email of emailLog ?? []) {
    eventi.push({
      key: `email-${email.id}`,
      label: email.stato === "inviata" ? "Email inviata" : "Email in errore",
      detail: email.oggetto,
      when: quando(email.data_creazione),
      sort: sortKey(email.data_creazione),
      dot: email.stato === "inviata" ? "bg-stato-ok-testo" : "bg-stato-urgenza-testo",
    });
  }

  if (ticket.messaggi.length > 0) {
    const ultimo = ticket.messaggi[ticket.messaggi.length - 1];
    eventi.push({
      key: "messaggi",
      label: `${ticket.messaggi.length} ${ticket.messaggi.length === 1 ? "messaggio" : "messaggi"} in conversazione`,
      when: quando(ultimo?.data_creazione),
      sort: sortKey(ultimo?.data_creazione),
      dot: "bg-stato-info-testo",
    });
  }

  if (ticket.chiuso_il || ticket.data_chiusura) {
    eventi.push({
      key: "chiuso",
      label: "Ticket chiuso",
      when: quando(ticket.chiuso_il ?? ticket.data_chiusura),
      sort: sortKey(ticket.chiuso_il) || sortKey(ticket.data_chiusura),
      dot: "bg-stato-neutro-testo",
    });
  }

  eventi.sort((a, b) => b.sort - a.sort);

  if (eventi.length === 0) {
    return <p className="text-xs text-caldo-testo">Nessun evento registrato.</p>;
  }

  return (
    <ol className="relative ml-1.5 space-y-0.5 border-l border-crema-bordo/70 pl-5">
      {eventi.map((evento) => (
        <li key={evento.key} className="relative py-2">
          <span className="absolute -left-[1.6rem] top-3 grid h-3.5 w-3.5 place-items-center rounded-full bg-white ring-1 ring-crema-contorno">
            <span className={`h-1.5 w-1.5 rounded-full ${evento.dot}`} aria-hidden="true" />
          </span>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs font-semibold text-inchiostro">{evento.label}</p>
            <span className="tabular shrink-0 text-[10px] text-caldo-testo">{evento.when}</span>
          </div>
          {evento.detail && (
            <p className="mt-0.5 truncate text-[11px] text-caldo-testo">{evento.detail}</p>
          )}
        </li>
      ))}
    </ol>
  );
}
