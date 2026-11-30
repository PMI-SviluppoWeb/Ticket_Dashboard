"use client";

import type { Ticket } from "@/lib/types";
import { MailIcon, MessageIcon } from "@/components/icons";

// Conversazione del ticket: richiesta originale, thread e composer.
// E' la sezione che resta sempre aperta: e' il lavoro principale.
interface TicketConversazioneProps {
  ticket: Ticket;
  isClosed: boolean;
  emailInviabile: boolean;
  nuovoMessaggio: string;
  onNuovoMessaggio: (v: string) => void;
  sendingMessage: boolean;
  onInvia: () => void;
}

function iniziali(nome: string): string {
  return nome
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export default function TicketConversazione({
  ticket,
  isClosed,
  emailInviabile,
  nuovoMessaggio,
  onNuovoMessaggio,
  sendingMessage,
  onInvia,
}: TicketConversazioneProps) {
  return (
    <section className="overflow-hidden rounded-panel border border-crema-contorno bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-crema-bordo bg-crema-scuro px-5 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-control border border-stato-info-bordo bg-stato-info-bg text-stato-info-testo">
            <MessageIcon className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-inchiostro">Conversazione</h2>
            <p className="tabular text-xs text-caldo-testo">
              {ticket.messaggi.length}{" "}
              {ticket.messaggi.length === 1 ? "messaggio" : "messaggi"}
            </p>
          </div>
        </div>
        <span className="text-[11px] text-caldo-testo">
          Richiesta originale e risposte
        </span>
      </div>

      {/* Richiesta originale */}
      <div className="space-y-4 border-b border-crema-bordo p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-panel bg-inchiostro text-sm font-bold text-white ring-4 ring-crema-scuro">
              {iniziali(ticket.contatto || ticket.cliente)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-sm font-bold text-inchiostro">
                  {ticket.contatto || "Non specificato"}
                </h3>
                <span className="max-w-full truncate rounded bg-stato-neutro-bg px-2 py-0.5 text-[11px] font-medium text-stato-neutro-testo">
                  {ticket.cliente}
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-xs text-caldo-testo">
                <MailIcon className="h-3 w-3 shrink-0" />
                {emailInviabile ? ticket.email : "Nessuna email"}
              </p>
            </div>
          </div>
          <span className="tabular shrink-0 text-[11px] text-caldo-testo">
            {ticket.data_creazione}
          </span>
        </div>

        <div className="space-y-2 rounded-panel border border-crema-bordo bg-crema-scuro p-4 text-sm leading-relaxed text-caldo-testo">
          <p className="text-xs font-semibold text-inchiostro">
            {ticket.sommario_problema}
          </p>
          <p className="whitespace-pre-wrap">{ticket.descrizione_dettagliata}</p>
        </div>
      </div>

      {/* Thread */}
      <div className="space-y-4 p-5">
        {ticket.messaggi.length === 0 ? (
          <p className="rounded-panel border border-dashed border-crema-contorno p-4 text-center text-sm text-caldo-testo">
            Nessun messaggio nella conversazione.
          </p>
        ) : (
          <div className="max-h-[26rem] space-y-3 overflow-y-auto pr-1">
            {ticket.messaggi.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.ruolo === "assistant" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-panel px-4 py-2.5 text-sm leading-relaxed ${
                    m.ruolo === "assistant"
                      ? "bg-inchiostro text-white"
                      : "border border-crema-contorno bg-crema-scuro text-inchiostro"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.contenuto}</p>
                  <p
                    className={`tabular mt-1.5 text-[10px] ${
                      m.ruolo === "assistant" ? "text-white/60" : "text-caldo-testo"
                    }`}
                  >
                    {m.ruolo === "assistant" ? "Operatore" : "Cliente"} ·{" "}
                    {m.data_creazione}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {!isClosed && (
          <div className="overflow-hidden rounded-control border border-crema-contorno bg-white transition-colors duration-200 focus-within:border-inchiostro focus-within:ring-2 focus-within:ring-inchiostro/20">
            <textarea
              value={nuovoMessaggio}
              onChange={(e) => onNuovoMessaggio(e.target.value)}
              rows={3}
              placeholder="Aggiungi un messaggio alla conversazione..."
              className="min-h-[72px] w-full resize-y border-0 p-4 text-xs text-inchiostro placeholder-caldo-testo focus:ring-0 sm:text-sm"
            />
            <div className="flex items-center justify-end border-t border-crema-bordo bg-crema-scuro px-4 py-2.5">
              <button
                type="button"
                onClick={onInvia}
                disabled={sendingMessage || !nuovoMessaggio.trim()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-inchiostro px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sendingMessage ? "Invio..." : "Invia messaggio"}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
