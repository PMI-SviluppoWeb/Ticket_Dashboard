"use client";

import Link from "next/link";
import type { ProgettoListRow } from "@/lib/types";
import SectionBar from "@/components/SectionBar";
import { PRIORITY_SURFACE_STYLES } from "@/components/badges";
import Pannello from "./Pannello";
import { ArrowRightIcon, FolderIcon, LoaderIcon } from "@/components/icons";

interface ProgettiLavorazioneCardProps {
  progetti: ProgettoListRow[];
  loading: boolean;
  errore?: string;
  className?: string;
}

function percentuale(p: ProgettoListRow): number | null {
  const totale = Number(p.num_attivita ?? 0);
  if (totale <= 0) return null;
  const completate = Number(p.num_attivita_completate ?? 0);
  return Math.max(0, Math.min(100, Math.round((completate / totale) * 100)));
}

function dataBreve(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "short" });
}

export default function ProgettiLavorazioneCard({
  progetti,
  loading,
  errore = "",
  className = "",
}: ProgettiLavorazioneCardProps) {
  const visibili = progetti.slice(0, 3);
  return (
    <section id="progetti-lavorazione" className="scroll-mt-28">
      <Pannello ariaLabel="Progetti in lavorazione" className={className}>
        <SectionBar
          titolo="Progetti in lavorazione"
          icona={FolderIcon}
          conteggio={loading ? undefined : progetti.length}
        >
          <Link
            href="/progetti"
            className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/75 px-2.5 py-1 text-[11px] font-semibold text-caldo-testo shadow-sm transition hover:bg-white hover:text-inchiostro"
          >
            Vedi tutti
            <ArrowRightIcon className="h-3 w-3" />
          </Link>
        </SectionBar>

        <div className="p-3">
          {loading && visibili.length === 0 ? (
            <div className="space-y-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="animate-pulse rounded-2xl bg-crema-scuro/70 p-3">
                  <div className="h-3 w-2/3 rounded-full bg-crema-contorno" />
                  <div className="mt-2 h-2 w-1/2 rounded-full bg-crema-contorno" />
                  <div className="mt-3 h-1.5 w-full rounded-full bg-crema-contorno" />
                </div>
              ))}
            </div>
          ) : errore ? (
            <p
              role="alert"
              className="rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
            >
              {errore}
            </p>
          ) : visibili.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-caldo-testo">
              Nessun progetto in lavorazione.
            </p>
          ) : (
            <ul className="space-y-2">
              {visibili.map((p) => {
                const perc = percentuale(p);
                const scadenza = dataBreve(p.data_fine);
                return (
                  <li key={p.id}>
                    <Link
                      href={`/progetti/${p.id}`}
                      className={`block rounded-2xl border p-2.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro/40 hover:shadow-soft ${
                        PRIORITY_SURFACE_STYLES[p.priorita]
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-inchiostro">{p.nome}</p>
                          <p className="mt-0.5 truncate text-[11px] text-caldo-testo">
                            {p.cliente_ragione_sociale || "Cliente non indicato"}
                            {scadenza ? ` · Scadenza ${scadenza}` : ""}
                          </p>
                        </div>
                        <span className="tabular shrink-0 rounded-full bg-crema-scuro px-2 py-0.5 text-[10px] font-bold text-inchiostro">
                          {perc !== null ? `${perc}%` : "—"}
                        </span>
                      </div>
                      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-crema-scuro">
                        <div
                          className="h-full rounded-full bg-lime transition-[width] duration-300"
                          style={{ width: `${perc ?? 0}%` }}
                        />
                      </div>
                      {loading && (
                        <span className="mt-1.5 flex items-center gap-1 text-[10px] text-caldo-testo">
                          <LoaderIcon className="h-3 w-3 animate-spin" />
                          Aggiornamento…
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Pannello>
    </section>
  );
}
