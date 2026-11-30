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
}: SezioneProps) {
  return (
    <section
      className={`rounded-panel border border-crema-contorno bg-white ${className}`}
    >
      <div className="flex items-center gap-2 px-5 py-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={aperta}
          aria-controls={`sezione-${id}`}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro focus-visible:ring-offset-2 focus-visible:ring-offset-white"
        >
          {icona && (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-crema-contorno bg-crema-scuro text-caldo-testo">
              {icona}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-inchiostro">
              {titolo}
            </span>
            {sottotitolo && (
              <span className="mt-0.5 block truncate text-xs text-caldo-testo">
                {sottotitolo}
              </span>
            )}
          </span>
          <ChevronDownIcon
            className={`h-4 w-4 shrink-0 text-caldo-testo transition-transform duration-200 ${
              aperta ? "rotate-180" : ""
            }`}
          />
        </button>
        {azioni && <div className="shrink-0">{azioni}</div>}
      </div>

      {aperta && (
        <div
          id={`sezione-${id}`}
          className="border-t border-crema-bordo px-5 py-4"
        >
          {children}
        </div>
      )}
    </section>
  );
}
