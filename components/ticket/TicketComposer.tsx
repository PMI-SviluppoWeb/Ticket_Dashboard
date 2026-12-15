"use client";

import { useEffect, useRef, useState } from "react";
import type { CasellaVisibile, Ticket } from "@/lib/types";
import {
  LoaderIcon,
  MailIcon,
  MessageIcon,
  SendIcon,
} from "@/components/icons";
import MenzionePicker, {
  type OperatoreMenzionabile,
} from "@/components/MenzionePicker";
import AllegatiPicker from "@/components/allegati/AllegatiPicker";
import { useAllegatiBozza } from "@/lib/useAllegatiBozza";

interface TicketComposerProps {
  ticket: Ticket;
  isClosed: boolean;
  emailInviabile: boolean;
  operatori: OperatoreMenzionabile[];
  operatoreCorrenteId?: string | null;
  caselleInvio: CasellaVisibile[];
  casellaInvioId: string;
  onCambiaCasellaInvio: (casellaId: string) => void;
  onInviaEmail: (
    oggetto: string,
    messaggio: string,
    casellaId?: string,
    allegati?: string[]
  ) => Promise<boolean>;
  onInviaInterno: (
    contenuto: string,
    menzioni?: string[],
    allegati?: string[]
  ) => Promise<boolean>;
}

type ModalitaInvio = "email" | "interno";

