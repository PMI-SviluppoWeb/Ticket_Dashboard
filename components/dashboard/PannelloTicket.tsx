import type { TicketListRow } from "@/lib/types";
import FiltersBar, { OrdinaPill, type Filters } from "@/components/FiltersBar";
import SectionBar from "@/components/SectionBar";
import TicketTable from "@/components/TicketTable";
import Pannello from "./Pannello";
import { TicketIcon } from "@/components/icons";

interface PannelloTicketProps {
  tickets: TicketListRow[];
  totale: number;
  pagina: number;
  paginaSize: number;
  loading: boolean;
  error: string;
  filters: Filters;
  moduli: string[];
  operatori: string[];
  onFiltersChange: (patch: Partial<Filters>) => void;
  onPageChange: (pagina: number) => void;
  onAzzera: () => void;
  onTakeTicket?: (id: string) => void;
  onReleaseTicket?: (id: string) => void;
  onDeleteTicket?: (id: string) => void;
  canDelete?: boolean;
  currentOperator?: string;
  className?: string;
}

// Colonna sinistra alta: i ticket con tutti i filtri. La tabella usa la
// variante compatta: in una cella da 7/12 le colonne a larghezza fissa non
// entrano e andrebbero a capo.
export default function PannelloTicket({
  tickets,
  totale,
  pagina,
  paginaSize,
  loading,
  error,
  filters,
  moduli,
  operatori,
  onFiltersChange,
  onPageChange,
  onAzzera,
  onTakeTicket,
  onReleaseTicket,
  onDeleteTicket,
  canDelete = false,
  currentOperator = "",
  className = "",
}: PannelloTicketProps) {
  return (
    <Pannello ariaLabel="Ticket" className={className}>
      <SectionBar titolo="Ticket" icona={TicketIcon} conteggio={totale}>
        <OrdinaPill
          value={filters.ordina}
          onChange={(ordina) => onFiltersChange({ ordina })}
        />
        <button
          type="button"
          onClick={onAzzera}
          className="cursor-pointer rounded-full border border-white/70 bg-white/60 px-3 py-1 text-xs font-semibold text-caldo-testo shadow-sm transition-colors duration-200 hover:bg-white hover:text-inchiostro"
        >
          Azzera filtri
        </button>
      </SectionBar>

      <FiltersBar
        filters={filters}
        moduli={moduli}
        operatori={operatori}
        onChange={onFiltersChange}
      />

      {error && (
        <p
          role="alert"
          className="mx-4 mt-3 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
        >
          {error}
        </p>
      )}

      {loading && tickets.length === 0 ? (
        <Scheletro />
      ) : (
        <TicketTable
          tickets={tickets}
          pagina={pagina}
          totale={totale}
          paginaSize={paginaSize}
          onPageChange={onPageChange}
          onTakeTicket={onTakeTicket}
          onReleaseTicket={onReleaseTicket}
          onDeleteTicket={onDeleteTicket}
          canDelete={canDelete}
          currentOperator={currentOperator}
          variante="compatto"
        />
      )}
    </Pannello>
  );
}

function Scheletro() {
  return (
    <div className="animate-pulse space-y-1 p-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-2.5 rounded-2xl px-3 py-3">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-crema-scuro" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-2.5 w-1/3 rounded-full bg-crema-scuro" />
            <div className="h-2 w-2/3 rounded-full bg-crema-scuro" />
            <div className="h-2 w-1/2 rounded-full bg-crema-scuro" />
          </div>
          <div className="h-5 w-16 shrink-0 rounded-full bg-crema-scuro" />
        </div>
      ))}
    </div>
  );
}
