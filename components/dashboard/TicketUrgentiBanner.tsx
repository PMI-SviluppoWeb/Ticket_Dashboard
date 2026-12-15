import Link from "next/link";
import type { TicketUrgenteDashboard } from "@/lib/types";
import { AlertTriangleIcon, ChevronDownIcon } from "@/components/icons";

export default function TicketUrgentiBanner({
  urgenti,
}: {
  urgenti: TicketUrgenteDashboard[];
}) {
  if (urgenti.length === 0) return null;
  const mostrati = urgenti.slice(0, 9);

  return (
    <details className="group shrink-0 overflow-hidden rounded-card border border-stato-urgenza-bordo bg-stato-urgenza-bg/70 shadow-glass ring-1 ring-white/50">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3 transition hover:bg-stato-urgenza-bg [&::-webkit-details-marker]:hidden">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/70 text-stato-urgenza-testo ring-1 ring-stato-urgenza-bordo">
          <AlertTriangleIcon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-stato-urgenza-testo">
            Ticket urgenti non ancora lavorati
          </span>
          <span className="block text-[11px] text-stato-urgenza-testo/80">
            Clicca per mostrare i ticket
          </span>
        </span>
        <span className="tabular shrink-0 rounded-full border border-stato-urgenza-bordo bg-white/80 px-2.5 py-0.5 text-[11px] font-bold text-stato-urgenza-testo">
          {urgenti.length}
        </span>
        <ChevronDownIcon className="h-4 w-4 shrink-0 text-stato-urgenza-testo transition-transform duration-200 group-open:rotate-180" />
      </summary>

      <div className="border-t border-stato-urgenza-bordo/50 bg-white/55 p-2.5">
        <ul className="grid max-h-[32vh] gap-2 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
          {mostrati.map((t) => (
            <li key={t.id} className="min-w-0">
              <Link
                href={`/tickets/${t.id}`}
                className="flex min-w-0 items-start gap-2 rounded-control border border-stato-urgenza-bordo/50 bg-white/85 px-3 py-2 transition hover:border-stato-urgenza-bordo hover:bg-white"
              >
                <span className="tabular shrink-0 text-[10px] font-bold text-caldo-testo">
                  {t.numero}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-inchiostro">
                    {t.cliente}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-caldo-testo">
                    {t.sommario}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ring-1 ${
                    t.assegnato_a_me
                      ? "bg-stato-info-bg text-stato-info-testo ring-stato-info-bordo"
                      : "bg-white text-caldo-testo ring-crema-contorno"
                  }`}
                >
                  {t.assegnato_a_me ? "Mio" : "Non assegnato"}
                </span>
              </Link>
            </li>
          ))}
        </ul>

        {urgenti.length > mostrati.length && (
          <Link
            href="/notifiche"
            className="mt-2 inline-flex text-[11px] font-semibold text-stato-urgenza-testo hover:underline"
          >
            Vedi tutti i {urgenti.length} ticket urgenti nelle Notifiche
          </Link>
        )}
      </div>
    </details>
  );
}
