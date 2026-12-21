"use client";

import type { DashboardSintesi } from "@/lib/types";

interface DashboardKpiStripProps {
  sintesi: DashboardSintesi | null;
  ticketUrgenti: number;
  ticketCritici: number;
  taskInLavorazione: number;
  taskInScadenza: number;
  progettiAttivi: number;
  progettiMedia: number | null;
  inboxDaVerificare: number;
  generatoIl: string | null;
  embedded?: boolean;
}

interface KpiProps {
  href: string;
  label: string;
  value: number;
  nota: string;
  tinta: "lime" | "urgenza" | "info" | "attesa" | "neutro";
  loading?: boolean;
}

const TINTE: Record<KpiProps["tinta"], string> = {
  lime: "border-lime-scuro/50 bg-lime/20 text-inchiostro",
  urgenza: "border-stato-urgenza-bordo bg-stato-urgenza-bg/80 text-stato-urgenza-testo",
  info: "border-stato-info-bordo bg-stato-info-bg/80 text-stato-info-testo",
  attesa: "border-stato-attesa-bordo bg-stato-attesa-bg/80 text-stato-attesa-testo",
  neutro: "border-crema-contorno bg-white text-inchiostro",
};

function Kpi({ href, label, value, nota, tinta, loading = false }: KpiProps) {
  return (
    <a
      href={href}
      className={`group flex items-center gap-2 rounded-2xl border px-3.5 py-2 transition hover:shadow-soft ${TINTE[tinta]}`}
    >
      <span className="text-[10px] font-bold uppercase leading-tight tracking-[0.08em] opacity-70">
        {label}
      </span>
      <span className="tabular font-display text-2xl font-semibold leading-none">
        {loading ? "—" : value}
      </span>
      <span className="hidden max-w-[11rem] truncate rounded-full bg-white/60 px-2 py-0.5 text-[10px] font-semibold opacity-80 sm:inline">
        {nota}
      </span>
    </a>
  );
}

// Strip KPI della nuova dashboard: una riga di numeri azionabili.
export default function DashboardKpiStrip({
  sintesi,
  ticketUrgenti,
  ticketCritici,
  taskInLavorazione,
  taskInScadenza,
  progettiAttivi,
  progettiMedia,
  inboxDaVerificare,
  generatoIl,
  embedded = false,
}: DashboardKpiStripProps) {
  const loading = !sintesi;
  const daPrendere = sintesi?.ticket.tutti.da_prendere ?? 0;
  const aggiornato = generatoIl
    ? new Date(generatoIl).toLocaleTimeString("it-IT", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Rome",
      })
    : null;

  return (
    <section
      aria-label="Panoramica di oggi"
      className={
        embedded
          ? "flex flex-wrap items-center gap-2"
          : "mt-3 flex flex-wrap items-center gap-2 rounded-card border border-white/70 bg-white/75 p-2.5 shadow-glass ring-1 ring-white/60 backdrop-blur-xl"
      }
    >
      <Kpi
        href="#ticket-in-arrivo"
        label="Ticket in arrivo"
        value={daPrendere}
        nota={ticketUrgenti > 0 ? `+${ticketUrgenti} urgenti` : "non assegnati"}
        tinta="lime"
        loading={loading}
      />
      <Kpi
        href="#ticket-in-arrivo"
        label="In scadenza"
        value={ticketCritici}
        nota="SLA"
        tinta={ticketCritici > 0 ? "urgenza" : "neutro"}
        loading={loading}
      />
      <Kpi
        href="#progetti-lavorazione"
        label="Progetti attivi"
        value={progettiAttivi}
        nota={progettiMedia !== null ? `${progettiMedia}% media` : "in corso"}
        tinta="info"
        loading={loading}
      />
      <Kpi
        href="#task-da-lavorare"
        label="Task da lavorare"
        value={taskInLavorazione}
        nota={`${taskInScadenza} in scadenza`}
        tinta={taskInScadenza > 0 ? "attesa" : "neutro"}
        loading={loading}
      />
      <Kpi
        href="#email-da-verificare"
        label="Email da verificare"
        value={inboxDaVerificare}
        nota="da triage"
        tinta={inboxDaVerificare > 0 ? "attesa" : "neutro"}
        loading={loading}
      />

      <span className="ml-auto inline-flex items-center gap-1.5 text-[10px] font-medium text-caldo-testo/80">
        <span className="h-1.5 w-1.5 rounded-full bg-lime-testo" aria-hidden="true" />
        {aggiornato ? `Aggiornato alle ${aggiornato}` : "Aggiornamento…"}
      </span>
    </section>
  );
}
