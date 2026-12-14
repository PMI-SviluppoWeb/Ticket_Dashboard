"use client";

import Link from "next/link";
import type { DashboardSintesi, TicketCriticoDashboard } from "@/lib/types";
import Contatore from "./Contatore";
import EmailAzioni from "./EmailAzioni";
import { AlertTriangleIcon, ChevronDownIcon } from "@/components/icons";

interface HeroSintesiProps {
  sintesi: DashboardSintesi | null;
  generatoIl: string | null;
  caricamento: boolean;
  inboxDaVerificare: number;
  ticketCritici: TicketCriticoDashboard[];
}

// Strip compatta della dashboard. Prima era un hero con saluto e quattro card
// grandi: qui resta UNA riga di numeri utili. Saluto e data vivono già
// nell'AppHeader, quindi non si duplicano.
export default function HeroSintesi({
  sintesi,
  generatoIl,
  caricamento,
  inboxDaVerificare,
  ticketCritici,
}: HeroSintesiProps) {
  const s = sintesi;

  const mieiAperti = s?.ticket.miei.aperti ?? 0;
  const mieiNuovi = s?.ticket.miei.nuovi ?? 0;
  const mieiInCorso = s?.ticket.miei.in_corso ?? 0;
  const daPrendere = s?.ticket.tutti.da_prendere ?? 0;
  const inRitardo = s?.task_miei.in_ritardo ?? 0;
  const inScadenza = s?.task_miei.in_scadenza ?? 0;

  const aggiornato = generatoIl
    ? new Date(generatoIl).toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <section
      className="relative z-40 flex flex-wrap items-center gap-2 rounded-card border border-white/70 bg-white/80 px-4 py-2.5 shadow-glass ring-1 ring-white/60 backdrop-blur-xl"
      aria-label="Panoramica di oggi"
    >
      <Kpi
        label="I miei ticket"
        value={mieiAperti}
        nota={`${mieiNuovi} nuovi · ${mieiInCorso} in corso`}
        tinta="lime"
        loading={!s}
      />
      <Kpi
        label="Da prendere"
        value={daPrendere}
        nota="non assegnati"
        loading={!s}
      />
      <Kpi
        label="Task in ritardo"
        value={inRitardo}
        nota={`${inScadenza} in scadenza`}
        tinta={inRitardo > 0 ? "urgenza" : "white"}
        loading={!s}
      />

      {ticketCritici.length > 0 && <CriticiChip critici={ticketCritici} />}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {aggiornato && (
          <span className="tabular hidden text-[10px] text-caldo-testo/80 lg:inline">
            aggiornato alle {aggiornato}
          </span>
        )}
        <EmailAzioni count={inboxDaVerificare} />
      </div>

      {caricamento && !s && (
        <span className="sr-only" role="status">
          Caricamento della panoramica.
        </span>
      )}
    </section>
  );
}

type TintaKpi = "lime" | "urgenza" | "white";

function Kpi({
  label,
  value,
  nota,
  tinta = "white",
  loading,
}: {
  label: string;
  value: number;
  nota: string;
  tinta?: TintaKpi;
  loading?: boolean;
}) {
  const skin =
    tinta === "lime"
      ? "border-lime-scuro/50 bg-lime/20 text-inchiostro"
      : tinta === "urgenza"
        ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
        : "border-crema-contorno bg-white text-inchiostro";

  return (
    <div className={`flex items-center gap-2 rounded-control border px-3 py-1.5 ${skin}`}>
      <span className="text-[10px] font-semibold uppercase leading-tight tracking-[0.08em] opacity-70">
        {label}
      </span>
      <span className="font-display text-xl font-semibold leading-none tabular">
        {loading ? "—" : <Contatore valore={value} />}
      </span>
      <span className="hidden max-w-[10rem] truncate text-[10px] font-medium opacity-60 sm:inline">
        {nota}
      </span>
    </div>
  );
}

function CriticiChip({ critici }: { critici: TicketCriticoDashboard[] }) {
  return (
    <details className="group relative">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-1.5 text-[11px] font-semibold text-stato-urgenza-testo transition hover:bg-stato-urgenza-bordo/40 [&::-webkit-details-marker]:hidden">
        <AlertTriangleIcon className="h-3.5 w-3.5" />
        {critici.length} {critici.length === 1 ? "critico" : "critici"}
        <ChevronDownIcon className="h-3 w-3 opacity-60" />
      </summary>
      <div className="absolute left-0 top-full z-50 mt-1 w-80 overflow-hidden rounded-control border border-crema-contorno bg-white shadow-lg">
        <ul className="max-h-64 divide-y divide-crema-bordo overflow-y-auto">
          {critici.slice(0, 5).map((t) => (
            <li key={t.id}>
              <Link
                href={`/tickets/${t.id}`}
                className="flex items-start gap-2 px-3 py-2 transition hover:bg-crema-scuro"
              >
                <span className="tabular shrink-0 text-[10px] font-bold text-caldo-testo">
                  {t.numero}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs text-inchiostro">
                  <strong className="font-semibold">{t.cliente}</strong>
                  <span className="text-caldo-testo"> · {t.sommario}</span>
                </span>
                <span className="shrink-0 rounded-full border border-stato-urgenza-bordo bg-stato-urgenza-bg px-1.5 py-0.5 text-[9px] font-semibold uppercase text-stato-urgenza-testo">
                  {t.sla === "scaduto" ? "SLA" : "Scadenza"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <a
          href="#miei-ticket"
          className="block border-t border-crema-bordo bg-crema-scuro/60 px-3 py-2 text-center text-[11px] font-semibold text-inchiostro hover:bg-crema-scuro"
        >
          Vai ai miei ticket
        </a>
      </div>
    </details>
  );
}
