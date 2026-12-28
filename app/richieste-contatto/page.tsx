"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/PageHeader";
import AreaTabs from "@/components/AreaTabs";
import {
  CheckCircleIcon,
  HeadsetIcon,
  LoaderIcon,
  RefreshIcon,
  RotateCcwIcon,
} from "@/components/icons";
import { telefonoHref } from "@/lib/richieste-contatto-core";
import type {
  ConteggiRichiesteContatto,
  RichiestaContatto,
  StatoRichiestaContatto,
} from "@/lib/types";

type Tab = "da_gestire" | "gestite";

const TABS: Array<{ id: Tab; label: string; stato: StatoRichiestaContatto }> = [
  { id: "da_gestire", label: "Da gestire", stato: "DA_GESTIRE" },
  { id: "gestite", label: "Gestite", stato: "GESTITA" },
];

const CONTEGGI_ZERO: ConteggiRichiesteContatto = { da_gestire: 0, gestite: 0 };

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

function etichettaOrigine(origine: string): string {
  if (origine === "retell") return "Centralino";
  if (origine === "migrazione") return "Migrazione";
  return origine.replace(/_/g, " ");
}

function etichettaCanale(canale: string): string {
  if (canale === "telefono") return "Chiamata";
  return canale.replace(/_/g, " ");
}

