"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Modal from "@/components/ui/Modal";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  FolderIcon,
  HeadsetIcon,
  LoaderIcon,
  RotateCcwIcon,
  SearchIcon,
} from "@/components/icons";
import { telefonoHref } from "@/lib/richieste-contatto-core";
import type { Cliente, RichiestaContatto } from "@/lib/types";

interface Props {
  open: boolean;
  richiesta: RichiestaContatto | null;
  onClose: () => void;
  onAggiornata: (richiesta: RichiestaContatto) => void;
}

function quando(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function RichiestaContattoModal({
  open,
  richiesta,
  onClose,
  onAggiornata,
}: Props) {
  const [corrente, setCorrente] = useState<RichiestaContatto | null>(richiesta);
  const [busyStato, setBusyStato] = useState(false);
  const [errore, setErrore] = useState("");
  const [avviso, setAvviso] = useState("");

  const [mostraCollega, setMostraCollega] = useState(false);
  const [q, setQ] = useState("");
  const [risultati, setRisultati] = useState<Cliente[]>([]);
  const [cercando, setCercando] = useState(false);
  const [selezionato, setSelezionato] = useState<Cliente | null>(null);
  const [ricorda, setRicorda] = useState(Boolean(richiesta?.telefono));
  const [salvando, setSalvando] = useState(false);
  const [conflitto, setConflitto] = useState<{
    cliente_id: string;
    ragione_sociale: string;
  } | null>(null);

  useEffect(() => {
    if (richiesta) setCorrente(richiesta);
  }, [richiesta]);

  useEffect(() => {
    if (!open || !richiesta) return;
    setCorrente(richiesta);
    setErrore("");
    setAvviso("");
    setMostraCollega(false);
    setQ("");
    setSelezionato(null);
    setConflitto(null);
    setRicorda(Boolean(richiesta.telefono));
    // Solo all'apertura o al cambio di richiesta: gli aggiornamenti della
    // stessa richiesta non devono azzerare messaggi e ricerca in corso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, richiesta?.id]);

  useEffect(() => {
    if (!open || !mostraCollega) return;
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
  }, [open, mostraCollega, q]);

  async function cambiaStato() {
    if (!corrente) return;
    const nuovoStato = corrente.stato === "GESTITA" ? "DA_GESTIRE" : "GESTITA";
    setBusyStato(true);
    setErrore("");
    try {
      const res = await fetch(`/api/richieste-contatto/${encodeURIComponent(corrente.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stato: nuovoStato }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        richiesta?: RichiestaContatto;
        error?: string;
      };
      if (!res.ok || !data.richiesta) {
        throw new Error(data.error ?? "Operazione non riuscita.");
      }
      setCorrente(data.richiesta);
      onAggiornata(data.richiesta);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Operazione non riuscita.");
    } finally {
      setBusyStato(false);
    }
  }

  async function collega(sovrascrivi = false) {
    if (!corrente || !selezionato) return;
    setSalvando(true);
    setErrore("");
    setAvviso("");
    setConflitto(null);
    try {
      const res = await fetch(
        `/api/richieste-contatto/${encodeURIComponent(corrente.id)}/collega-anagrafica`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clienteId: selezionato.id,
            ricordaTelefono: Boolean(corrente.telefono) && ricorda,
            sovrascrivi,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        richiesta?: RichiestaContatto;
        avviso?: string | null;
        error?: string;
        conflitto?: { cliente_id: string; ragione_sociale: string } | null;
      };
      if (res.status === 409 && data.conflitto) {
        setConflitto(data.conflitto);
        setErrore(data.error ?? "Numero già collegato a un'altra anagrafica.");
        return;
      }
      if (!res.ok || !data.richiesta) {
        throw new Error(data.error ?? "Collegamento non riuscito.");
      }
      setCorrente(data.richiesta);
      onAggiornata(data.richiesta);
      setMostraCollega(false);
      setSelezionato(null);
      setAvviso(
        data.avviso ??
          `Anagrafica collegata a ${data.richiesta.cliente_nome ?? selezionato.ragione_sociale}.`
      );
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Collegamento non riuscito.");
    } finally {
      setSalvando(false);
    }
  }

  if (!corrente) return null;

  const tel = telefonoHref(corrente.telefono);
  const gestita = corrente.stato === "GESTITA";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Richiesta di contatto"
      eyebrow={quando(corrente.creato_il)}
      icon={<HeadsetIcon className="h-5 w-5" />}
      size="md"
      footer={
        mostraCollega ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => {
                if (salvando) return;
                setMostraCollega(false);
                setSelezionato(null);
                setConflitto(null);
                setErrore("");
              }}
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
        ) : (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-full border border-crema-contorno px-4 py-2 text-sm font-medium text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro"
            >
              Chiudi
            </button>
            <button
              type="button"
              onClick={() => void cambiaStato()}
              disabled={busyStato}
              className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-60 ${
                gestita
                  ? "border border-crema-contorno bg-white text-inchiostro hover:bg-crema-scuro"
                  : "bg-inchiostro text-white hover:bg-inchiostro-profondo"
              }`}
            >
              {busyStato ? (
                <LoaderIcon className="h-4 w-4 animate-spin" />
              ) : gestita ? (
                <RotateCcwIcon className="h-4 w-4" />
              ) : (
                <CheckCircleIcon className="h-4 w-4" />
              )}
              {gestita ? "Riapri richiesta" : "Segna gestita"}
            </button>
          </div>
        )
      }
    >
      <div className="space-y-4 text-sm">
        <div className="flex items-start gap-3 rounded-card border border-crema-contorno bg-crema-scuro/40 p-3.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stato-attesa-bg text-stato-attesa-testo ring-1 ring-stato-attesa-bordo">
            <HeadsetIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {tel ? (
                <a
                  href={tel}
                  className="text-base font-semibold text-inchiostro underline-offset-2 hover:underline"
                >
                  {corrente.telefono}
                </a>
              ) : (
                <span className="text-base font-semibold text-inchiostro">
                  Numero non disponibile
                </span>
              )}
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${
                  gestita
                    ? "bg-stato-ok-bg text-stato-ok-testo ring-stato-ok-bordo"
                    : "bg-stato-urgenza-bg text-stato-urgenza-testo ring-stato-urgenza-bordo"
                }`}
              >
                {gestita ? "Gestita" : "Da gestire"}
              </span>
            </div>
            {corrente.nome && (
              <p className="mt-0.5 text-xs font-medium text-caldo-testo">{corrente.nome}</p>
            )}
            <p className="mt-2 text-xs text-caldo-testo">
              {corrente.messaggio || "Nessuna richiesta specifica."}
            </p>
            <p className="tabular mt-1 text-[11px] text-caldo-testo/80">
              Ricevuta il {quando(corrente.creato_il)}
              {gestita && corrente.gestito_il
                ? ` · Gestita il ${quando(corrente.gestito_il)}${
                    corrente.gestito_da_nome ? ` da ${corrente.gestito_da_nome}` : ""
                  }`
                : ""}
            </p>
          </div>
        </div>

        <div className="rounded-card border border-crema-contorno bg-white p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-crema-scuro text-caldo-testo">
                <FolderIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-caldo-testo">
                  Anagrafica collegata
                </p>
                {corrente.cliente_id && corrente.cliente_nome ? (
                  <p className="mt-0.5 text-sm font-semibold text-inchiostro">
                    {corrente.cliente_nome}
                    {corrente.cliente_arca_cd_cf && (
                      <span className="tabular ml-1.5 text-[10px] font-medium text-caldo-testo">
                        {corrente.cliente_arca_cd_cf}
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-caldo-testo">
                    Nessuna anagrafica collegata a questa richiesta.
                  </p>
                )}
              </div>
            </div>
            {!mostraCollega && (
              <button
                type="button"
                onClick={() => {
                  setMostraCollega(true);
                  setQ("");
                  setSelezionato(null);
                  setErrore("");
                  setAvviso("");
                }}
                className="shrink-0 cursor-pointer rounded-full border border-crema-contorno px-3 py-1.5 text-[11px] font-semibold text-inchiostro transition hover:bg-crema-scuro"
              >
                {corrente.cliente_id ? "Cambia" : "Collega"}
              </button>
            )}
          </div>
          {corrente.cliente_id && !mostraCollega && (
            <Link
              href={`/clienti/${corrente.cliente_id}`}
              onClick={onClose}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-inchiostro underline-offset-2 hover:underline"
            >
              Apri scheda cliente
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {mostraCollega && (
          <div className="space-y-3 rounded-card border border-stato-info-bordo/70 bg-stato-info-bg/30 p-3.5">
            <p className="text-xs leading-relaxed text-caldo-testo">
              Scegli l&apos;anagrafica Arca da collegare a questo numero. L&apos;operazione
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
                  setErrore("");
                }}
                placeholder="Cerca per ragione sociale, P.IVA, email o codice Arca..."
                className="w-full rounded-control border border-crema-contorno bg-white py-2 pl-9 pr-3 text-sm text-inchiostro placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                autoFocus
              />
            </div>

            {cercando ? (
              <div className="flex items-center gap-2 py-2 text-xs text-caldo-testo">
                <LoaderIcon className="h-4 w-4 animate-spin" />
                Ricerca anagrafiche...
              </div>
            ) : risultati.length === 0 ? (
              <p className="rounded-control border border-dashed border-crema-contorno bg-white/60 p-3 text-center text-xs text-caldo-testo">
                Nessuna anagrafica Arca trovata.
              </p>
            ) : (
              <ul className="max-h-48 space-y-1 overflow-y-auto rounded-control border border-crema-contorno bg-white p-1">
                {risultati.map((c) => {
                  const attivo = selezionato?.id === c.id;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelezionato(c);
                          setConflitto(null);
                          setErrore("");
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

            {corrente.telefono && (
              <label className="flex items-start gap-2 text-xs text-inchiostro">
                <input
                  type="checkbox"
                  checked={ricorda}
                  onChange={(e) => setRicorda(e.target.checked)}
                  disabled={salvando}
                  className="mt-0.5 h-4 w-4 cursor-pointer accent-inchiostro"
                />
                <span>
                  Ricorda <strong>{corrente.telefono}</strong> per le prossime chiamate:
                  verrà riconosciuto come questa anagrafica.
                </span>
              </label>
            )}

            {conflitto && selezionato && (
              <button
                type="button"
                onClick={() => void collega(true)}
                disabled={salvando}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-stato-attesa-bordo bg-stato-attesa-bg px-3 py-2 text-xs font-semibold text-stato-attesa-testo transition hover:bg-stato-attesa-bg/70 disabled:opacity-50"
              >
                Sposta {corrente.telefono} da {conflitto.ragione_sociale} a{" "}
                {selezionato.ragione_sociale}
              </button>
            )}
          </div>
        )}

        {avviso && (
          <div className="rounded-control border border-stato-ok-bordo bg-stato-ok-bg px-3 py-2 text-xs font-medium text-stato-ok-testo">
            {avviso}
          </div>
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
      </div>
    </Modal>
  );
}
