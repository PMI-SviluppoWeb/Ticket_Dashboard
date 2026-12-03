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
    <section className="overflow-hidden rounded-card border border-white/70 bg-white/80 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-crema-bordo/70 bg-white/30 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
            <MessageIcon className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold tracking-tight text-inchiostro">
              Conversazione
            </h2>
            <p className="tabular text-xs text-caldo-testo">
              {ticket.messaggi.length}{" "}
              {ticket.messaggi.length === 1 ? "messaggio" : "messaggi"}
            </p>
          </div>
        </div>
        <span className="text-[11px] text-caldo-testo">Richiesta originale e risposte</span>
      </div>

      {/* Richiesta originale */}
      <div className="border-b border-crema-bordo/70 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-inchiostro font-display text-sm font-semibold text-lime ring-4 ring-white/80">
              {iniziali(ticket.contatto || ticket.cliente)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-sm font-semibold text-inchiostro">
                  {ticket.contatto || "Non specificato"}
                </h3>
                <span className="max-w-full truncate rounded-full bg-white/70 px-2.5 py-0.5 text-[11px] font-medium text-caldo-testo ring-1 ring-white/70">
                  {ticket.cliente}
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-xs text-caldo-testo">
                <MailIcon className="h-3 w-3 shrink-0" />
                {emailInviabile ? ticket.email : "Nessuna email"}
              </p>
            </div>
          </div>
          <span className="tabular shrink-0 rounded-full bg-white/60 px-2.5 py-1 text-[11px] text-caldo-testo ring-1 ring-white/70">
            {ticket.data_creazione}
          </span>
        </div>

        <div className="mt-4 rounded-2xl border border-white/70 border-l-2 border-l-lime bg-white/70 p-4 text-sm leading-relaxed text-caldo-testo">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-caldo-testo">
            Richiesta originale
          </p>
          <p className="whitespace-pre-wrap text-inchiostro/90">{ticket.descrizione_dettagliata}</p>
        </div>
      </div>

      {/* Thread */}
      <div className="space-y-4 p-5">
        {ticket.messaggi.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-crema-contorno bg-white/40 p-5 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-lime/25 text-lime-testo">
              <MessageIcon className="h-5 w-5" />
            </span>
            <p className="text-sm text-caldo-testo">Nessun messaggio nella conversazione.</p>
          </div>
        ) : (
          <div className="max-h-[26rem] space-y-3 overflow-y-auto pr-1">
            {ticket.messaggi.map((m) => {
              const operatore = m.ruolo === "assistant";
              return (
                <div
                  key={m.id}
                  className={`flex ${operatore ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      operatore
                        ? "rounded-br-md bg-inchiostro text-white shadow-[0_12px_26px_-16px_rgba(21,21,21,0.9)]"
                        : "rounded-bl-md border border-white/70 bg-white/80 text-inchiostro shadow-sm"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.contenuto}</p>
                    <p
                      className={`tabular mt-1.5 text-[10px] ${
                        operatore ? "text-white/55" : "text-caldo-testo"
                      }`}
                    >
                      {operatore ? "Operatore" : "Cliente"} · {m.data_creazione}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!isClosed && (
          <div className="overflow-hidden rounded-2xl border border-white/70 bg-white/80 shadow-sm transition-colors duration-200 focus-within:border-inchiostro focus-within:ring-2 focus-within:ring-inchiostro/15">
            <textarea
              value={nuovoMessaggio}
              onChange={(e) => onNuovoMessaggio(e.target.value)}
              rows={3}
              placeholder="Aggiungi un messaggio alla conversazione..."
              className="min-h-[72px] w-full resize-y border-0 bg-transparent p-4 text-xs text-inchiostro placeholder-caldo-testo focus:ring-0 sm:text-sm"
            />
            <div className="flex items-center justify-between gap-3 border-t border-crema-bordo/70 bg-white/40 px-4 py-2.5">
              <span className="text-[10px] text-caldo-testo">
                Il messaggio resta interno alla conversazione del ticket.
              </span>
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
