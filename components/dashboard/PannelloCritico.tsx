"use client";

import Link from "next/link";
import type { TicketCriticoDashboard } from "@/lib/types";
import { AlertTriangleIcon, ChevronRightIcon } from "@/components/icons";

const MAX_RIGHE = 5;

function formattaMinuti(minuti: number | null): string {
  if (!minuti || minuti <= 0) return "oltre SLA";
  if (minuti < 60) return `${minuti} min`;
  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;
  return resto > 0 ? `${ore}h ${resto}m` : `${ore}h`;
}

// Avviso in cima alla dashboard: i ticket prioritari assegnati all'operatore
// che sono in scadenza o hanno superato l'SLA di risoluzione. Non è un badge
// passivo: ogni riga porta al ticket, perché la richiesta è "risolvilo".
export default function PannelloCritico({
  tickets,
  className = "",
}: {
  tickets: TicketCriticoDashboard[];
  className?: string;
}) {
  if (tickets.length === 0) return null;

  const mostrati = tickets.slice(0, MAX_RIGHE);
  const restanti = tickets.length - mostrati.length;

  return (
    <section
      className={`rounded-card border border-stato-urgenza-bordo bg-stato-urgenza-bg p-4 ${className}`}
      aria-label="Ticket prioritari da risolvere"
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-control bg-white/70 text-stato-urgenza-testo">
          <AlertTriangleIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-stato-urgenza-testo">
            {tickets.length === 1
              ? "1 ticket prioritario da risolvere"
              : `${tickets.length} ticket prioritari da risolvere`}
          </h2>
          <p className="mt-0.5 text-xs text-stato-urgenza-testo/80">
            Aperti, assegnati a te e vicini o oltre la scadenza di risoluzione
            SLA. Vanno chiusi per primi.
          </p>
        </div>
      </div>

      <ul className="mt-3 space-y-1.5">
        {mostrati.map((t) => (
          <li key={t.id}>
            <Link
              href={`/tickets/${t.id}`}
              className="flex items-center gap-3 rounded-control border border-stato-urgenza-bordo/40 bg-white/75 px-3 py-2 transition-colors duration-200 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stato-urgenza-testo"
            >
              <span className="tabular shrink-0 text-[11px] font-bold text-caldo-testo">
                {t.numero}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-inchiostro">
                {t.cliente}
                <span className="font-normal text-caldo-testo"> · {t.sommario}</span>
              </span>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                  t.sla === "scaduto"
                    ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
                    : "border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo"
                }`}
              >
                {t.sla === "scaduto"
                  ? `Oltre SLA ${formattaMinuti(t.oltre_minuti)}`
                  : "In scadenza"}
              </span>
              <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-caldo-testo" />
            </Link>
          </li>
        ))}
      </ul>

      {restanti > 0 && (
        <p className="mt-2 pl-1 text-[11px] font-medium text-stato-urgenza-testo/80">
          +{restanti} {restanti === 1 ? "altro ticket" : "altri ticket"} da
          controllare nell&apos;elenco qui sotto.
        </p>
      )}
    </section>
  );
}
