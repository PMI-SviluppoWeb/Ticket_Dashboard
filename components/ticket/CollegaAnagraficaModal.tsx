"use client";

import { useEffect, useState } from "react";
import type { Cliente, CollegamentoClienteArca, Ticket } from "@/lib/types";
import Modal from "@/components/ui/Modal";
import {
  AlertCircleIcon,
  FolderIcon,
  LoaderIcon,
  SearchIcon,
} from "@/components/icons";

interface Props {
  open: boolean;
  onClose: () => void;
  ticketId: string;
  email: string | null;
  onCollegato: (
    ticket: Ticket,
    collegamento: CollegamentoClienteArca | null,
    avviso: string | null
  ) => void;
}

// Ricerca tra le anagrafiche attive collegate ad Arca e collegamento del
// ticket. Se richiesto salva anche la corrispondenza mittente -> anagrafica
// per i prossimi ticket (solo DB locale, nessuna scrittura su Arca).
export default function CollegaAnagraficaModal({
  open,
  onClose,
  ticketId,
  email,
  onCollegato,
}: Props) {
  const [q, setQ] = useState("");
  const [risultati, setRisultati] = useState<Cliente[]>([]);
  const [cercando, setCercando] = useState(false);
  const [selezionato, setSelezionato] = useState<Cliente | null>(null);
  const [ricorda, setRicorda] = useState(Boolean(email));
  const [salvando, setSalvando] = useState(false);
  const [errore, setErrore] = useState("");
  const [conflitto, setConflitto] = useState<{
    cliente_id: string;
    ragione_sociale: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setSelezionato(null);
    setErrore("");
    setConflitto(null);
    setRicorda(Boolean(email));
  }, [open, email]);

  useEffect(() => {
    if (!open) return;
    let annullato = false;
    const timer = window.setTimeout(async () => {
      setCercando(true);
      try {
        const res = await fetch(
          `/api/clienti?q=${encodeURIComponent(q.trim())}&limit=20&solo_arca=1`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as {
          clienti?: Cliente[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Errore nella ricerca.");
        if (!annullato) setRisultati(data.clienti ?? []);
      } catch (err) {
        if (!annullato) {
          setErrore(err instanceof Error ? err.message : "Errore nella ricerca.");
        }
      } finally {
        if (!annullato) setCercando(false);
      }
    }, 250);
    return () => {
      annullato = true;
      window.clearTimeout(timer);
    };
  }, [open, q]);

  async function collega(sovrascrivi = false) {
    if (!selezionato) return;
    setSalvando(true);
    setErrore("");
    setConflitto(null);
    try {
      const res = await fetch(`/api/tickets/${ticketId}/collega-anagrafica`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clienteId: selezionato.id,
          ricordaMittente: Boolean(email) && ricorda,
          sovrascrivi,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        ticket?: Ticket;
        collegamento?: CollegamentoClienteArca | null;
        avviso?: string | null;
        conflitto?: { cliente_id: string; ragione_sociale: string } | null;
      };
      if (res.status === 409 && data.conflitto) {
        setConflitto(data.conflitto);
        setErrore(data.error ?? "Email già collegata a un'altra anagrafica.");
        return;
      }
      if (!res.ok || !data.ticket) {
        throw new Error(data.error ?? "Collegamento non riuscito.");
      }
      onCollegato(data.ticket, data.collegamento ?? null, data.avviso ?? null);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Collegamento non riuscito.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Collega ad anagrafica Arca"
      eyebrow="Cliente del ticket"
      icon={<FolderIcon className="h-5 w-5" />}
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full border border-crema-contorno px-4 py-2 text-sm font-medium text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={() => void collega(false)}
            disabled={!selezionato || salvando}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-inchiostro px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-60"
          >
            {salvando && <LoaderIcon className="h-4 w-4 animate-spin" />}
            Collega cliente
          </button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <p className="text-xs leading-relaxed text-caldo-testo">
          Scegli l&apos;anagrafica Arca da collegare a questo ticket. L&apos;operazione
          modifica solo il database locale: Arca non viene toccato.
        </p>

        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-caldo-testo" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSelezionato(null);
              setConflitto(null);
            }}
            placeholder="Cerca per ragione sociale, P.IVA, email o codice Arca..."
            className="w-full rounded-control border border-crema-contorno bg-white py-2 pl-9 pr-3 text-sm text-inchiostro placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
            autoFocus
          />
        </div>

        {cercando ? (
          <div className="flex items-center gap-2 py-3 text-xs text-caldo-testo">
            <LoaderIcon className="h-4 w-4 animate-spin" />
            Ricerca anagrafiche...
          </div>
        ) : risultati.length === 0 ? (
          <p className="rounded-control border border-dashed border-crema-contorno p-4 text-center text-xs text-caldo-testo">
            Nessuna anagrafica Arca trovata.
          </p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-y-auto rounded-control border border-crema-contorno p-1">
            {risultati.map((c) => {
              const attivo = selezionato?.id === c.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelezionato(c);
                      setConflitto(null);
                    }}
                    className={`w-full cursor-pointer rounded-xl px-3 py-2 text-left transition-colors duration-200 ${
                      attivo
                        ? "bg-inchiostro text-white"
                        : "text-inchiostro hover:bg-crema-scuro"
                    }`}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{c.ragione_sociale}</span>
                      <span
                        className={`tabular rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          attivo ? "bg-white/15 text-white" : "bg-crema-scuro text-caldo-testo"
                        }`}
                      >
                        {c.arca_cd_cf}
                      </span>
                    </span>
                    <span
                      className={`mt-0.5 block truncate text-[11px] ${
                        attivo ? "text-white/75" : "text-caldo-testo"
                      }`}
                    >
                      {[c.partita_iva ? `P.IVA ${c.partita_iva}` : null, c.email, c.citta]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {selezionato && (
          <div className="rounded-control border border-stato-ok-bordo bg-stato-ok-bg px-3 py-2 text-xs text-stato-ok-testo">
            Selezionato: <strong>{selezionato.ragione_sociale}</strong>{" "}
            <span className="tabular">({selezionato.arca_cd_cf})</span>
          </div>
        )}

        {email && (
          <label className="flex items-start gap-2 text-xs text-inchiostro">
            <input
              type="checkbox"
              checked={ricorda}
              onChange={(e) => setRicorda(e.target.checked)}
              disabled={salvando}
              className="mt-0.5 h-4 w-4 cursor-pointer accent-inchiostro"
            />
            <span>
              Ricorda <strong className="break-all">{email}</strong> per i prossimi ticket:
              verrà riconosciuto come questa anagrafica.
            </span>
          </label>
        )}

        {errore && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg p-3 text-xs font-medium text-stato-urgenza-testo"
          >
            <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errore}</span>
          </div>
        )}

        {conflitto && selezionato && (
          <button
            type="button"
            onClick={() => void collega(true)}
            disabled={salvando}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-stato-attesa-bordo bg-stato-attesa-bg px-3 py-2 text-xs font-semibold text-stato-attesa-testo transition hover:bg-stato-attesa-bg/70 disabled:opacity-50"
          >
            Sposta {email} da {conflitto.ragione_sociale} a {selezionato.ragione_sociale}
          </button>
        )}
      </div>
    </Modal>
  );
}
