"use client";

import { useEffect, useState } from "react";
import type { DashboardSintesi } from "@/lib/types";
import { formatDurataZero } from "@/lib/durata";
import Contatore from "./Contatore";

interface HeroSintesiProps {
  sintesi: DashboardSintesi | null;
  generatoIl: string | null;
  caricamento: boolean;
  nome: string;
}

// Hero della dashboard in stile reference: saluto + KPI con numeri animati +
// tre card "feature" (avanzamento a puntini, tempo con anello, settimana a
// barre). Sostituisce la vecchia fascia a sei celle: stessi dati, molta più
// gerarchia visiva.
export default function HeroSintesi({ sintesi, generatoIl, caricamento, nome }: HeroSintesiProps) {
  const s = sintesi;

  const aperti = s?.ticket.tutti.aperti ?? 0;
  const inCorso = s?.ticket.tutti.in_corso ?? 0;
  const daPrendere = s?.ticket.tutti.da_prendere ?? 0;
  const inRitardo = s?.task_miei.in_ritardo ?? 0;
  const inScadenza = s?.task_miei.in_scadenza ?? 0;
  const progetti = s?.progetti_attivi ?? 0;

  const mieiAperti = s?.ticket.miei.aperti ?? 0;
  const mieiNuovi = s?.ticket.miei.nuovi ?? 0;
  const mieiInCorso = s?.ticket.miei.in_corso ?? 0;

  const minutiOggi = s?.tempo.mio.minuti_oggi ?? 0;
  const minutiOggiTeam = s?.tempo.tutti.minuti_oggi ?? 0;
  const minutiSettimana = s?.tempo.mio.minuti_settimana ?? 0;
  const minutiSettimanaTeam = s?.tempo.tutti.minuti_settimana ?? 0;

  const pctAvanzamento = aperti > 0 ? Math.round((inCorso / aperti) * 100) : 0;
  const pctTempo = Math.min(1, minutiOggi / 480);

  const oggi = new Date().toLocaleDateString("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const aggiornato = generatoIl
    ? new Date(generatoIl).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })
    : null;

  const saluto = nome ? `Ciao, ${nome.split(" ")[0]}.` : "Ciao.";

  let messaggio: string;
  if (!s) {
    messaggio = caricamento
      ? "Sto preparando la panoramica di oggi…"
      : "La sintesi non è disponibile in questo momento.";
  } else if (inRitardo > 0) {
    messaggio = `${inRitardo} ${inRitardo === 1 ? "task ha" : "task hanno"} bisogno di te.`;
  } else if (daPrendere > 0) {
    messaggio = `${daPrendere} ${daPrendere === 1 ? "ticket aspetta" : "ticket aspettano"} un operatore.`;
  } else if (aperti > 0) {
    messaggio = "La giornata è in movimento.";
  } else {
    messaggio = "Tutto sotto controllo.";
  }

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12" aria-label="Panoramica di oggi">
        {/* Saluto + contesto */}
        <div className="group relative overflow-hidden rounded-card border border-white/70 bg-white/80 p-6 shadow-glass ring-1 ring-white/60 backdrop-blur-xl transition-shadow duration-300 hover:shadow-[0_28px_70px_-30px_rgba(23,32,48,0.34)] lg:col-span-5">
          <div
            className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(200,242,90,0.55),transparent_66%)] blur-2xl"
            aria-hidden="true"
          />
          <div className="pointer-events-none absolute -bottom-24 -left-16 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(150,190,240,0.4),transparent_68%)] blur-2xl" aria-hidden="true" />
          <p className="relative text-[11px] font-semibold uppercase tracking-[0.16em] text-caldo-testo">
            {oggi} · Panoramica
          </p>
          <h1 className="relative mt-3 font-display text-3xl font-semibold tracking-tight text-inchiostro sm:text-4xl">
            {saluto}
          </h1>
          <p className="relative mt-2 max-w-sm text-sm text-caldo-testo">{messaggio}</p>
          <div className="relative mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-caldo-testo">
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-inchiostro/40" aria-hidden="true" />
              {aperti} ticket aperti
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-lime-scuro" aria-hidden="true" />
              {progetti} progetti attivi
            </span>
            {aggiornato && <span className="ml-auto tabular">aggiornato alle {aggiornato}</span>}
          </div>
        </div>

        {/* KPI */}
        <div className="grid grid-cols-2 gap-3 lg:col-span-7">
          <Stat
            label="I miei ticket"
            value={mieiAperti}
            nota={`${mieiNuovi} nuovi · ${mieiInCorso} in corso`}
            tinta="lime"
            loading={!s}
          />
          <Stat
            label="Da prendere"
            value={daPrendere}
            nota="non ancora assegnati"
            loading={!s}
          />
          <Stat
            label="Task in scadenza"
            value={inScadenza}
            nota={inRitardo > 0 ? `${inRitardo} in ritardo` : "prossimi 7 giorni"}
            tinta={inRitardo > 0 ? "attesa" : "white"}
            loading={!s}
          />
          <Stat
            label="Progetti attivi"
            value={progetti}
            nota="in corso o in pausa"
            loading={!s}
          />
        </div>
      </section>

      {/* Feature */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-12" aria-label="Approfondimenti">
        <ProgressCard pct={pctAvanzamento} inCorso={inCorso} aperti={aperti} loading={!s} />
        <TempoCard pct={pctTempo} minuti={minutiOggi} team={minutiOggiTeam} loading={!s} />
        <SettimanaCard
          mio={minutiSettimana}
          team={minutiSettimanaTeam}
          loading={!s}
        />
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ KPI */

type Tinta = "lime" | "attesa" | "white";

function Stat({
  label,
  value,
  nota,
  tinta = "white",
  loading,
}: {
  label: string;
  value: number;
  nota: string;
  tinta?: Tinta;
  loading?: boolean;
}) {
  const base =
    "group relative flex flex-col justify-between overflow-hidden rounded-panel border p-4 transition-shadow duration-300 hover:shadow-[0_24px_60px_-30px_rgba(23,32,48,0.32)]";
  const skin =
    tinta === "lime"
      ? "border-lime-scuro/50 bg-lime text-lime-testo"
      : tinta === "attesa"
        ? "border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo"
        : "border-white/70 bg-white/80 text-inchiostro ring-1 ring-white/50 backdrop-blur-xl";

  return (
    <div className={`${base} ${skin}`}>
      <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] opacity-70">
        {label}
      </p>
      <div className="mt-2 font-display text-4xl font-semibold leading-none tracking-tight tabular">
        {loading ? "—" : <Contatore valore={value} />}
      </div>
      <p className="mt-2 truncate text-[11px] font-medium opacity-70">{nota}</p>
    </div>
  );
}

