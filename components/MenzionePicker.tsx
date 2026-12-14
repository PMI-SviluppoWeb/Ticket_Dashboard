"use client";

import { useMemo, useState } from "react";
import { BellIcon, ChevronDownIcon, SearchIcon, XIcon } from "@/components/icons";

export interface OperatoreMenzionabile {
  id: string;
  nome: string;
}

interface Props {
  operatori: OperatoreMenzionabile[];
  selezionati: string[];
  onChange: (ids: string[]) => void;
  // Inserisce @Nome nel testo del composer/nota.
  onInserisci: (nome: string) => void;
  escludiId?: string | null;
  disabled?: boolean;
}

// Picker di menzioni: gli id viaggiano separati dal testo, quindi il server
// sa esattamente chi notificare (niente parsing fragile di @nome).
export default function MenzionePicker({
  operatori,
  selezionati,
  onChange,
  onInserisci,
  escludiId,
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  const disponibili = useMemo(() => {
    const cerca = q.trim().toLowerCase();
    return operatori
      .filter((o) => o.id !== escludiId)
      .filter((o) => !selezionati.includes(o.id))
      .filter((o) => !cerca || o.nome.toLowerCase().includes(cerca));
  }, [operatori, selezionati, escludiId, q]);

  const nomiSelezionati = operatori.filter((o) => selezionati.includes(o.id));

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center gap-1.5">
        {nomiSelezionati.map((o) => (
          <span
            key={o.id}
            className="inline-flex items-center gap-1 rounded-full bg-lime/25 px-2 py-0.5 text-[11px] font-semibold text-lime-testo ring-1 ring-lime/40"
          >
            @{o.nome}
            <button
              type="button"
              onClick={() => onChange(selezionati.filter((id) => id !== o.id))}
              className="cursor-pointer rounded-full text-lime-testo/70 hover:text-lime-testo"
              aria-label={`Rimuovi menzione ${o.nome}`}
            >
              <XIcon className="h-3 w-3" />
            </button>
          </span>
        ))}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          disabled={disabled || operatori.length === 0}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-crema-contorno bg-white px-2.5 py-1 text-[11px] font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-50"
          aria-expanded={open}
        >
          <BellIcon className="h-3 w-3" />
          Menziona
          <ChevronDownIcon className="h-3 w-3" />
        </button>
      </div>

      {open && (
        <div className="absolute bottom-full left-0 z-50 mb-1 w-64 overflow-hidden rounded-control border border-crema-contorno bg-white shadow-lg">
          <div className="relative border-b border-crema-bordo p-2">
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-caldo-testo" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cerca operatore…"
              className="w-full rounded-full border border-crema-contorno bg-white py-1 pl-8 pr-2 text-xs text-inchiostro placeholder-caldo-testo focus:border-inchiostro focus:outline-none"
            />
          </div>
          <ul className="max-h-44 overflow-y-auto py-1">
            {disponibili.length === 0 ? (
              <li className="px-3 py-2 text-xs text-caldo-testo">
                Nessun operatore disponibile.
              </li>
            ) : (
              disponibili.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange([...selezionati, o.id]);
                      onInserisci(o.nome);
                      setQ("");
                      setOpen(false);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-inchiostro transition hover:bg-crema-scuro"
                  >
                    {o.nome}
                    <span className="text-[10px] text-caldo-testo">Menziona</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
