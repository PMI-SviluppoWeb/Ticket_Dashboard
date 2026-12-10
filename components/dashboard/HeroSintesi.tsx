"use client";

import type { DashboardSintesi } from "@/lib/types";
import Contatore from "./Contatore";

interface HeroSintesiProps {
  sintesi: DashboardSintesi | null;
  generatoIl: string | null;
  caricamento: boolean;
  nome: string;
}

// Hero della dashboard: saluto + contesto a sinistra, quattro KPI animati a
// destra. Volutamente compatto: lascia subito spazio ai pannelli operativi
// (ticket, calendario, posta, task) che sono il cuore della pagina.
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
  const mieiCritici = s?.ticket.miei.critici ?? 0;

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
  } else if (mieiCritici > 0) {
    messaggio = `${mieiCritici} ${mieiCritici === 1 ? "ticket prioritario richiede" : "ticket prioritari richiedono"} la tua attenzione.`;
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
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12" aria-label="Panoramica di oggi">
      {/* Saluto + contesto */}
      <div className="group relative overflow-hidden rounded-card border border-white/70 bg-white/80 p-6 shadow-glass ring-1 ring-white/60 backdrop-blur-xl transition-shadow duration-300 hover:shadow-[0_28px_70px_-30px_rgba(23,32,48,0.34)] lg:col-span-5">
        <div
          className="pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(200,242,90,0.55),transparent_66%)] blur-2xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-16 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(150,190,240,0.4),transparent_68%)] blur-2xl"
          aria-hidden="true"
        />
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
          nota={`${mieiNuovi} nuovi · ${mieiInCorso} in corso${
            mieiCritici > 0 ? ` · ${mieiCritici} da risolvere` : ""
          }`}
          tinta={mieiCritici > 0 ? "attesa" : "lime"}
          loading={!s}
        />
        <Stat label="Da prendere" value={daPrendere} nota="non ancora assegnati" loading={!s} />
        <Stat
          label="Task in scadenza"
          value={inScadenza}
          nota={inRitardo > 0 ? `${inRitardo} in ritardo` : "prossimi 7 giorni"}
          tinta={inRitardo > 0 ? "attesa" : "white"}
          loading={!s}
        />
        <Stat label="Progetti attivi" value={progetti} nota="in corso o in pausa" loading={!s} />
      </div>
    </section>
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
