"use client";

import { OrdinaPill } from "@/components/FiltersBar";
import { SearchIcon, XIcon } from "@/components/icons";
import type { Priorita, StatoTicket } from "@/lib/types";

export interface FiltriDashboardState {
  stato: StatoTicket | "TUTTI";
  priorita: Priorita | "TUTTE";
  q: string;
  ordina: string;
}

export const FILTRI_DASHBOARD_DEFAULT: FiltriDashboardState = {
  stato: "TUTTI",
  priorita: "TUTTE",
  q: "",
  ordina: "attivita",
};

interface Props {
  filtri: FiltriDashboardState;
  onChange: (patch: Partial<FiltriDashboardState>) => void;
  onAzzera: () => void;
}

const SELECT_CLASS =
  "cursor-pointer rounded-full border border-stato-info-bordo bg-stato-info-bg px-3 py-1.5 text-xs font-semibold text-stato-info-testo shadow-sm transition-colors hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro";

// Barra ricerca + filtri condivisa dalle liste ticket. La ricerca occupa la
// riga come nella nuova dashboard; i filtri restano compatti a destra e vanno
// a capo sugli schermi stretti.
export default function FiltriDashboard({ filtri, onChange, onAzzera }: Props) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-card border border-white/70 bg-white/85 p-2.5 shadow-glass ring-1 ring-white/60 backdrop-blur-xl">
      <div className="relative min-w-[220px] flex-1">
        <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-caldo-testo" />
        <input
          value={filtri.q}
          onChange={(e) => onChange({ q: e.target.value })}
          placeholder="Cerca ticket, clienti, moduli, numero…"
          aria-label="Cerca ticket"
          className="w-full rounded-full border border-stato-info-bordo bg-white/90 py-2.5 pl-11 pr-4 text-sm text-inchiostro shadow-sm placeholder:text-caldo-testo focus:border-inchiostro focus:bg-white focus:outline-none focus:ring-1 focus:ring-inchiostro"
        />
      </div>

      <select
        value={filtri.stato}
        onChange={(e) =>
          onChange({ stato: e.target.value as FiltriDashboardState["stato"] })
        }
        aria-label="Filtra per stato"
        className={SELECT_CLASS}
      >
        <option value="TUTTI">Tutti gli stati</option>
        <option value="NUOVO">Nuovo</option>
        <option value="IN_CORSO">In corso</option>
        <option value="RISOLTO">Risolto</option>
        <option value="CHIUSO">Chiuso</option>
      </select>

      <select
        value={filtri.priorita}
        onChange={(e) =>
          onChange({ priorita: e.target.value as FiltriDashboardState["priorita"] })
        }
        aria-label="Filtra per priorità"
        className={SELECT_CLASS}
      >
        <option value="TUTTE">Tutte le priorità</option>
        <option value="ALTA">Alta</option>
        <option value="MEDIA">Media</option>
        <option value="BASSA">Bassa</option>
      </select>

      <OrdinaPill value={filtri.ordina} onChange={(ordina) => onChange({ ordina })} />

      <button
        type="button"
        onClick={onAzzera}
        className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-full border border-stato-info-bordo bg-stato-info-bg px-2.5 py-1.5 text-[11px] font-semibold text-stato-info-testo shadow-sm transition hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro"
      >
        <XIcon className="h-3 w-3" />
        Azzera
      </button>
    </div>
  );
}
