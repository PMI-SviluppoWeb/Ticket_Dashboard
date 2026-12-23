"use client";

import type { ReactNode } from "react";
import { ChevronDownIcon } from "@/components/icons";

// Card richiudibile del dettaglio ticket. Il titolo e' un bottone vero, le
// eventuali azioni stanno FUORI dal bottone (un bottone dentro un bottone non
// e' valido e ruberebbe il click). Il contenuto e' montato solo quando aperto:
// le sezioni chiuse non fanno richieste ne' occupano altezza.
interface SezioneProps {
  id: string;
  titolo: string;
  sottotitolo?: string;
  icona?: ReactNode;
  azioni?: ReactNode;
  aperta: boolean;
  onToggle: () => void;
  children: ReactNode;
  className?: string;
  tono?: "neutro" | "attenzione";
}

export default function Sezione({
  id,
  titolo,
  sottotitolo,
  icona,
  azioni,
  aperta,
  onToggle,
  children,
  className = "",
  tono = "neutro",
}: SezioneProps) {
  return (
    <section
      id={id}
      className={`rounded-card border shadow-glass ring-1 backdrop-blur-xl ${
        tono === "attenzione"
          ? "border-stato-attesa-bordo bg-stato-attesa-bg/70 ring-stato-attesa-bordo/50"
          : "border-white/70 bg-white/80 ring-white/50"
      } ${className}`}
    >
      <div className="flex items-center gap-2 px-5 py-3.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={aperta}
          aria-controls={`sezione-${id}`}
          className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro focus-visible:ring-offset-2 focus-visible:ring-offset-white"
        >
          {icona && (
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
              {icona}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-base font-semibold tracking-tight text-inchiostro">
              {titolo}
            </span>
            {sottotitolo && (
              <span className="mt-0.5 block truncate text-xs text-caldo-testo">
                {sottotitolo}
              </span>
            )}
          </span>
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/70 ring-1 ring-white/70 transition-colors duration-200 group-hover:bg-white">
            <ChevronDownIcon
              className={`h-4 w-4 text-caldo-testo transition-transform duration-200 ${
                aperta ? "rotate-180" : ""
              }`}
            />
          </span>
        </button>
        {azioni && <div className="shrink-0">{azioni}</div>}
      </div>

      {aperta && (
        <div
          id={`sezione-${id}`}
          className="border-t border-crema-bordo/70 px-5 py-4"
        >
          {children}
        </div>
      )}
    </section>
  );
}