/* ------------------------------------------------- Avanzamento a puntini */

function ProgressCard({
  pct,
  inCorso,
  aperti,
  loading,
}: {
  pct: number;
  inCorso: number;
  aperti: number;
  loading?: boolean;
}) {
  const DOTS = 84;
  const pieni = Math.round((pct / 100) * DOTS);

  return (
    <div className="group rounded-card border border-white/70 bg-white/80 p-5 shadow-glass ring-1 ring-white/60 backdrop-blur-xl transition-shadow duration-300 hover:shadow-[0_24px_60px_-30px_rgba(23,32,48,0.32)] md:col-span-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-caldo-testo">
            Avanzamento ticket
          </p>
          <p className="mt-1.5 font-display text-4xl font-semibold leading-none tracking-tight text-inchiostro tabular">
            {loading ? "—" : `${pct}%`}
          </p>
          <p className="mt-1 text-[11px] text-caldo-testo">in corso sul totale aperto</p>
        </div>
        <span className="shrink-0 rounded-full bg-lime px-2.5 py-1 text-[10px] font-semibold text-lime-testo">
          {loading ? "—" : `${inCorso}/${aperti}`}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-12 gap-1" aria-hidden="true">
        {Array.from({ length: DOTS }).map((_, i) => (
          <span
            key={i}
            className={`aspect-square rounded-[2px] transition-colors duration-500 ${
              i < pieni ? "bg-lime-scuro" : "bg-inchiostro/[0.09]"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------- Tempo (anello) */

function TempoCard({
  pct,
  minuti,
  team,
  loading,
}: {
  pct: number;
  minuti: number;
  team: number;
  loading?: boolean;
}) {
  const [animato, setAnimato] = useState(0);
  useEffect(() => {
    if (loading) return;
    let id = 0;
    id = requestAnimationFrame(() => setAnimato(pct));
    return () => cancelAnimationFrame(id);
  }, [pct, loading]);

  const R = 52;
  const C = 2 * Math.PI * R;

  return (
    <div className="group flex flex-col rounded-card border border-white/10 bg-inchiostro p-5 text-white shadow-glass transition-shadow duration-300 hover:shadow-[0_28px_70px_-26px_rgba(23,32,48,0.55)] md:col-span-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/50">
        Tempo oggi
      </p>
      <div className="mt-3 flex items-center gap-5">
        <div className="relative grid h-28 w-28 shrink-0 place-items-center">
          <svg viewBox="0 0 120 120" className="h-28 w-28 -rotate-90">
            <circle cx="60" cy="60" r={R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="8" />
            <circle
              cx="60"
              cy="60"
              r={R}
              fill="none"
              stroke="#c8f25a"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - animato)}
              style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(0.16,1,0.3,1)" }}
            />
          </svg>
          <div className="absolute text-center">
            <p className="font-display text-lg font-semibold leading-none tabular">
              {loading ? "—" : formatDurataZero(minuti)}
            </p>
            <p className="mt-1 text-[9px] uppercase tracking-[0.14em] text-white/45">oggi</p>
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-white/50">Squadra</p>
          <p className="font-display text-xl font-medium tabular">
            {loading ? "—" : formatDurataZero(team)}
          </p>
          <p className="mt-3 text-[11px] text-white/45">obiettivo giornaliero 8h</p>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------- Settimana (barre) */

function SettimanaCard({ mio, team, loading }: { mio: number; team: number; loading?: boolean }) {
  const max = Math.max(mio, team, 1);
  const [animato, setAnimato] = useState(false);
  useEffect(() => {
    if (loading) return;
    let id = 0;
    id = requestAnimationFrame(() => setAnimato(true));
    return () => cancelAnimationFrame(id);
  }, [loading]);

  return (
    <div className="group rounded-card border border-white/70 bg-white/80 p-5 shadow-glass ring-1 ring-white/60 backdrop-blur-xl transition-shadow duration-300 hover:shadow-[0_24px_60px_-30px_rgba(23,32,48,0.32)] md:col-span-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-caldo-testo">
        Questa settimana
      </p>
      <p className="mt-1.5 font-display text-4xl font-semibold leading-none tracking-tight text-inchiostro tabular">
        {loading ? "—" : formatDurataZero(team)}
      </p>
      <p className="mt-1 text-[11px] text-caldo-testo">ore registrate dal team</p>

      <div className="mt-5 space-y-3">
        <Barra label="Io" valore={mio} max={max} animato={animato} tone="ink" />
        <Barra label="Team" valore={team} max={max} animato={animato} tone="lime" />
      </div>
    </div>
  );
}

function Barra({
  label,
  valore,
  max,
  animato,
  tone,
}: {
  label: string;
  valore: number;
  max: number;
  animato: boolean;
  tone: "ink" | "lime";
}) {
  const pct = Math.max(2, Math.round((valore / max) * 100));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-caldo-testo">
        <span>{label}</span>
        <span className="tabular">{formatDurataZero(valore)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-inchiostro/[0.08]">
        <div
          className={`h-full rounded-full ${tone === "lime" ? "bg-lime-scuro" : "bg-inchiostro"}`}
          style={{
            width: animato ? `${pct}%` : "0%",
            transition: "width 1.1s cubic-bezier(0.16,1,0.3,1)",
          }}
        />
      </div>
    </div>
  );
}
