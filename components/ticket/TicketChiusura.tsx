"use client";

import Link from "next/link";
import type { Rapportino, Ticket } from "@/lib/types";
import { BookIcon, ClockIcon } from "@/components/icons";
import {
  ARCA_STATO_CLASSE,
  ARCA_STATO_LABEL,
  RAPPORTINO_STATO_CLASSE,
  RAPPORTINO_STATO_LABEL,
  formatMinuti,
} from "@/components/rapportini/formato";

// Riepilogo compatto per i ticket chiusi: prende il posto della card
// "Lavorazione" e tiene insieme data di chiusura, tempo e rapportino.
interface TicketChiusuraProps {
  ticket: Ticket;
  rapportino: Rapportino | null;
  rapportinoLoading: boolean;
  generando: boolean;
  onGenera: () => void;
  tempoEffettivo: string;
  onTempo: (v: string) => void;
  savingTempo: boolean;
  onSalvaTempo: () => void;
  totaleCronometro?: number | null;
  onUsaTotaleCronometro?: () => void;
}

export default function TicketChiusura({
  ticket,
  rapportino,
  rapportinoLoading,
  generando,
  onGenera,
  tempoEffettivo,
  onTempo,
  savingTempo,
  onSalvaTempo,
  totaleCronometro = null,
  onUsaTotaleCronometro,
}: TicketChiusuraProps) {
  return (
    <section className="rounded-card border border-white/70 bg-white/80 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
      <div className="flex items-center gap-2 border-b border-crema-bordo px-5 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
          <ClockIcon className="h-4 w-4" />
        </span>
        <div>
          <h2 className="font-display text-base font-semibold tracking-tight text-inchiostro">Chiusura</h2>
          <p className="text-xs text-caldo-testo">Ore e rapportino del ticket</p>
        </div>
      </div>

      <div className="space-y-3 px-5 py-4 text-xs">
        <div className="flex items-center justify-between gap-3">
          <span className="text-caldo-testo">Chiuso il</span>
          <span className="tabular font-semibold text-inchiostro">
            {ticket.data_chiusura ?? "—"}
          </span>
        </div>

        <div className="space-y-1.5 border-t border-crema-bordo pt-3">
          <label
            htmlFor="tempo-effettivo"
            className="block text-[10px] font-semibold uppercase tracking-wider text-caldo-testo"
          >
            Tempo effettivo
          </label>
          <div className="flex items-center gap-2">
            <input
              id="tempo-effettivo"
              type="text"
              value={tempoEffettivo}
              onChange={(e) => onTempo(e.target.value)}
              placeholder="es. 2:30"
              className="tabular w-24 rounded-full border border-white/70 bg-white/80 px-3 py-1.5 text-xs text-inchiostro placeholder-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
            />
            <span className="text-[10px] text-caldo-testo">ore:minuti</span>
            <button
              type="button"
              onClick={onSalvaTempo}
              disabled={savingTempo || !tempoEffettivo.trim()}
              className="ml-auto cursor-pointer rounded-full bg-inchiostro px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
            >
              {savingTempo ? "Salvo…" : "Salva"}
            </button>
          </div>
          {ticket.tempo_effettivo_minuti !== null &&
            ticket.tempo_effettivo_minuti !== undefined && (
              <p className="text-[11px] text-caldo-testo">
                Registrato:{" "}
                <strong className="tabular text-stato-ok-testo">
                  {Math.floor(ticket.tempo_effettivo_minuti / 60)}h{" "}
                  {ticket.tempo_effettivo_minuti % 60}m
                </strong>
              </p>
            )}
          {totaleCronometro !== null && totaleCronometro > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-control border border-crema-contorno bg-crema-scuro/40 px-2.5 py-2 text-[11px]">
              <span className="text-caldo-testo">
                Somma voci cronometro:{" "}
                <strong className="tabular text-inchiostro">
                  {formatMinuti(totaleCronometro)}
                </strong>
              </span>
              {onUsaTotaleCronometro && (
                <button
                  type="button"
                  onClick={onUsaTotaleCronometro}
                  className="ml-auto cursor-pointer rounded-full border border-crema-contorno bg-white px-2.5 py-1 text-[10px] font-semibold text-inchiostro transition hover:bg-crema-scuro"
                >
                  Usa questo totale
                </button>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-crema-bordo pt-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
              <BookIcon className="h-3.5 w-3.5" />
              Rapportino
            </span>
            {rapportino && (
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  RAPPORTINO_STATO_CLASSE[rapportino.stato] ??
                  RAPPORTINO_STATO_CLASSE.bozza
                }`}
              >
                {RAPPORTINO_STATO_LABEL[rapportino.stato] ?? rapportino.stato}
              </span>
            )}
          </div>

          {rapportinoLoading ? (
            <div className="flex justify-center py-3">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-inchiostro border-t-transparent" />
            </div>
          ) : rapportino ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono font-semibold text-inchiostro">
                  {rapportino.numero}
                </span>
                <span className="tabular rounded border border-stato-ok-bordo bg-stato-ok-bg px-2 py-0.5 font-bold text-stato-ok-testo">
                  {formatMinuti(rapportino.minuti_totali)}
                </span>
              </div>
              {rapportino.voci.length > 0 && (
                <ul className="space-y-0.5 text-[11px] text-caldo-testo">
                  {rapportino.voci.map((v) => (
                    <li key={v.operatore} className="flex items-center justify-between">
                      <span className="truncate">{v.operatore}</span>
                      <span className="tabular">{formatMinuti(v.minuti)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex items-center justify-between gap-3 border-t border-crema-bordo pt-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
                  Arca
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    ARCA_STATO_CLASSE[rapportino.arca_stato] ??
                    ARCA_STATO_CLASSE.da_configurare
                  }`}
                >
                  {ARCA_STATO_LABEL[rapportino.arca_stato] ?? rapportino.arca_stato}
                </span>
              </div>
              {rapportino.arca_numero_doc && (
                <p className="tabular text-[11px] font-semibold text-inchiostro">
                  Documento n. {rapportino.arca_numero_doc}
                </p>
              )}
              {rapportino.arca_errore && (
                <p className="text-[10px] leading-relaxed text-stato-urgenza-testo">
                  {rapportino.arca_errore}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/rapportini/${rapportino.id}`}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-inchiostro px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-inchiostro-profondo"
                >
                  Apri rapportino
                </Link>
                {rapportino.stato === "bozza" && (
                  <button
                    type="button"
                    onClick={onGenera}
                    disabled={generando}
                    className="cursor-pointer rounded-full border border-inchiostro/20 bg-white px-3 py-1.5 text-[11px] font-medium text-inchiostro shadow-sm transition hover:border-inchiostro/45 hover:bg-crema-scuro disabled:opacity-50"
                  >
                    {generando ? "Rigenero…" : "Rigenera dai dati"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-caldo-testo">
                Nessun rapportino ancora: viene creato alla chiusura con ore, note e
                dati cliente.
              </p>
              <button
                type="button"
                onClick={onGenera}
                disabled={generando}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-control bg-inchiostro px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
              >
                {generando ? "Genero…" : "Genera rapportino"}
              </button>
            </div>
          )}

          <p className="mt-2 text-[10px] text-caldo-testo">
            {rapportino?.arca_stato === "inviato"
              ? `Inviato ad Arca${
                  rapportino.arca_numero_doc
                    ? ` (n. ${rapportino.arca_numero_doc})`
                    : ""
                }.`
              : rapportino?.arca_stato === "errore"
                ? "Invio Arca non riuscito: riprova dal rapportino."
                : rapportino?.arca_stato === "in_corso"
                  ? "Invio ad Arca in corso…"
                  : rapportino?.arca_stato === "da_configurare"
                    ? "Arca non configurata: imposta ARCA_WEB_* nel server."
                    : rapportino?.arca_stato === "da_inviare" &&
                        rapportino.stato === "confermato"
                      ? "Pronto per l'invio ad Arca dal rapportino."
                      : "Il documento Arca si crea alla conferma del rapportino."}
          </p>
        </div>
      </div>
    </section>
  );
}