export default function RichiesteContattoPage() {
  const [tab, setTab] = useState<Tab>("da_gestire");
  const [righe, setRighe] = useState<RichiestaContatto[]>([]);
  const [conteggi, setConteggi] = useState<ConteggiRichiesteContatto>(CONTEGGI_ZERO);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const stato = new URLSearchParams(window.location.search).get("stato");
    if (stato === "gestite") setTab("gestite");
  }, []);

  const carica = useCallback(async () => {
    setLoading(true);
    setErrore("");
    try {
      const res = await fetch(
        `/api/richieste-contatto?stato=${tab}&limit=100`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        richieste?: RichiestaContatto[];
        conteggi?: ConteggiRichiesteContatto;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento.");
      setRighe(data.richieste ?? []);
      setConteggi(data.conteggi ?? CONTEGGI_ZERO);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento.");
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void carica();
  }, [carica]);

  const cambiaStato = useCallback(
    async (id: string, stato: StatoRichiestaContatto) => {
      setBusyId(id);
      setErrore("");
      try {
        const res = await fetch(`/api/richieste-contatto/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stato }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Operazione non riuscita.");
        await carica();
      } catch (err) {
        setErrore(err instanceof Error ? err.message : "Operazione non riuscita.");
      } finally {
        setBusyId(null);
      }
    },
    [carica]
  );

  const tabCorrente = TABS.find((t) => t.id === tab) ?? TABS[0];

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
      <div className="mx-auto max-w-5xl">
        <PageHeader
          titolo="Richieste di contatto"
          sottotitolo="Chiamate e contatti generici che non hanno una richiesta di assistenza specifica. Restano fuori dai ticket: qui gli operatori li vedono e li segnano gestiti."
          azioni={
            <button
              type="button"
              onClick={() => void carica()}
              disabled={loading}
              className="inline-flex cursor-pointer items-center gap-2 rounded-control border border-crema-contorno px-3 py-2 text-sm font-medium text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshIcon className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              {loading ? "Caricamento..." : "Aggiorna"}
            </button>
          }
        />

        <AreaTabs areaId="notifiche" />

        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-crema-contorno bg-white p-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={tab === t.id}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-control px-3 py-1.5 text-sm font-semibold transition-colors duration-200 ${
                tab === t.id
                  ? "bg-inchiostro text-white"
                  : "text-caldo-testo hover:bg-crema-scuro hover:text-inchiostro"
              }`}
            >
              {t.label}
              <span
                className={`tabular rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  tab === t.id ? "bg-white/15 text-white" : "bg-crema-scuro text-caldo-testo"
                }`}
              >
                {conteggi[t.id]}
              </span>
            </button>
          ))}
          <span className="tabular ml-auto pr-2 text-xs text-caldo-testo">
            {loading && righe.length === 0 ? "Caricamento..." : `${righe.length} richieste`}
          </span>
        </div>

        {errore && (
          <p
            role="alert"
            className="mb-4 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
          >
            {errore}
          </p>
        )}

        {loading && righe.length === 0 ? (
          <div className="flex items-center justify-center py-16 text-caldo-testo">
            <LoaderIcon className="h-6 w-6 animate-spin" />
          </div>
        ) : righe.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-card border border-crema-contorno bg-white px-6 py-14 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-lime/20 text-lime-testo">
              <CheckCircleIcon className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-inchiostro">
              {tab === "da_gestire"
                ? "Nessuna richiesta da gestire"
                : "Nessuna richiesta gestita"}
            </p>
            <p className="max-w-sm text-xs text-caldo-testo">
              {tab === "da_gestire"
                ? "Le chiamate generiche senza richiesta specifica compariranno qui."
                : "Le richieste segnate come gestite restano consultabili in questa scheda."}
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {righe.map((r) => {
              const tel = telefonoHref(r.telefono);
              const gestita = r.stato === "GESTITA";
              return (
                <li
                  key={r.id}
                  className="flex flex-col gap-3 rounded-card border border-crema-contorno bg-white p-4 shadow-soft sm:flex-row sm:items-center"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stato-attesa-bg text-stato-attesa-testo ring-1 ring-stato-attesa-bordo">
                    <HeadsetIcon className="h-4 w-4" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {tel ? (
                        <a
                          href={tel}
                          className="text-sm font-semibold text-inchiostro underline-offset-2 hover:underline"
                        >
                          {r.telefono}
                        </a>
                      ) : (
                        <span className="text-sm font-semibold text-inchiostro">
                          {r.telefono || "Numero non disponibile"}
                        </span>
                      )}
                      {r.nome && (
                        <span className="text-xs font-medium text-caldo-testo">{r.nome}</span>
                      )}
                      <span className="rounded-full border border-crema-contorno bg-crema-scuro px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-caldo-testo">
                        {etichettaCanale(r.canale)}
                      </span>
                      <span className="rounded-full border border-white/70 bg-white px-2 py-0.5 text-[10px] font-medium text-caldo-testo ring-1 ring-crema-contorno">
                        {etichettaOrigine(r.origine)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-caldo-testo">
                      {r.messaggio || "Nessuna richiesta specifica."}
                    </p>
                    <p className="tabular mt-1 text-[11px] text-caldo-testo/80">
                      Ricevuta il {quando(r.creato_il)}
                      {gestita && r.gestito_il
                        ? ` · Gestita il ${quando(r.gestito_il)}${
                            r.gestito_da_nome ? ` da ${r.gestito_da_nome}` : ""
                          }`
                        : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {r.ticket_origine_id && (
                      <span className="hidden text-[10px] text-caldo-testo/70 sm:inline">
                        da ticket
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() =>
                        void cambiaStato(r.id, gestita ? "DA_GESTIRE" : "GESTITA")
                      }
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                        gestita
                          ? "border border-crema-contorno text-caldo-testo hover:bg-crema-scuro hover:text-inchiostro"
                          : "bg-inchiostro text-white hover:bg-inchiostro-profondo"
                      }`}
                    >
                      {busyId === r.id ? (
                        <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                      ) : gestita ? (
                        <RotateCcwIcon className="h-3.5 w-3.5" />
                      ) : (
                        <CheckCircleIcon className="h-3.5 w-3.5" />
                      )}
                      {gestita ? "Riapri" : "Segna gestita"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <p className="mt-5 text-center text-[11px] text-caldo-testo">
          {tabCorrente.label} · le richieste non generano ticket nella coda{" "}
          <Link href="/" className="font-medium text-inchiostro underline-offset-2 hover:underline">
            Ticket in arrivo
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
