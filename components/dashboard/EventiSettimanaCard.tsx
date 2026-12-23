"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { EventoCalendario } from "@/lib/types";
import {
  chiaveGiorno,
  daChiaveGiorno,
  etichettaOrigine,
  formatOra,
  giorniOrdinati,
  raggruppaPerGiorno,
  rangeVista,
} from "@/lib/calendario";
import SectionBar from "@/components/SectionBar";
import Pannello from "./Pannello";
import { ArrowRightIcon, CalendarIcon, LoaderIcon } from "@/components/icons";

interface EventiSettimanaCardProps {
  refreshKey?: number;
  className?: string;
}

function etichettaGiornoBreve(k: string, oggi: string): { top: string; bottom: string } {
  if (k === oggi) return { top: "Oggi", bottom: "" };
  const d = daChiaveGiorno(k);
  return {
    top: d.toLocaleDateString("it-IT", { weekday: "short" }).replace(".", "").toUpperCase(),
    bottom: String(d.getDate()),
  };
}

export default function EventiSettimanaCard({
  refreshKey = 0,
  className = "",
}: EventiSettimanaCardProps) {
  const [riferimento, setRiferimento] = useState<Date | null>(null);
  const [eventi, setEventi] = useState<EventoCalendario[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");

  useEffect(() => {
    setRiferimento(new Date());
  }, []);

  const carica = useCallback(async () => {
    if (!riferimento) return;
    setLoading(true);
    setErrore("");
    try {
      const { dal, al } = rangeVista("settimana", riferimento);
      const res = await fetch(
        `/api/calendario?dal=${encodeURIComponent(dal)}&al=${encodeURIComponent(al)}&light=1`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { eventi?: EventoCalendario[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento degli eventi.");
      setEventi(data.eventi ?? []);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento degli eventi.");
    } finally {
      setLoading(false);
    }
  }, [riferimento]);

  useEffect(() => {
    void carica();
  }, [carica, refreshKey]);

  const oggi = riferimento ? chiaveGiorno(riferimento) : "";

  const giorni = useMemo(() => {
    const perGiorno = raggruppaPerGiorno(eventi);
    return giorniOrdinati(perGiorno)
      .filter((k) => !oggi || k >= oggi)
      .slice(0, 4)
      .map((k) => ({ giorno: k, eventi: perGiorno.get(k) ?? [] }));
  }, [eventi, oggi]);

  const totale = giorni.reduce((acc, g) => acc + g.eventi.length, 0);

  return (
    <section id="eventi-settimana" className="scroll-mt-28">
      <Pannello ariaLabel="Eventi della settimana" className={className}>
        <SectionBar
          titolo="Eventi della settimana"
          icona={CalendarIcon}
          conteggio={loading && totale === 0 ? undefined : totale}
        >
          <Link
            href="/calendario"
            className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/75 px-2.5 py-1 text-[11px] font-semibold text-caldo-testo shadow-sm transition hover:bg-white hover:text-inchiostro"
          >
            Apri
            <ArrowRightIcon className="h-3 w-3" />
          </Link>
        </SectionBar>

        <div className="max-h-[36dvh] overflow-y-auto p-2.5">
          {errore ? (
            <p
              role="alert"
              className="rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
            >
              {errore}
            </p>
          ) : !riferimento || (loading && totale === 0) ? (
            <div className="space-y-1.5">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="animate-pulse rounded-2xl bg-crema-scuro/60 p-3">
                  <div className="h-3 w-1/2 rounded-full bg-crema-contorno" />
                  <div className="mt-1.5 h-2.5 w-3/4 rounded-full bg-crema-contorno" />
                </div>
              ))}
            </div>
          ) : giorni.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-caldo-testo">
              Nessun evento in programma questa settimana.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {giorni.map(({ giorno, eventi: lista }) =>
                lista.slice(0, 2).map((e, idx) => {
                  const badge = etichettaGiornoBreve(giorno, oggi);
                  return (
                    <li
                      key={`${giorno}-${e.id}`}
                      className="flex items-start gap-3 rounded-2xl border border-transparent px-2 py-2 transition hover:border-white/70 hover:bg-white/75"
                    >
                      <span className="flex w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-crema-scuro px-1 py-1.5 text-center">
                        <span className="text-[9px] font-bold uppercase tracking-wide text-caldo-testo">
                          {badge.top}
                        </span>
                        {badge.bottom && (
                          <span className="tabular text-sm font-semibold leading-tight text-inchiostro">
                            {badge.bottom}
                          </span>
                        )}
                        {idx === 0 && (
                          <span className="tabular text-[9px] font-semibold text-caldo-testo">
                            {formatOra(e.data_scadenza)}
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-inchiostro">
                          {e.titolo}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-caldo-testo">
                          {etichettaOrigine(e)}
                          {idx > 0 ? ` · ${formatOra(e.data_scadenza)}` : ""}
                        </span>
                      </span>
                    </li>
                  );
                })
              )}
            </ul>
          )}
          {loading && totale > 0 && (
            <span className="mt-1 flex items-center justify-center gap-1.5 text-[10px] text-caldo-testo">
              <LoaderIcon className="h-3 w-3 animate-spin" />
              Aggiornamento…
            </span>
          )}
        </div>
      </Pannello>
    </section>
  );
}
