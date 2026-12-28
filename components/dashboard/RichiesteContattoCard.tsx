"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import SectionBar from "@/components/SectionBar";
import Pannello from "./Pannello";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  HeadsetIcon,
  LoaderIcon,
} from "@/components/icons";
import { telefonoHref } from "@/lib/richieste-contatto-core";
import type {
  ConteggiRichiesteContatto,
  RichiestaContatto,
} from "@/lib/types";

interface RichiesteContattoCardProps {
  refreshKey?: number;
  className?: string;
}

function quando(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Avvisi delle chiamate generiche: non entrano nei ticket, restano qui finche'
// un operatore non le segna come gestite.
export default function RichiesteContattoCard({
  refreshKey = 0,
  className = "",
}: RichiesteContattoCardProps) {
  const [righe, setRighe] = useState<RichiestaContatto[]>([]);
  const [daGestire, setDaGestire] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const carica = useCallback(async () => {
    setErrore("");
    try {
      const res = await fetch(
        "/api/richieste-contatto?stato=da_gestire&limit=3",
        { cache: "no-store" }
      );
      const data = (await res.json()) as {
        richieste?: RichiestaContatto[];
        conteggi?: ConteggiRichiesteContatto;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento.");
      setRighe(data.richieste ?? []);
      setDaGestire(data.conteggi?.da_gestire ?? 0);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carica();
  }, [carica, refreshKey]);

  const segnaGestita = useCallback(
    async (id: string) => {
      setBusyId(id);
      setErrore("");
      try {
        const res = await fetch(`/api/richieste-contatto/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stato: "GESTITA" }),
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

  if (!loading && !errore && daGestire === 0 && righe.length === 0) return null;

  return (
    <section id="richieste-contatto" className="scroll-mt-28">
      <Pannello ariaLabel="Richieste di contatto" className={className}>
        <SectionBar
          titolo="Richieste di contatto"
          icona={HeadsetIcon}
          conteggio={loading ? undefined : daGestire}
        >
          <Link
            href="/richieste-contatto"
            className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/75 px-2.5 py-1 text-[11px] font-semibold text-caldo-testo shadow-sm transition hover:bg-white hover:text-inchiostro"
          >
            Apri elenco
            <ArrowRightIcon className="h-3 w-3" />
          </Link>
        </SectionBar>

        <div className="max-h-[32dvh] overflow-y-auto p-2">
          {errore && (
            <p
              role="alert"
              className="mx-1 mb-2 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
            >
              {errore}
            </p>
          )}
          {loading && righe.length === 0 ? (
            <div className="space-y-1.5 p-1.5">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="animate-pulse rounded-2xl p-2">
                  <div className="h-3 w-1/2 rounded-full bg-crema-scuro" />
                  <div className="mt-1.5 h-2.5 w-3/4 rounded-full bg-crema-scuro" />
                </div>
              ))}
            </div>
          ) : righe.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-6 text-center">
              <CheckCircleIcon className="h-6 w-6 text-stato-ok-testo" />
              <p className="text-sm font-medium text-inchiostro">Nessuna richiesta da gestire</p>
              <p className="text-xs text-caldo-testo">Le chiamate generiche compariranno qui.</p>
            </div>
          ) : (
            <ul className="space-y-1">
              {righe.map((r) => {
                const tel = telefonoHref(r.telefono);
                return (
                  <li
                    key={r.id}
                    className="flex items-center gap-3 rounded-2xl border border-transparent px-2.5 py-2.5 transition hover:border-white/70 hover:bg-white/75"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stato-attesa-bg text-stato-attesa-testo ring-1 ring-stato-attesa-bordo">
                      <HeadsetIcon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      {tel ? (
                        <a
                          href={tel}
                          className="block truncate text-xs font-semibold text-inchiostro underline-offset-2 hover:underline"
                        >
                          {r.telefono}
                        </a>
                      ) : (
                        <span className="block truncate text-xs font-semibold text-inchiostro">
                          Numero non disponibile
                        </span>
                      )}
                      <span className="mt-0.5 block truncate text-[11px] text-caldo-testo">
                        {quando(r.creato_il)} · {r.messaggio || "Nessuna richiesta specifica."}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void segnaGestita(r.id)}
                      title="Segna gestita"
                      aria-label={`Segna gestita la richiesta ${r.telefono ?? ""}`}
                      className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full border border-crema-contorno text-caldo-testo transition hover:border-stato-ok-bordo hover:bg-stato-ok-bg hover:text-stato-ok-testo disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {busyId === r.id ? (
                        <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircleIcon className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {loading && righe.length > 0 && (
            <span className="flex items-center justify-center gap-1.5 py-1 text-[10px] text-caldo-testo">
              <LoaderIcon className="h-3 w-3 animate-spin" />
              Aggiornamento…
            </span>
          )}
        </div>
      </Pannello>
    </section>
  );
}
