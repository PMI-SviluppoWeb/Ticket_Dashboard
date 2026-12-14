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
  "cursor-pointer rounded-full border border-crema-contorno bg-white px-3 py-1.5 text-xs font-semibold text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro";

// Barra filtri condivisa dalle due liste della dashboard. Niente filtro
// operatore: ogni pannello ha già il suo scope (non assegnati / miei).
export default function FiltriDashboard({ filtri, onChange, onAzzera }: Props) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-card border border-crema-contorno bg-white p-2 shadow-sm">
      <div className="relative min-w-[190px] flex-1 sm:max-w-xs">
        <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-caldo-testo" />
        <input
          value={filtri.q}
          onChange={(e) => onChange({ q: e.target.value })}
          placeholder="Cerca ticket…"
          className="w-full rounded-full border border-crema-contorno bg-white py-1.5 pl-9 pr-3 text-xs text-inchiostro placeholder-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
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
        className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro"
      >
        <XIcon className="h-3 w-3" />
        Azzera
      </button>
    </div>
  );
}
