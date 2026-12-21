"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Modal from "@/components/ui/Modal";
import { LoaderIcon, SearchIcon, UserPlusIcon } from "@/components/icons";
import type { StatoTicket, Ticket } from "@/lib/types";

interface OperatoreAssegnabile {
  id: string;
  nome: string;
  ruolo?: string;
  attivo?: number | boolean;
}

interface AssegnaTicketModalProps {
  aperto: boolean;
  ticketId: string;
  numeroTicket?: string | null;
  assegnatariIniziali: string[];
  statoIniziale: StatoTicket;
  onChiudi: () => void;
  onAssegnato: (ticket: Ticket) => void;
}

// Assegnazione rapida di un ticket a uno o più operatori. Non obbliga a
// prenderlo prima in carico: il PATCH assegna direttamente gli operatori
// scelti e, se il ticket non è già in lavorazione, lo porta in IN_CORSO.
export default function AssegnaTicketModal({
  aperto,
  ticketId,
  numeroTicket,
  assegnatariIniziali,
  statoIniziale,
  onChiudi,
  onAssegnato,
}: AssegnaTicketModalProps) {
  const [operatori, setOperatori] = useState<OperatoreAssegnabile[]>([]);
  const [caricando, setCaricando] = useState(false);
  const [erroreCaricamento, setErroreCaricamento] = useState("");
  const [selezionati, setSelezionati] = useState<string[]>([]);
  const [cerca, setCerca] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [errore, setErrore] = useState("");

  useEffect(() => {
    if (!aperto) return;
    setSelezionati(assegnatariIniziali);
    setCerca("");
    setErrore("");
    setErroreCaricamento("");
    let vivo = true;
    setCaricando(true);
    fetch("/api/operatori", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json()) as {
          operatori?: OperatoreAssegnabile[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento degli operatori.");
        return data.operatori ?? [];
      })
      .then((lista) => {
        if (!vivo) return;
        setOperatori(
          lista.filter((o) => o.attivo !== 0 && o.attivo !== false)
        );
      })
      .catch((err) => {
        if (!vivo) return;
        setErroreCaricamento(
          err instanceof Error ? err.message : "Errore nel caricamento degli operatori."
        );
      })
      .finally(() => {
        if (vivo) setCaricando(false);
      });
    return () => {
      vivo = false;
    };
  }, [aperto, ticketId, assegnatariIniziali]);

  const filtrati = useMemo(() => {
    const q = cerca.trim().toLowerCase();
    if (!q) return operatori;
    return operatori.filter(
      (o) =>
        o.nome.toLowerCase().includes(q) ||
        (o.ruolo ?? "").toLowerCase().includes(q)
    );
  }, [cerca, operatori]);

  const toggle = (id: string) => {
    setSelezionati((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const salva = useCallback(async () => {
    if (salvando || selezionati.length === 0) return;
    setSalvando(true);
    setErrore("");
    try {
      const body: Record<string, unknown> = { assegnatari_ids: selezionati };
      if (statoIniziale !== "IN_CORSO") body.stato = "IN_CORSO";
      const res = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<Ticket> & {
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Assegnazione non riuscita.");
      onAssegnato(data as Ticket);
      onChiudi();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Assegnazione non riuscita.");
    } finally {
      setSalvando(false);
    }
  }, [onAssegnato, onChiudi, salvando, selezionati, statoIniziale, ticketId]);

  return (
    <Modal
      open={aperto}
      onClose={() => {
        if (!salvando) onChiudi();
      }}
      title="Assegna ticket"
      eyebrow={numeroTicket ?? undefined}
      icon={<UserPlusIcon className="h-4 w-4" />}
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onChiudi}
            disabled={salvando}
            className="cursor-pointer rounded-full border border-crema-contorno bg-white px-3.5 py-1.5 text-xs font-medium text-caldo-testo transition hover:bg-crema-scuro disabled:opacity-50"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={() => void salva()}
            disabled={salvando || selezionati.length === 0}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-inchiostro px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
          >
            {salvando && <LoaderIcon className="h-3.5 w-3.5 animate-spin" />}
            {salvando ? "Assegno…" : "Assegna"}
          </button>
        </div>
      }
    >
      <p className="text-xs leading-relaxed text-caldo-testo">
        Scegli uno o più operatori. Il ticket viene assegnato direttamente senza
        doverlo prendere prima in carico tu.
      </p>

      {errore && (
        <p
          role="alert"
          className="mt-3 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
        >
          {errore}
        </p>
      )}

      <div className="relative mt-3">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-caldo-testo" />
        <input
          value={cerca}
          onChange={(e) => setCerca(e.target.value)}
          placeholder="Cerca operatore..."
          aria-label="Cerca operatore"
          className="w-full rounded-full border border-crema-contorno bg-white py-2 pl-9 pr-3 text-xs text-inchiostro placeholder-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
        />
      </div>

      <div className="mt-3 max-h-64 overflow-y-auto rounded-control border border-crema-contorno bg-white">
        {caricando ? (
          <p className="flex items-center justify-center gap-2 px-3 py-6 text-xs text-caldo-testo">
            <LoaderIcon className="h-4 w-4 animate-spin" />
            Caricamento operatori…
          </p>
        ) : erroreCaricamento ? (
          <p className="px-3 py-4 text-xs text-stato-urgenza-testo">{erroreCaricamento}</p>
        ) : filtrati.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-caldo-testo">
            Nessun operatore trovato.
          </p>
        ) : (
          <ul className="divide-y divide-crema-bordo/70">
            {filtrati.map((o) => {
              const attivo = selezionati.includes(o.id);
              return (
                <li key={o.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-xs transition hover:bg-crema-scuro/70">
                    <input
                      type="checkbox"
                      checked={attivo}
                      onChange={() => toggle(o.id)}
                      className="h-4 w-4 shrink-0 cursor-pointer accent-inchiostro"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-inchiostro">
                        {o.nome}
                      </span>
                      {o.ruolo && (
                        <span className="block text-[10px] text-caldo-testo">{o.ruolo}</span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <p className="mt-2 text-[11px] text-caldo-testo">
        {selezionati.length === 0
          ? "Seleziona almeno un operatore."
          : `${selezionati.length} ${selezionati.length === 1 ? "operatore selezionato" : "operatori selezionati"}`}
      </p>
    </Modal>
  );
}
