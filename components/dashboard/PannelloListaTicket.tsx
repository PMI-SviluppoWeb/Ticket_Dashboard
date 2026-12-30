import type { DragEvent } from "react";
import type { TicketListRow } from "@/lib/types";
import SectionBar from "@/components/SectionBar";
import TicketTable from "@/components/TicketTable";
import Pannello from "./Pannello";
import { LoaderIcon, PlusIcon, RefreshIcon } from "@/components/icons";

interface Props {
  id?: string;
  titolo: string;
  icona?: (props: { className?: string }) => JSX.Element;
  tickets: TicketListRow[];
  totale: number;
  pagina: number;
  paginaSize: number;
  onPageChange: (pagina: number) => void;
  loading: boolean;
  error?: string;
  variante: "mini" | "compatto";
  vuotoTitolo: string;
  vuotoTesto: string;
  currentOperator?: string;
  onTakeTicket?: (id: string) => void;
  onReleaseTicket?: (id: string) => void;
  onDeleteTicket?: (id: string) => void;
  onAssignTicket?: (ticket: TicketListRow) => void;
  onCollaborateTicket?: (id: string) => void;
  canDelete?: boolean;
  onRefresh?: () => void;
  onNuovoTicket?: () => void;
  className?: string;
  // Su desktop riempie in altezza la colonna che lo contiene.
  riempi?: boolean;
  // Toggle della coda "Ticket in arrivo": non assegnati vs presi in carico
  // da tutto il team.
  vistaTicket?: "arrivo" | "team";
  onCambiaVistaTicket?: (vista: "arrivo" | "team") => void;
  // Filtro locale del pannello "I miei ticket": aperti (default), chiusi o tutti.
  vistaMiei?: "aperti" | "chiusi" | "tutti";
  onCambiaVistaMiei?: (vista: "aperti" | "chiusi" | "tutti") => void;
  // Chip "Risposte cliente": numero di ticket con una risposta del cliente
  // non ancora letta e filtro per mostrarli soltanto.
  risposteCliente?: number;
  filtroRisposteCliente?: boolean;
  onToggleFiltroRisposteCliente?: () => void;
  canDragTicket?: (ticket: TicketListRow) => boolean;
  onDragTicketStart?: (
    ticket: TicketListRow,
    event: DragEvent<HTMLAnchorElement>
  ) => void;
  onDragTicketEnd?: () => void;
}

