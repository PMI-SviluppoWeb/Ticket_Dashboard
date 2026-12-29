"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import SectionBar from "@/components/SectionBar";
import Pannello from "./Pannello";
import RichiestaContattoModal from "@/components/richieste-contatto/RichiestaContattoModal";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  HeadsetIcon,
  LoaderIcon,
} from "@/components/icons";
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
// un operatore non le segna come gestite. Click sulla riga -> popup di gestione.
export default function RichiesteContattoCard({
  refreshKey = 0,
  className = "",
}: RichiesteContattoCardProps) {
  const [righe, setRighe] = useState<RichiestaContatto[]>([]);
  const [daGestire, setDaGestire] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");
  const [selezionata, setSelezionata] = useState<RichiestaContatto | null>(null);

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

  const mostraCard = loading || Boolean(errore) || daGestire > 0 || righe.length > 0;

  return (
    <>
      {mostraCard && (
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
                  {righe.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => setSelezionata(r)}
                        aria-haspopup="dialog"
                        className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-transparent px-2.5 py-2.5 text-left transition hover:border-white/70 hover:bg-white/75"
                      >
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stato-attesa-bg text-stato-attesa-testo ring-1 ring-stato-attesa-bordo">
                          <HeadsetIcon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-inchiostro">
                            {r.telefono || "Numero non disponibile"}
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-caldo-testo">
                            {r.cliente_nome ? `${r.cliente_nome} · ` : ""}
                            {quando(r.creato_il)} ·{" "}
                            {r.messaggio || "Nessuna richiesta specifica."}
                          </span>
                        </span>
                        <ChevronRightIcon className="h-4 w-4 shrink-0 text-caldo-testo" />
                      </button>
                    </li>
                  ))}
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
      )}

      <RichiestaContattoModal
        open={Boolean(selezionata)}
        richiesta={selezionata}
        onClose={() => setSelezionata(null)}
        onAggiornata={(aggiornata) => {
          setSelezionata(aggiornata);
          void carica();
        }}
      />
    </>
  );
}