// Composer del ticket separato dalla timeline: nella pagina sta nella colonna
// destra ("Nuovo Messaggio"), come nella reference di layout.
export default function TicketComposer({
  ticket,
  isClosed,
  emailInviabile,
  operatori,
  operatoreCorrenteId,
  caselleInvio,
  casellaInvioId,
  onCambiaCasellaInvio,
  onInviaEmail,
  onInviaInterno,
}: TicketComposerProps) {
  const [modalita, setModalita] = useState<ModalitaInvio>(
    emailInviabile ? "email" : "interno"
  );
  const [oggetto, setOggetto] = useState("");
  const [testo, setTesto] = useState("");
  const [menzioni, setMenzioni] = useState<string[]>([]);
  const [invio, setInvio] = useState(false);
  const [erroreInvio, setErroreInvio] = useState("");
  const {
    allegati: allegatiBozza,
    caricando: caricandoAllegati,
    errore: erroreAllegati,
    aggiungiFile: aggiungiAllegati,
    rimuovi: rimuoviAllegato,
    svuota: svuotaAllegati,
    incolla: incollaAllegati,
  } = useAllegatiBozza();
  const ticketIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (ticketIdRef.current === ticket.id) return;
    ticketIdRef.current = ticket.id;
    setModalita(emailInviabile ? "email" : "interno");
    setOggetto(ticket.sommario_problema?.trim() || "Aggiornamento ticket");
    setTesto("");
    setMenzioni([]);
    setErroreInvio("");
    setInvio(false);
    svuotaAllegati();
  }, [ticket.id, ticket.sommario_problema, emailInviabile, svuotaAllegati]);

  async function invia() {
    const contenuto = testo.trim();
    if (invio) return;
    if (!contenuto && allegatiBozza.length === 0) return;
    setErroreInvio("");
    const allegatiIds = allegatiBozza.map((a) => a.id);

    if (modalita === "email") {
      if (!emailInviabile) return;
      setInvio(true);
      const ok = await onInviaEmail(
        oggetto.trim() || "Aggiornamento ticket",
        contenuto,
        casellaInvioId || undefined,
        allegatiIds
      );
      setInvio(false);
      if (ok) {
        setTesto("");
        svuotaAllegati();
      } else {
        setErroreInvio("Invio non riuscito. Controlla l'errore in alto.");
      }
      return;
    }

    setInvio(true);
    const ok = await onInviaInterno(contenuto, menzioni, allegatiIds);
    setInvio(false);
    if (ok) {
      setTesto("");
      setMenzioni([]);
      svuotaAllegati();
    } else {
      setErroreInvio("Salvataggio non riuscito. Controlla l'errore in alto.");
    }
  }

  return (
    <section className="overflow-hidden rounded-card border border-white/70 bg-white/80 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
      <div className="flex items-center gap-2.5 border-b border-crema-bordo/70 bg-white/30 px-5 py-3.5">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
          <MessageIcon className="h-4 w-4" />
        </div>
        <div>
          <h2 className="font-display text-base font-semibold tracking-tight text-inchiostro">
            Nuovo Messaggio
          </h2>
          <p className="text-xs text-caldo-testo">Email al cliente o nota interna</p>
        </div>
      </div>

      {isClosed ? (
        <p className="px-5 py-6 text-sm text-caldo-testo">
          Il ticket è chiuso: riaprilo per inviare nuovi messaggi.
        </p>
      ) : (
        <div className="bg-white/40 transition-colors duration-200 focus-within:border-inchiostro focus-within:ring-2 focus-within:ring-inchiostro/15">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-crema-bordo/70 bg-white/40 px-3 py-2">
            <div
              role="group"
              aria-label="Tipo di invio"
              className="flex rounded-full bg-white/80 p-1 shadow-sm"
            >
              <button
                type="button"
                aria-pressed={modalita === "email"}
                onClick={() => {
                  setModalita("email");
                  setErroreInvio("");
                  if (!oggetto.trim()) {
                    setOggetto(
                      ticket.sommario_problema?.trim() || "Aggiornamento ticket"
                    );
                  }
                }}
                disabled={!emailInviabile}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  modalita === "email"
                    ? "bg-inchiostro text-white"
                    : "text-caldo-testo hover:text-inchiostro"
                }`}
              >
                <MailIcon className="h-3.5 w-3.5" />
                Email al cliente
              </button>
              <button
                type="button"
                aria-pressed={modalita === "interno"}
                onClick={() => {
                  setModalita("interno");
                  setErroreInvio("");
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                  modalita === "interno"
                    ? "bg-inchiostro text-white"
                    : "text-caldo-testo hover:text-inchiostro"
                }`}
              >
                <MessageIcon className="h-3.5 w-3.5" />
                Nota interna
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-caldo-testo">
              {modalita === "email" && caselleInvio.length > 0 && (
                <label className="flex items-center gap-1">
                  <span>Da:</span>
                  <select
                    value={casellaInvioId}
                    onChange={(e) => onCambiaCasellaInvio(e.target.value)}
                    disabled={invio}
                    aria-label="Casella mittente"
                    className="max-w-[220px] cursor-pointer rounded-full border border-crema-bordo bg-white/80 px-2 py-1 text-[11px] font-medium text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {caselleInvio.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.indirizzo}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {modalita === "email" && caselleInvio.length === 0 && emailInviabile && (
                <span>Da: casella automatica</span>
              )}
              <span>
                {modalita === "email"
                  ? emailInviabile
                    ? `A: ${ticket.email}`
                    : "Email non disponibile"
                  : "Visibile solo agli operatori"}
              </span>
            </div>
          </div>

          {modalita === "email" && (
            <input
              type="text"
              value={oggetto}
              onChange={(e) => setOggetto(e.target.value)}
              placeholder="Oggetto email"
              className="w-full border-b border-crema-bordo/70 bg-transparent px-4 py-2.5 text-xs text-inchiostro placeholder-caldo-testo focus:outline-none sm:text-sm"
            />
          )}

          {modalita === "interno" && (
            <div className="border-b border-crema-bordo/70 px-4 py-2">
              <MenzionePicker
                operatori={operatori}
                selezionati={menzioni}
                onChange={setMenzioni}
                onInserisci={(nome) =>
                  setTesto(
                    (t) => `${t}${t && !t.endsWith(" ") ? " " : ""}@${nome} `
                  )
                }
                escludiId={operatoreCorrenteId}
                disabled={invio}
              />
            </div>
          )}

          <textarea
            value={testo}
            onChange={(e) => setTesto(e.target.value)}
            onPaste={(e) => {
              if (incollaAllegati(e.clipboardData)) e.preventDefault();
            }}
            rows={5}
            placeholder={
              modalita === "email"
                ? "Scrivi la risposta al cliente..."
                : "Scrivi una nota interna..."
            }
            className="min-h-[120px] w-full resize-y border-0 bg-transparent p-4 text-xs text-inchiostro placeholder-caldo-testo focus:ring-0 sm:text-sm"
          />

          <div className="border-t border-crema-bordo/70 px-4 py-2.5">
            <AllegatiPicker
              allegati={allegatiBozza}
              caricando={caricandoAllegati}
              errore={erroreAllegati}
              onAggiungi={aggiungiAllegati}
              onRimuovi={rimuoviAllegato}
              disabled={invio}
            />
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-crema-bordo/70 bg-white/40 px-4 py-2.5">
            <span className="text-[10px] text-caldo-testo">
              {erroreInvio ||
                (modalita === "email"
                  ? "Verrà inviata un'email al cliente."
                  : "Il messaggio resta interno alla conversazione del ticket.")}
            </span>
            <button
              type="button"
              onClick={() => void invia()}
              disabled={
                invio ||
                (!testo.trim() && allegatiBozza.length === 0) ||
                (modalita === "email" && !emailInviabile)
              }
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-inchiostro px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
            >
              {invio ? (
                <>
                  <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                  Invio...
                </>
              ) : (
                <>
                  <SendIcon className="h-3.5 w-3.5" />
                  {modalita === "email" ? "Invia messaggio" : "Salva nota"}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
