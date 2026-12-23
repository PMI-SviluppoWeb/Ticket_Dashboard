"use client";

import type { DashboardSintesi } from "@/lib/types";
import { OrdinaPill } from "@/components/FiltersBar";
import NotificationBell from "@/components/NotificationBell";
import DashboardKpiStrip from "./DashboardKpiStrip";
import type { FiltriDashboardState } from "./FiltriDashboard";
import { CalendarIcon, RefreshIcon, SearchIcon, XIcon } from "@/components/icons";

interface DashboardCockpitProps {
  filtri: FiltriDashboardState;
  onChange: (patch: Partial<FiltriDashboardState>) => void;
  onAzzera: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  sintesi: DashboardSintesi | null;
  ticketUrgenti: number;
  ticketCritici: number;
  taskInLavorazione: number;
  taskInScadenza: number;
  progettiAttivi: number;
  progettiMedia: number | null;
  inboxDaVerificare: number;
  generatoIl: string | null;
}

const SELECT_CLASS =
  "cursor-pointer rounded-full border border-stato-info-bordo bg-stato-info-bg px-3 py-1.5 text-[11px] font-semibold text-stato-info-testo shadow-sm transition-colors hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro";

// Cockpit della dashboard: ricerca, filtri, azioni compatte (aggiorna,
// notifiche), data piccola e KPI in un'unica superficie chiara.
export default function DashboardCockpit({
  filtri,
  onChange,
  onAzzera,
  onRefresh,
  refreshing,
  sintesi,
  ticketUrgenti,
  ticketCritici,
  taskInLavorazione,
  taskInScadenza,
  progettiAttivi,
  progettiMedia,
  inboxDaVerificare,
  generatoIl,
}: DashboardCockpitProps) {
  const dataOggi = new Date().toLocaleDateString("it-IT", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  return (
    <section
      aria-label="Cockpit dashboard"
      className="rounded-card border border-white/70 bg-white/85 p-2.5 shadow-glass ring-1 ring-white/60 backdrop-blur-xl"
    >
      <div className="flex flex-wrap items-center gap-2">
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
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-stato-info-bordo bg-stato-info-bg px-2.5 py-1.5 text-[11px] font-semibold text-stato-info-testo shadow-sm transition hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro"
        >
          <XIcon className="h-3 w-3" />
          Azzera
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          <span
            className="hidden shrink-0 items-center gap-1.5 rounded-full border border-crema-contorno bg-white px-2.5 py-1.5 text-[10px] font-medium text-caldo-testo shadow-sm sm:inline-flex"
            suppressHydrationWarning
          >
            <CalendarIcon className="h-3 w-3" />
            {dataOggi}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label="Aggiorna dashboard"
            title="Aggiorna"
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-crema-contorno bg-white text-caldo-testo shadow-sm transition hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
          <NotificationBell compatta />
        </div>
      </div>

      <div className="mt-2 border-t border-crema-bordo/70 pt-2">
        <DashboardKpiStrip
          embedded
          sintesi={sintesi}
          ticketUrgenti={ticketUrgenti}
          ticketCritici={ticketCritici}
          taskInLavorazione={taskInLavorazione}
          taskInScadenza={taskInScadenza}
          progettiAttivi={progettiAttivi}
          progettiMedia={progettiMedia}
          inboxDaVerificare={inboxDaVerificare}
          generatoIl={generatoIl}
        />
      </div>
    </section>
  );
}
