"use client";

import { useState } from "react";
import Link from "next/link";
import type { TicketUrgenteDashboard } from "@/lib/types";
import Modal from "@/components/ui/Modal";
import { AlertTriangleIcon, ChevronRightIcon } from "@/components/icons";

export default function TicketUrgentiBanner({
  urgenti,
  eyebrow = "Dashboard",
}: {
  urgenti: TicketUrgenteDashboard[];
  eyebrow?: string;
}) {
  const [aperto, setAperto] = useState(false);
  if (urgenti.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setAperto(true)}
        aria-haspopup="dialog"
        className="flex w-full shrink-0 cursor-pointer items-center gap-2.5 rounded-card border border-stato-urgenza-bordo bg-stato-urgenza-bg/70 px-4 py-3 text-left shadow-glass ring-1 ring-white/50 transition hover:bg-stato-urgenza-bg"
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white/70 text-stato-urgenza-testo ring-1 ring-stato-urgenza-bordo">
          <AlertTriangleIcon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-stato-urgenza-testo">
            Ticket urgenti non ancora lavorati
          </span>
          <span className="block text-[11px] text-stato-urgenza-testo/80">
            Clicca per aprire l&apos;elenco
          </span>
        </span>
        <span className="tabular shrink-0 rounded-full border border-stato-urgenza-bordo bg-white/80 px-2.5 py-0.5 text-[11px] font-bold text-stato-urgenza-testo">
          {urgenti.length}
        </span>
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-stato-urgenza-testo" />
      </button>

      <Modal
        open={aperto}
        onClose={() => setAperto(false)}
        title="Ticket urgenti non ancora lavorati"
        eyebrow={eyebrow}
        icon={<AlertTriangleIcon className="h-5 w-5" />}
        size="lg"
      >
        <p className="mb-3 text-xs text-caldo-testo">
          Ticket ad alta priorità assegnati a te o non ancora presi in carico.
        </p>
        <ul className="space-y-2">
          {urgenti.map((t) => (
            <li key={t.id} className="min-w-0">
              <Link
                href={`/tickets/${t.id}`}
                onClick={() => setAperto(false)}
                className="flex min-w-0 items-start gap-3 rounded-control border border-stato-urgenza-bordo/50 bg-white px-3.5 py-3 transition hover:border-stato-urgenza-bordo hover:bg-stato-urgenza-bg/30"
              >
                <span className="tabular shrink-0 pt-0.5 text-[11px] font-bold text-caldo-testo">
                  {t.numero}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-inchiostro">
                    {t.cliente}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-xs text-caldo-testo">
                    {t.sommario}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${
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
      </Modal>
    </>
  );
}