// Pannello ticket riusabile della nuova dashboard: a sinistra la coda non
// assegnata (variante mini), a destra i miei ticket (variante compatta).
// Il componente non sa nulla di filtri o API: riceve righe e paginazione.
export default function PannelloListaTicket({
  id,
  titolo,
  icona,
  tickets,
  totale,
  pagina,
  paginaSize,
  onPageChange,
  loading,
  error,
  variante,
  vuotoTitolo,
  vuotoTesto,
  currentOperator,
  onTakeTicket,
  onReleaseTicket,
  onDeleteTicket,
  onAssignTicket,
  onCollaborateTicket,
  canDelete,
  onRefresh,
  onNuovoTicket,
  className = "",
  riempi = false,
  vistaTicket,
  onCambiaVistaTicket,
  vistaMiei,
  onCambiaVistaMiei,
  risposteCliente = 0,
  filtroRisposteCliente = false,
  onToggleFiltroRisposteCliente,
  canDragTicket,
  onDragTicketStart,
  onDragTicketEnd,
}: Props) {
  return (
    <section
      id={id}
      className={`scroll-mt-28 ${riempi ? "lg:flex lg:min-h-0 lg:flex-1 lg:flex-col" : ""}`}
    >
      <Pannello
        ariaLabel={titolo}
        className={`${riempi ? "lg:min-h-0 lg:flex-1" : ""} ${className}`}
      >
        <SectionBar titolo={titolo} icona={icona} conteggio={loading ? undefined : totale}>
          {vistaTicket && onCambiaVistaTicket && (
            <div
              role="group"
              aria-label="Filtra i ticket in arrivo"
              className="flex rounded-full bg-crema-scuro p-0.5"
            >
              <button
                type="button"
                aria-pressed={vistaTicket === "arrivo"}
                onClick={() => onCambiaVistaTicket("arrivo")}
                title="Ticket non ancora assegnati, da prendere in carico"
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors duration-200 ${
                  vistaTicket === "arrivo"
                    ? "bg-inchiostro text-white"
                    : "text-caldo-testo hover:text-inchiostro"
                }`}
              >
                Da prendere
              </button>
              <button
                type="button"
                aria-pressed={vistaTicket === "team"}
                onClick={() => onCambiaVistaTicket("team")}
                title="Ticket già presi in carico da altri operatori"
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors duration-200 ${
                  vistaTicket === "team"
                    ? "bg-inchiostro text-white"
                    : "text-caldo-testo hover:text-inchiostro"
                }`}
              >
                Assegnati ad altri
              </button>
            </div>
          )}
          {vistaMiei && onCambiaVistaMiei && (
            <div
              role="group"
              aria-label="Filtra i miei ticket"
              className="flex rounded-full bg-crema-scuro p-0.5"
            >
              {(
                [
                  { valore: "aperti", etichetta: "Aperti" },
                  { valore: "chiusi", etichetta: "Chiusi" },
                  { valore: "tutti", etichetta: "Tutti" },
                ] as const
              ).map((voce) => (
                <button
                  key={voce.valore}
                  type="button"
                  aria-pressed={vistaMiei === voce.valore}
                  onClick={() => onCambiaVistaMiei(voce.valore)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors duration-200 ${
                    vistaMiei === voce.valore
                      ? "bg-inchiostro text-white"
                      : "text-caldo-testo hover:text-inchiostro"
                  }`}
                >
                  {voce.etichetta}
                </button>
              ))}
            </div>
          )}
          {onToggleFiltroRisposteCliente &&
            (risposteCliente > 0 || filtroRisposteCliente) && (
              <button
                type="button"
                aria-pressed={filtroRisposteCliente}
                onClick={onToggleFiltroRisposteCliente}
                title={
                  filtroRisposteCliente
                    ? "Mostra di nuovo tutti i ticket"
                    : "Mostra solo i ticket con una nuova risposta del cliente"
                }
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro ${
                  filtroRisposteCliente
                    ? "border-inchiostro bg-inchiostro text-white"
                    : "border-lime-testo/25 bg-lime/30 text-lime-testo hover:bg-lime/45"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    filtroRisposteCliente ? "bg-lime" : "bg-lime-testo"
                  }`}
                />
                Risposte cliente
                {risposteCliente > 0 ? ` ${risposteCliente}` : ""}
              </button>
            )}
          {onNuovoTicket && (
            <button
              type="button"
              onClick={onNuovoTicket}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-inchiostro px-2.5 py-1 text-[10px] font-semibold text-white shadow-sm transition hover:bg-inchiostro-profondo"
            >
              <PlusIcon className="h-3 w-3" />
              Nuovo ticket
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label={`Aggiorna ${titolo}`}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          )}
        </SectionBar>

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
        ) : tickets.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
            <p className="text-sm font-medium text-inchiostro">{vuotoTitolo}</p>
            <p className="max-w-xs text-xs text-caldo-testo">{vuotoTesto}</p>
          </div>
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
            onAssignTicket={onAssignTicket}
            onCollaborateTicket={onCollaborateTicket}
            canDelete={canDelete}
            currentOperator={currentOperator}
            variante={variante}
            canDragTicket={canDragTicket}
            onDragTicketStart={onDragTicketStart}
            onDragTicketEnd={onDragTicketEnd}
          />
        )}

        {loading && tickets.length > 0 && (
          <span className="flex items-center justify-center gap-1.5 border-t border-crema-bordo/70 px-4 py-2 text-[10px] text-caldo-testo">
            <LoaderIcon className="h-3 w-3 animate-spin" />
            Aggiornamento…
          </span>
        )}
      </Pannello>
    </section>
  );
}

function Scheletro() {
  return (
    <div className="animate-pulse space-y-1 p-2">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex items-center gap-2.5 rounded-2xl px-3 py-3">
          <div className="h-8 w-8 shrink-0 rounded-xl bg-crema-scuro" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-2.5 w-1/3 rounded-full bg-crema-scuro" />
            <div className="h-2 w-2/3 rounded-full bg-crema-scuro" />
          </div>
          <div className="h-5 w-14 shrink-0 rounded-full bg-crema-scuro" />
        </div>
      ))}
    </div>
  );
}
