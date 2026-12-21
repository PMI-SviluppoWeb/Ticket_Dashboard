"use client";

import { useEffect, useRef, useState } from "react";
import { PlusIcon, UserIcon, XIcon } from "@/components/icons";

export interface OperatoreAssegnabile {
  id: string;
  nome: string;
  ruolo?: string;
}

interface AssegnatariTicketProps {
  operatori: OperatoreAssegnabile[];
  selezionati: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

// Assegnatari multipli del ticket, tutti con lo stesso ruolo: chip rimovibili
// + pannello per aggiungere/togliere operatori attivi.
export default function AssegnatariTicket({
  operatori,
  selezionati,
  onChange,
  disabled = false,
}: AssegnatariTicketProps) {
  const [aperto, setAperto] = useState(false);
  const contenitoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aperto) return;
    const suClick = (e: MouseEvent) => {
      if (!contenitoreRef.current?.contains(e.target as Node)) setAperto(false);
    };
    const suEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAperto(false);
    };
    document.addEventListener("mousedown", suClick);
    document.addEventListener("keydown", suEsc);
    return () => {
      document.removeEventListener("mousedown", suClick);
      document.removeEventListener("keydown", suEsc);
    };
  }, [aperto]);

  const perId = new Map(operatori.map((o) => [o.id, o]));
  const selezionatiSet = new Set(selezionati);
  const disponibili = operatori.filter((o) => !selezionatiSet.has(o.id));

  const aggiungi = (id: string) => {
    if (!selezionatiSet.has(id)) onChange([...selezionati, id]);
  };
  const rimuovi = (id: string) => {
    onChange(selezionati.filter((x) => x !== id));
  };

  return (
    <div ref={contenitoreRef} className="relative mt-1">
      <div className="flex min-h-[30px] flex-wrap items-center gap-1 rounded-[18px] border border-inchiostro/20 bg-white px-2 py-1 shadow-sm">
        {selezionati.length === 0 && (
          <span className="px-1 text-[11px] font-medium text-caldo-testo">
            Non assegnato
          </span>
        )}
        {selezionati.map((id) => {
          const op = perId.get(id);
          if (!op) return null;
          return (
            <span
              key={id}
              className="inline-flex max-w-full items-center gap-1 rounded-full bg-stato-ok-bg px-2 py-0.5 text-[10px] font-semibold text-stato-ok-testo ring-1 ring-stato-ok-bordo"
            >
              <UserIcon className="h-2.5 w-2.5 shrink-0" />
              <span className="max-w-[110px] truncate">{op.nome}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => rimuovi(id)}
                aria-label={`Rimuovi ${op.nome}`}
                className="cursor-pointer rounded-full p-0.5 text-stato-ok-testo/70 transition hover:bg-white/70 hover:text-stato-ok-testo disabled:cursor-not-allowed disabled:opacity-40"
              >
                <XIcon className="h-2.5 w-2.5" />
              </button>
            </span>
          );
        })}
        <button
          type="button"
          disabled={disabled}
          onClick={() => setAperto((v) => !v)}
          aria-expanded={aperto}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-crema-contorno bg-white px-2 py-0.5 text-[10px] font-semibold text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-40"
        >
          <PlusIcon className="h-2.5 w-2.5" />
          Aggiungi
        </button>
      </div>

      {aperto && (
        <div className="absolute left-0 top-full z-40 mt-1 w-64 rounded-2xl border border-crema-contorno bg-white p-2 shadow-glass">
          <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-caldo-testo">
            Assegnatari
          </p>
          {operatori.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-caldo-testo">Nessun operatore disponibile.</p>
          ) : (
            <ul className="max-h-56 overflow-y-auto">
              {operatori.map((op) => {
                const attivo = selezionatiSet.has(op.id);
                return (
                  <li key={op.id}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => (attivo ? rimuovi(op.id) : aggiungi(op.id))}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-control px-2 py-1.5 text-left text-xs text-inchiostro transition hover:bg-crema-scuro disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span className="truncate">
                        {op.nome}
                        {op.ruolo ? (
                          <span className="ml-1 text-[10px] text-caldo-testo">({op.ruolo})</span>
                        ) : null}
                      </span>
                      <span
                        className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${
                          attivo
                            ? "border-inchiostro bg-inchiostro text-white"
                            : "border-crema-contorno bg-white"
                        }`}
                      >
                        {attivo ? "✓" : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {disponibili.length === 0 && operatori.length > 0 && (
            <p className="border-t border-crema-bordo px-2 pt-2 text-[10px] text-caldo-testo">
              Tutti gli operatori sono già assegnatari.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
