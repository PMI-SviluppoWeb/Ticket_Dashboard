"use client";

import { useEffect, useState } from "react";
import type { Ticket } from "@/lib/types";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  STATUS_LABELS,
  STATUS_STYLES,
} from "@/components/badges";
import { MailIcon, PlusIcon, UserIcon, UserPlusIcon, CheckCircleIcon } from "@/components/icons";

export interface CommandBarItem {
  id: string;
  label: string;
}

interface TicketCommandBarProps {
  ticket: Ticket;
  isClosed: boolean;
  saving: boolean;
  emailInviabile: boolean;
  visible: boolean;
  items: readonly CommandBarItem[];
  onPrendiInCarico: () => void;
  onAssegna: () => void;
  onRispondi: () => void;
  onRichiediChiudi: () => void;
  onRiapri: () => void;
}

function iniziali(nome: string): string {
  const parti = nome.trim().split(/\s+/).slice(0, 2);
  return parti.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

// Barra comandi che compare quando la hero del ticket esce dallo schermo:
// tiene numero, stato, azioni rapide e le ancore alle sezioni sempre a portata
// di mano, senza il peso di un header sticky alto.
export default function TicketCommandBar({
  ticket,
  isClosed,
  saving,
  emailInviabile,
  visible,
  items,
  onPrendiInCarico,
  onAssegna,
  onRispondi,
  onRichiediChiudi,
  onRiapri,
}: TicketCommandBarProps) {
  const [attiva, setAttiva] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const nodi = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (nodi.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        const visibili = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visibili[0]) setAttiva(visibili[0].target.id);
      },
      { rootMargin: "-110px 0px -55% 0px", threshold: [0, 0.25, 0.5] }
    );
    nodi.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [items]);

  const prendibile = !isClosed && (ticket.stato !== "IN_CORSO" || !ticket.operatore);

  return (
    <div className="sticky top-0 z-30 h-0 print:hidden" aria-hidden={!visible}>
      <div
        className={`w-full px-1 pt-1 transition-all duration-300 ${
          visible
            ? "visible translate-y-0 opacity-100"
            : "invisible pointer-events-none -translate-y-[130%] opacity-0"
        }`}
      >
        <div className="rounded-card border border-white/70 bg-white/90 px-3 py-2.5 shadow-glass ring-1 ring-white/60 backdrop-blur-xl">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-inchiostro font-display text-[10px] font-semibold text-lime">
              {iniziali(ticket.cliente)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="tabular shrink-0 text-[10px] font-semibold text-caldo-testo">
                  {ticket.numero}
                </span>
                <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${STATUS_STYLES[ticket.stato]}`}>
                  {STATUS_LABELS[ticket.stato]}
                </span>
                <span className={`hidden shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold sm:inline ${PRIORITY_STYLES[ticket.priorita]}`}>
                  {PRIORITY_LABELS[ticket.priorita]}
                </span>
              </div>
              <p className="truncate text-xs font-semibold text-inchiostro">
                {ticket.sommario_problema}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {prendibile && (
                <button
                  type="button"
                  onClick={onPrendiInCarico}
                  disabled={saving}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-inchiostro px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
                >
                  <UserPlusIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Prendi</span>
                </button>
              )}
              {!isClosed && (
                <button
                  type="button"
                  onClick={onAssegna}
                  disabled={saving}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stato-info-bordo bg-stato-info-bg px-3 py-1.5 text-[11px] font-semibold text-stato-info-testo shadow-sm transition hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro disabled:opacity-50"
                >
                  <UserIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Assegna</span>
                </button>
              )}
              {!isClosed && emailInviabile && (
                <button
                  type="button"
                  onClick={onRispondi}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stato-info-bordo bg-stato-info-bg px-3 py-1.5 text-[11px] font-semibold text-stato-info-testo shadow-sm transition hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro"
                >
                  <MailIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Rispondi</span>
                </button>
              )}
              {!isClosed ? (
                <button
                  type="button"
                  onClick={onRichiediChiudi}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stato-info-bordo bg-stato-info-bg px-3 py-1.5 text-[11px] font-semibold text-stato-info-testo shadow-sm transition hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro"
                >
                  <CheckCircleIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Chiudi</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRiapri}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-stato-info-bordo bg-stato-info-bg px-3 py-1.5 text-[11px] font-semibold text-stato-info-testo shadow-sm transition hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro"
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Riapri</span>
                </button>
              )}
            </div>
          </div>

          <nav
            aria-label="Sezioni del ticket"
            className="mt-2 flex items-center gap-1 overflow-x-auto border-t border-crema-bordo/60 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {items.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors duration-200 ${
                  attiva === item.id
                    ? "bg-inchiostro text-white"
                    : "text-caldo-testo hover:bg-white hover:text-inchiostro"
                }`}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
