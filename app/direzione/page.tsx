"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useOperatore } from "@/lib/operatore-client";
import { usePolling } from "@/lib/usePolling";
import Modal from "@/components/ui/Modal";
import Contatore from "@/components/dashboard/Contatore";
import { PriorityBadge, ProgettoStatusBadge, StatusBadge } from "@/components/badges";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BarChartIcon,
  CalendarIcon,
  ChevronRightIcon,
  ClockIcon,
  EyeIcon,
  FolderIcon,
  ListChecksIcon,
  LoaderIcon,
  MailIcon,
  PlusIcon,
  RefreshIcon,
  TicketIcon,
  UserIcon,
} from "@/components/icons";
import type {
  DirezioneData,
  PresenzaOperatore,
  SquadraOperatore,
  TaskScadenzaDashboard,
} from "@/lib/types";

const PRESENZA_LABEL: Record<PresenzaOperatore, string> = {
  al_lavoro: "Al lavoro",
  attivo: "Attivo",
  non_attivo: "Non attivo",
};

const PRESENZA_CLASSE: Record<PresenzaOperatore, string> = {
  al_lavoro: "border-lime-scuro bg-lime text-lime-testo",
  attivo: "border-stato-info-bordo bg-stato-info-bg text-stato-info-testo",
  non_attivo: "border-stato-neutro-bordo bg-stato-neutro-bg text-stato-neutro-testo",
};

function minutiLabel(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function etaLabel(ore: number): string {
  if (ore < 24) return `${ore}h`;
  const g = Math.floor(ore / 24);
  const h = ore % 24;
  return h === 0 ? `${g}g` : `${g}g ${h}h`;
}

function quando(iso: string | null): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "—";
  const min = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (min < 1) return "ora";
  if (min < 60) return `${min} min fa`;
  const ore = Math.floor(min / 60);
  if (ore < 24) return `${ore}h fa`;
  return new Date(iso).toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
  });
}

function oraLabel(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

function hrefCosaFa(o: SquadraOperatore): string | null {
  const a = o.attivita_aperta;
  if (!a) return null;
  if (a.tipo === "ticket" && a.id) return `/tickets/${a.id}`;
  if (a.tipo === "attivita") {
    return a.progetto_id ? `/progetti/${a.progetto_id}` : "/calendario";
  }
  return null;
}

function hrefTask(task: TaskScadenzaDashboard): string {
  return task.progetto_id ? `/progetti/${task.progetto_id}` : "/progetti";
}

function percorsoTrend(valori: number[], max: number): string {
  if (valori.length === 0) return "";
  const larghezza = 600;
  const altezza = 120;
  const passo = valori.length > 1 ? larghezza / (valori.length - 1) : 0;
  return valori
    .map((n, i) => {
      const y = altezza - (max > 0 ? (n / max) * altezza : 0);
      return `${(i * passo).toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export default function DirezionePage() {
  const { operatore, caricamento: caricamentoSessione } = useOperatore();
  const isAdmin = operatore?.ruolo === "admin";

  const [dati, setDati] = useState<DirezioneData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");
  const [operatoreDettaglio, setOperatoreDettaglio] =
    useState<SquadraOperatore | null>(null);

  const carica = useCallback(async () => {
    setLoading(true);
    setErrore("");
    try {
      const res = await fetch("/api/direzione", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          (data as { error?: string }).error ?? "Errore nel caricamento."
        );
      }
      setDati(data as DirezioneData);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void carica();
  }, [isAdmin, carica]);

  usePolling(() => void carica(), 30000, isAdmin);

  const maxTrend = useMemo(
    () =>
      Math.max(
        1,
        ...(dati?.trend ?? []).map((t) => Math.max(t.creati, t.chiusi))
      ),
    [dati]
  );

  if (caricamentoSessione) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <LoaderIcon className="h-8 w-8 animate-spin text-inchiostro" />
      </div>
    );
  }

  if (!operatore || !isAdmin) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-card border border-crema-contorno bg-white p-8 text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-crema-scuro text-caldo-testo">
            <EyeIcon className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold text-inchiostro">Area riservata</h2>
          <p className="mt-2 text-sm text-caldo-testo">
            La Direzione è accessibile solo con un account amministratore.
          </p>
          <Link
            href="/login?redirect=/direzione"
            className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-control bg-inchiostro px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo"
          >
            Vai al login
          </Link>
        </div>
      </div>
    );
  }

  const k = dati?.kpi;
  const miei = dati?.miei;

  return (
    <main className="flex-1 overflow-y-auto px-4 pb-6 pt-4 sm:px-6">
      <div className="w-full">
        <section
          aria-label="Azioni direzione"
          className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-white/70 bg-white/85 p-2.5 shadow-glass ring-1 ring-white/60 backdrop-blur-xl"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
              <EyeIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-base font-semibold leading-tight tracking-tight text-inchiostro">
                Direzione
              </h1>
              <p className="truncate text-[10px] text-caldo-testo">
                Situazione di oggi · clicca un operatore per ticket e progetti
              </p>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <AzioneRapida href="/?nuovo=1" icona={<PlusIcon className="h-4 w-4" />} titolo="Nuovo ticket" nota="" primaria />
            <AzioneRapida href="/inbox" icona={<MailIcon className="h-4 w-4" />} titolo="Inbox" nota="" />
            <AzioneRapida href="/admin/dashboard" icona={<BarChartIcon className="h-4 w-4" />} titolo="Andamento" nota="" />
            <AzioneRapida href="/report" icona={<FolderIcon className="h-4 w-4" />} titolo="Report ore" nota="" />
            {dati && (
              <span className="tabular hidden text-[10px] text-caldo-testo lg:inline">
                {oraLabel(dati.generato_il)}
              </span>
            )}
            <button
              type="button"
              onClick={() => void carica()}
              disabled={loading}
              aria-label="Aggiorna direzione"
              title="Aggiorna"
              className="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-crema-contorno bg-white text-caldo-testo shadow-sm transition hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshIcon className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </section>

        {errore && (
          <p
            role="alert"
            className="mb-4 flex items-center gap-2 rounded-2xl border border-stato-urgenza-bordo bg-stato-urgenza-bg p-3 text-sm font-medium text-stato-urgenza-testo"
          >
            <AlertTriangleIcon className="h-4 w-4 shrink-0" />
            {errore}
          </p>
        )}

        {loading && !dati ? (
          <ScheletroDirezione />
        ) : dati && k && miei ? (
          <div className="space-y-5">
            {/* KPI */}
            <section aria-label="Indicatori di oggi" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <Tessera
                etichetta="Ticket aperti"
                valore={String(k.ticket.aperti)}
                numerico={k.ticket.aperti}
                nota={`${k.ticket.nuovi} nuovi · ${k.ticket.in_corso} in corso`}
                icona={<TicketIcon className="h-4 w-4" />}
              />
              <Tessera
                etichetta="Da prendere"
                valore={String(k.ticket.da_prendere)}
                numerico={k.ticket.da_prendere}
                nota="NUOVO senza operatore"
                tono={k.ticket.da_prendere > 0 ? "lime" : "white"}
              />
              <Tessera
                etichetta="SLA a rischio"
                valore={String(k.sla.scaduti + k.sla.in_scadenza)}
                numerico={k.sla.scaduti + k.sla.in_scadenza}
                nota={`${k.sla.scaduti} scaduti · ${k.sla.in_scadenza} in scadenza`}
                tono={k.sla.scaduti > 0 ? "urgenza" : k.sla.in_scadenza > 0 ? "attesa" : "white"}
              />
              <Tessera
                etichetta="Ore oggi (team)"
                valore={minutiLabel(k.tempo.oggi_minuti)}
                nota={`Settimana ${minutiLabel(k.tempo.settimana_minuti)}`}
                icona={<ClockIcon className="h-4 w-4" />}
                tono="ink"
              />
              <Tessera
                etichetta="Squadra"
                valore={`${k.squadra.al_lavoro}/${k.squadra.totale}`}
                nota={`${k.squadra.attivi} attivi · ${k.squadra.al_lavoro} al lavoro`}
                icona={<EyeIcon className="h-4 w-4" />}
              />
              <Tessera
                etichetta="Email da verificare"
                valore={String(k.inbox_da_verificare)}
                numerico={k.inbox_da_verificare}
                nota={`${k.progetti_attivi} progetti attivi`}
                icona={<MailIcon className="h-4 w-4" />}
              />
            </section>

            {/* Squadra ora */}
            <section className="rounded-card border border-white/70 bg-white/80 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-crema-bordo/70 px-5 py-3.5">
                <h2 className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-inchiostro">
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
                    <EyeIcon className="h-4 w-4" />
                  </span>
                  Squadra ora
                </h2>
                <span className="text-[11px] text-caldo-testo">
                  Presenza dedotta da timer e ultima azione (30 min) · clicca un
                  operatore per vedere ticket e progetti
                </span>
              </div>

              {dati.squadra.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-lime/25 text-lime-testo">
                    <EyeIcon className="h-6 w-6" />
                  </span>
                  <p className="text-sm text-caldo-testo">Nessun operatore attivo.</p>
                </div>
              ) : (
                <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {dati.squadra.map((o) => (
                    <CardSquadra
                      key={o.id}
                      operatore={o}
                      onApri={setOperatoreDettaglio}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Ticket aperti + impegni */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
              <section className="rounded-card border border-white/70 bg-white/80 shadow-glass ring-1 ring-white/50 backdrop-blur-xl xl:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-crema-bordo/70 px-5 py-3.5">
                  <h2 className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-inchiostro">
                    <span className="grid h-8 w-8 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
                      <TicketIcon className="h-4 w-4" />
                    </span>
                    Ticket aperti in evidenza
                  </h2>
                  <span className="text-[11px] text-caldo-testo">SLA, priorità, età</span>
                </div>
                {dati.ticket_aperti.length === 0 ? (
                  <p className="px-4 py-10 text-center text-sm text-caldo-testo">
                    Nessun ticket aperto.
                  </p>
                ) : (
                  <div className="p-2">
                    {dati.ticket_aperti.map((t) => (
                      <RigaTicketEvidenza key={t.id} t={t} />
                    ))}
                  </div>
                )}
              </section>

              {/* I miei impegni */}
              <section className="rounded-card border border-white/70 bg-white/80 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
                <div className="flex items-center justify-between border-b border-crema-bordo/70 px-5 py-3.5">
                  <h2 className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-inchiostro">
                    <span className="grid h-8 w-8 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
                      <ListChecksIcon className="h-4 w-4" />
                    </span>
                    I miei impegni
                  </h2>
                </div>
                <div className="space-y-3 p-4">
                  <div className="grid grid-cols-2 gap-2">
                    <MiniStat etichetta="Ticket aperti" valore={miei.ticket.aperti} />
                    <MiniStat etichetta="In corso" valore={miei.ticket.in_corso} />
                    <MiniStat etichetta="Task in scadenza" valore={miei.task.in_scadenza} />
                    <MiniStat
                      etichetta="Task in ritardo"
                      valore={miei.task.in_ritardo}
                      allarme={miei.task.in_ritardo > 0}
                    />
                  </div>

                  <div
                    className={`rounded-2xl border p-3 ${
                      miei.attivita_aperta
                        ? "border-white/10 bg-inchiostro text-white"
                        : "border-white/70 bg-white/70 text-inchiostro"
                    }`}
                  >
                    <p
                      className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] ${
                        miei.attivita_aperta ? "text-white/60" : "text-caldo-testo"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-lime-scuro" />
                      Il mio tempo
                    </p>
                    {miei.attivita_aperta ? (
                      <div className="mt-1.5">
                        <p className="text-xs font-semibold">
                          {miei.attivita_aperta.bersaglio ?? "Lavoro in corso"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-white/60">
                          Timer aperto da {minutiLabel(miei.attivita_aperta.minuti_finora)} · oggi{" "}
                          {minutiLabel(miei.tempo.minuti_oggi)}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-1.5 text-xs text-caldo-testo">
                        Nessun timer attivo · oggi{" "}
                        <strong className="text-inchiostro">{minutiLabel(miei.tempo.minuti_oggi)}</strong> ·
                        settimana{" "}
                        <strong className="text-inchiostro">{minutiLabel(miei.tempo.minuti_settimana)}</strong>
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-caldo-testo">
                      Le mie task
                    </p>
                    {miei.task_lista.length === 0 ? (
                      <p className="text-xs text-caldo-testo">Nessuna task aperta.</p>
                    ) : (
                      <ul className="space-y-1">
                        {miei.task_lista.slice(0, 5).map((t) => (
                          <li key={t.id}>
                            <Link
                              href={hrefTask(t)}
                              className="flex items-center justify-between gap-2 rounded-xl border border-transparent px-2.5 py-2 transition-colors duration-200 hover:border-white/70 hover:bg-white/70"
                            >
                              <span className="min-w-0 truncate text-xs text-inchiostro">
                                {t.titolo}
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5">
                                {t.in_ritardo && (
                                  <span className="text-[10px] font-semibold text-stato-urgenza-testo">
                                    in ritardo
                                  </span>
                                )}
                                <PriorityBadge priorita={t.priorita} />
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </section>
            </div>

            {/* Trend 7 giorni */}
            <TrendChart trend={dati.trend} max={maxTrend} />
          </div>
        ) : (
          <p className="py-10 text-center text-sm text-caldo-testo">Nessun dato disponibile.</p>
        )}

        <DettaglioOperatoreModal
          operatore={operatoreDettaglio}
          onChiudi={() => setOperatoreDettaglio(null)}
        />
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ KPI */

type TonoKpi = "lime" | "urgenza" | "attesa" | "ink" | "white";

const KPI_SKIN: Record<TonoKpi, string> = {
  lime: "border-lime-scuro/50 bg-lime text-lime-testo",
  urgenza: "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo",
  attesa: "border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo",
  ink: "border-white/10 bg-inchiostro text-white",
  white: "border-white/70 bg-white/80 text-inchiostro ring-1 ring-white/50 backdrop-blur-xl",
};

const KPI_ICON: Record<TonoKpi, string> = {
  lime: "bg-lime-testo/10 text-lime-testo",
  urgenza: "bg-white/50 text-stato-urgenza-testo",
  attesa: "bg-white/50 text-stato-attesa-testo",
  ink: "bg-white/10 text-lime",
  white: "bg-inchiostro/[0.05] text-caldo-testo",
};

function Tessera({
  etichetta,
  valore,
  numerico,
  nota,
  icona,
  tono = "white",
}: {
  etichetta: string;
  valore: string;
  numerico?: number;
  nota?: string;
  icona?: React.ReactNode;
  tono?: TonoKpi;
}) {
  return (
    <div className={`relative overflow-hidden rounded-panel border p-4 shadow-soft ${KPI_SKIN[tono]}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] opacity-70">
          {etichetta}
        </p>
        {icona && (
          <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${KPI_ICON[tono]}`}>
            {icona}
          </span>
        )}
      </div>
      <p className="mt-2 font-display text-3xl font-semibold leading-none tracking-tight tabular">
        {numerico !== undefined ? <Contatore valore={numerico} /> : valore}
      </p>
      {nota && <p className="mt-2 text-[11px] leading-tight opacity-70">{nota}</p>}
    </div>
  );
}

function iniziali(nome: string): string {
  const parti = nome.trim().split(/\s+/).slice(0, 2);
  return parti.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

function MiniStat({
  etichetta,
  valore,
  allarme,
}: {
  etichetta: string;
  valore: number;
  allarme?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/70 bg-white/70 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wide text-caldo-testo">{etichetta}</p>
      <p
        className={`tabular font-display text-xl font-semibold ${
          allarme && valore > 0 ? "text-stato-urgenza-testo" : "text-inchiostro"
        }`}
      >
        {valore}
      </p>
    </div>
  );
}

function BadgePresenza({ presenza }: { presenza: PresenzaOperatore }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${PRESENZA_CLASSE[presenza]}`}
    >
      {PRESENZA_LABEL[presenza]}
    </span>
  );
}

function CosaFa({
  operatore,
  className = "",
  conLink = true,
}: {
  operatore: SquadraOperatore;
  className?: string;
  conLink?: boolean;
}) {
  const a = operatore.attivita_aperta;
  if (!a) {
    return <span className={`text-xs text-caldo-testo ${className}`}>—</span>;
  }
  const href = hrefCosaFa(operatore);
  const contenuto = (
    <span className="inline-flex min-w-0 items-center gap-1 text-xs font-semibold text-inchiostro">
      <span className="truncate">{a.etichetta}</span>
      {conLink && href && <ArrowRightIcon className="h-3 w-3 shrink-0 text-caldo-testo" />}
    </span>
  );
  return conLink && href ? (
    <Link href={href} className={`${className} hover:underline`}>
      {contenuto}
    </Link>
  ) : (
    <span className={className}>{contenuto}</span>
  );
}

function MiniValore({
  label,
  valore,
  allarme,
}: {
  label: string;
  valore: string;
  allarme?: boolean;
}) {
  return (
    <div className="rounded-xl bg-white/60 px-1 py-1.5 ring-1 ring-white/60">
      <p className="text-[9px] uppercase tracking-wide text-caldo-testo">{label}</p>
      <p className={`tabular text-xs font-semibold ${allarme ? "text-stato-urgenza-testo" : "text-inchiostro"}`}>
        {valore}
      </p>
    </div>
  );
}

function CardSquadra({
  operatore,
  onApri,
}: {
  operatore: SquadraOperatore;
  onApri: (operatore: SquadraOperatore) => void;
}) {
  const avatar =
    operatore.presenza === "al_lavoro"
      ? "bg-lime text-lime-testo"
      : operatore.presenza === "attivo"
        ? "bg-stato-info-bg text-stato-info-testo"
        : "bg-stato-neutro-bg text-stato-neutro-testo";
  const attivita = operatore.attivita_aperta;

  return (
    <button
      type="button"
      onClick={() => onApri(operatore)}
      aria-label={`Apri ticket e progetti di ${operatore.nome}`}
      className="group w-full rounded-2xl border border-white/70 bg-white/70 p-4 text-left shadow-sm ring-1 ring-white/50 transition-all duration-300 hover:-translate-y-0.5 hover:border-inchiostro/20 hover:bg-white hover:shadow-[0_22px_50px_-30px_rgba(23,32,48,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro"
    >
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl font-display text-sm font-semibold ${avatar}`}>
          {iniziali(operatore.nome)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-semibold text-inchiostro">{operatore.nome}</p>
            <BadgePresenza presenza={operatore.presenza} />
          </div>
          <p className="truncate text-[10px] uppercase tracking-wide text-caldo-testo">
            {operatore.ruolo === "admin" ? "Admin" : "Operatore"}
            {operatore.ultima_attivita
              ? ` · azione ${quando(operatore.ultima_attivita)}`
              : operatore.ultimo_accesso
                ? ` · accesso ${quando(operatore.ultimo_accesso)}`
                : " · nessuna attività"}
          </p>
        </div>
        <ChevronRightIcon className="mt-1 h-4 w-4 shrink-0 text-caldo-testo/50 transition-transform group-hover:translate-x-0.5 group-hover:text-inchiostro" />
      </div>

      <div className="mt-3 rounded-xl border border-white/60 bg-white/60 px-3 py-2">
        <p className="text-[9px] font-semibold uppercase tracking-[0.12em] text-caldo-testo">
          Sta facendo
        </p>
        <CosaFa operatore={operatore} conLink={false} className="mt-0.5" />
        <p className="mt-0.5 text-[10px] text-caldo-testo">
          {attivita ? `da ${minutiLabel(attivita.minuti_finora)}` : "Nessuna attività aperta"}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-5 gap-1.5 text-center">
        <MiniValore label="Oggi" valore={minutiLabel(operatore.minuti_oggi)} />
        <MiniValore label="Sett." valore={minutiLabel(operatore.minuti_settimana)} />
        <MiniValore label="Ticket" valore={String(operatore.ticket_aperti)} />
        <MiniValore
          label="Progetti"
          valore={String(operatore.progetti_assegnati.length)}
        />
        <MiniValore
          label="Ritardi"
          valore={String(operatore.task_in_ritardo)}
          allarme={operatore.task_in_ritardo > 0}
        />
      </div>
    </button>
  );
}

function dataBreve(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "short" });
}

type TicketAssegnato = SquadraOperatore["ticket_assegnati"][number];
type ProgettoAssegnato = SquadraOperatore["progetti_assegnati"][number];

function DettaglioOperatoreModal({
  operatore,
  onChiudi,
}: {
  operatore: SquadraOperatore | null;
  onChiudi: () => void;
}) {
  if (!operatore) return null;
  const attivita = operatore.attivita_aperta;
  const ticket = operatore.ticket_assegnati;
  const progetti = operatore.progetti_assegnati;

  return (
    <Modal
      open={Boolean(operatore)}
      onClose={onChiudi}
      title={operatore.nome}
      eyebrow="Direzione · lavoro assegnato"
      icon={<UserIcon className="h-5 w-5" />}
      size="xl"
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-caldo-testo">
            Ticket e progetti assegnati, indipendentemente dal timer attivo.
          </span>
          <button
            type="button"
            onClick={onChiudi}
            className="cursor-pointer rounded-full bg-inchiostro px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo"
          >
            Chiudi
          </button>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <BadgePresenza presenza={operatore.presenza} />
        <span className="rounded-full border border-crema-contorno bg-white px-2.5 py-1 text-[11px] font-semibold text-caldo-testo">
          {operatore.ruolo === "admin" ? "Admin" : "Operatore"}
        </span>
        <span className="text-[11px] text-caldo-testo">
          Oggi <strong className="text-inchiostro">{minutiLabel(operatore.minuti_oggi)}</strong> ·
          settimana{" "}
          <strong className="text-inchiostro">{minutiLabel(operatore.minuti_settimana)}</strong>
          {operatore.task_in_ritardo > 0 && (
            <>
              {" "}· <strong className="text-stato-urgenza-testo">{operatore.task_in_ritardo} task in ritardo</strong>
            </>
          )}
        </span>
      </div>

      <div className="mt-4 rounded-2xl border border-crema-contorno bg-crema-scuro/50 p-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-caldo-testo">
          Sta facendo adesso
        </p>
        {attivita ? (
          <>
            <CosaFa operatore={operatore} className="mt-1 text-sm" />
            <p className="mt-0.5 text-[11px] text-caldo-testo">
              Timer aperto da {minutiLabel(attivita.minuti_finora)}
            </p>
          </>
        ) : (
          <p className="mt-1 text-xs text-caldo-testo">
            Nessun timer attivo: il lavoro assegnato è comunque elencato qui sotto.
          </p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-crema-contorno bg-white p-3">
          <h3 className="flex items-center justify-between gap-2 border-b border-crema-bordo pb-2 text-sm font-semibold text-inchiostro">
            <span className="flex items-center gap-2">
              <TicketIcon className="h-4 w-4 text-caldo-testo" />
              Ticket assegnati
            </span>
            <span className="tabular rounded-full bg-crema-scuro px-2 py-0.5 text-[11px] font-semibold text-caldo-testo">
              {ticket.length}
            </span>
          </h3>
          {ticket.length === 0 ? (
            <p className="py-5 text-center text-xs text-caldo-testo">Nessun ticket assegnato aperto.</p>
          ) : (
            <ul className="mt-2 max-h-[42dvh] space-y-1.5 overflow-y-auto pr-1">
              {ticket.map((t: TicketAssegnato) => {
                const attivo =
                  attivita?.tipo === "ticket" && attivita.id === t.id;
                const scadenza = dataBreve(t.data_scadenza);
                return (
                  <li key={t.id}>
                    <Link
                      href={`/tickets/${t.id}`}
                      className={`block rounded-xl border px-3 py-2.5 transition ${
                        attivo
                          ? "border-lime-scuro bg-lime/15 shadow-sm"
                          : "border-crema-bordo/70 bg-white hover:bg-crema-scuro/60"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="tabular shrink-0 text-[10px] font-semibold text-caldo-testo">
                          {t.numero}
                        </span>
                        <span className="truncate text-xs font-semibold text-inchiostro">
                          {t.cliente}
                        </span>
                        <span className="ml-auto flex shrink-0 items-center gap-1">
                          <PriorityBadge priorita={t.priorita} />
                          <StatusBadge stato={t.stato} />
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-caldo-testo">{t.sommario}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-caldo-testo">
                        {attivo && (
                          <span className="rounded-full bg-lime px-1.5 py-0.5 font-semibold text-lime-testo">
                            Timer attivo
                          </span>
                        )}
                        {t.sla && (
                          <span
                            className={`rounded-full border px-1.5 py-0.5 font-semibold ${
                              t.sla === "scaduto"
                                ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
                                : "border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo"
                            }`}
                          >
                            {t.sla === "scaduto" ? "SLA scaduto" : "SLA in scadenza"}
                          </span>
                        )}
                        {scadenza && <span>Scadenza {scadenza}</span>}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-crema-contorno bg-white p-3">
          <h3 className="flex items-center justify-between gap-2 border-b border-crema-bordo pb-2 text-sm font-semibold text-inchiostro">
            <span className="flex items-center gap-2">
              <FolderIcon className="h-4 w-4 text-caldo-testo" />
              Progetti assegnati
            </span>
            <span className="tabular rounded-full bg-crema-scuro px-2 py-0.5 text-[11px] font-semibold text-caldo-testo">
              {progetti.length}
            </span>
          </h3>
          {progetti.length === 0 ? (
            <p className="py-5 text-center text-xs text-caldo-testo">Nessun progetto assegnato attivo.</p>
          ) : (
            <ul className="mt-2 max-h-[42dvh] space-y-1.5 overflow-y-auto pr-1">
              {progetti.map((p: ProgettoAssegnato) => {
                const attivo = attivita?.progetto_id === p.id;
                const scadenza = dataBreve(p.data_fine);
                return (
                  <li key={p.id}>
                    <Link
                      href={`/progetti/${p.id}`}
                      className={`block rounded-xl border px-3 py-2.5 transition ${
                        attivo
                          ? "border-lime-scuro bg-lime/15 shadow-sm"
                          : "border-crema-bordo/70 bg-white hover:bg-crema-scuro/60"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="shrink-0 text-[10px] font-bold tracking-wide text-caldo-testo">
                          {p.codice}
                        </span>
                        <span className="truncate text-xs font-semibold text-inchiostro">
                          {p.nome}
                        </span>
                        <span className="ml-auto flex shrink-0 items-center gap-1">
                          <ProgettoStatusBadge stato={p.stato} />
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-caldo-testo">
                        {p.cliente_ragione_sociale && <span className="truncate">{p.cliente_ragione_sociale}</span>}
                        <PriorityBadge priorita={p.priorita} />
                        {attivo && (
                          <span className="rounded-full bg-lime px-1.5 py-0.5 font-semibold text-lime-testo">
                            Lavoro in corso
                          </span>
                        )}
                        {scadenza && <span>Fine {scadenza}</span>}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}

type TicketEvidenza = DirezioneData["ticket_aperti"][number];

function RigaTicketEvidenza({ t }: { t: TicketEvidenza }) {
  const avatar =
    t.priorita === "ALTA"
      ? "bg-stato-urgenza-bg text-stato-urgenza-testo ring-1 ring-stato-urgenza-bordo"
      : t.priorita === "MEDIA"
        ? "bg-stato-attesa-bg text-stato-attesa-testo ring-1 ring-stato-attesa-bordo"
        : "bg-stato-ok-bg text-stato-ok-testo ring-1 ring-stato-ok-bordo";

  return (
    <Link
      href={`/tickets/${t.id}`}
      className="group mx-0 my-1 flex items-center gap-3 rounded-2xl border border-transparent px-3 py-3 transition-colors duration-200 hover:border-white/70 hover:bg-white/70"
    >
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl font-display text-xs font-semibold ${avatar}`}>
        {iniziali(t.cliente)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="tabular shrink-0 text-[10px] font-semibold text-caldo-testo">{t.numero}</span>
          <span className="truncate text-sm font-semibold text-inchiostro">{t.cliente}</span>
        </div>
        <p className="truncate text-xs text-caldo-testo">{t.sommario}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
        <PriorityBadge priorita={t.priorita} />
        <StatusBadge stato={t.stato} />
        {t.sla && (
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
              t.sla === "scaduto"
                ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
                : "border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo"
            }`}
          >
            {t.sla === "scaduto" ? "SLA scaduto" : "SLA in scadenza"}
          </span>
        )}
      </div>
      <div className="hidden w-24 shrink-0 flex-col items-end text-right sm:flex">
        <span className="truncate text-[10px] text-caldo-testo">{t.operatore ?? "Non assegnato"}</span>
        <span className="tabular text-[10px] font-semibold text-inchiostro">{etaLabel(t.eta_ore)}</span>
      </div>
    </Link>
  );
}

function AzioneRapida({
  href,
  icona,
  titolo,
  nota,
  primaria = false,
}: {
  href: string;
  icona: React.ReactNode;
  titolo: string;
  nota: string;
  primaria?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`group inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] shadow-sm transition-colors duration-200 ${
        primaria
          ? "border-inchiostro bg-inchiostro text-white"
          : "border-inchiostro/20 bg-white text-inchiostro hover:border-inchiostro/45 hover:bg-crema-scuro"
      }`}
    >
      <span
        className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
          primaria ? "bg-lime text-lime-testo" : "bg-crema-scuro text-caldo-testo group-hover:text-inchiostro"
        }`}
      >
        {icona}
      </span>
      <span className="text-[11px] font-semibold">{titolo}</span>
      {nota && (
        <span className={`hidden text-[10px] sm:inline ${primaria ? "text-white/60" : "text-caldo-testo"}`}>
          {nota}
        </span>
      )}
    </Link>
  );
}

function ScheletroDirezione() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton h-24 rounded-panel border border-white/70" />
        ))}
      </div>
      <div className="skeleton h-48 rounded-card border border-white/70" />
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="skeleton h-64 rounded-card border border-white/70 xl:col-span-2" />
        <div className="skeleton h-64 rounded-card border border-white/70" />
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- Trend */

function areaPath(valori: number[], max: number): string {
  if (valori.length === 0) return "";
  const punti = percorsoTrend(valori, max)
    .split(" ")
    .map((p) => {
      const [x, y] = p.split(",").map(Number);
      return [x, y + 10] as const;
    });
  const first = punti[0];
  const last = punti[punti.length - 1];
  return `M${first[0]},130 ` + punti.map(([x, y]) => `L${x},${y}`).join(" ") + ` L${last[0]},130 Z`;
}

function puntiTrend(valori: number[], max: number): Array<{ x: number; y: number }> {
  return percorsoTrend(valori, max)
    .split(" ")
    .filter(Boolean)
    .map((p) => {
      const [x, y] = p.split(",").map(Number);
      return { x, y: y + 10 };
    });
}

function TrendChart({ trend, max }: { trend: DirezioneData["trend"]; max: number }) {
  const creati = trend.map((t) => t.creati);
  const chiusi = trend.map((t) => t.chiusi);
  const totCreati = creati.reduce((a, b) => a + b, 0);
  const totChiusi = chiusi.reduce((a, b) => a + b, 0);
  const pc = puntiTrend(creati, max);
  const pch = puntiTrend(chiusi, max);

  return (
    <section className="rounded-card border border-white/70 bg-white/80 p-5 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 font-display text-lg font-semibold tracking-tight text-inchiostro">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
            <BarChartIcon className="h-4 w-4" />
          </span>
          Trend 7 giorni
        </h2>
        <div className="flex items-center gap-4 text-[11px] text-caldo-testo">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-inchiostro" /> Creati {totCreati}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-stato-ok-testo" /> Chiusi {totChiusi}
          </span>
        </div>
      </div>

      <svg viewBox="0 0 600 150" className="h-40 w-full" role="img" aria-label="Ticket creati e chiusi negli ultimi 7 giorni">
        <defs>
          <linearGradient id="gradCreati" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#151515" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#151515" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="gradChiusi" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1D5C39" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#1D5C39" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((f) => (
          <line
            key={f}
            x1={0}
            x2={600}
            y1={130 - f * 120}
            y2={130 - f * 120}
            className="stroke-crema-contorno"
            strokeWidth={1}
            strokeDasharray={f === 0 ? "0" : "3 4"}
          />
        ))}

        <path d={areaPath(creati, max)} fill="url(#gradCreati)" className="chart-area" />
        <path d={areaPath(chiusi, max)} fill="url(#gradChiusi)" className="chart-area" style={{ animationDelay: "0.15s" }} />

        <polyline
          points={percorsoTrend(creati, max)}
          transform="translate(0,10)"
          fill="none"
          className="stroke-inchiostro chart-line"
          pathLength={1}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <polyline
          points={percorsoTrend(chiusi, max)}
          transform="translate(0,10)"
          fill="none"
          className="stroke-stato-ok-testo chart-line"
          pathLength={1}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          style={{ animationDelay: "0.18s" }}
        />

        {pc.map((p, i) => (
          <circle
            key={`c-${i}`}
            cx={p.x}
            cy={p.y}
            r={3}
            className="fill-inchiostro chart-dot"
            style={{ animationDelay: `${0.35 + i * 0.06}s` }}
          />
        ))}
        {pch.map((p, i) => (
          <circle
            key={`h-${i}`}
            cx={p.x}
            cy={p.y}
            r={3}
            className="fill-stato-ok-testo chart-dot"
            style={{ animationDelay: `${0.45 + i * 0.06}s` }}
          />
        ))}
      </svg>

      <div className="mt-1 grid grid-cols-7 text-center text-[10px] text-caldo-testo">
        {trend.map((t) => (
          <span key={t.giorno}>{t.giorno}</span>
        ))}
      </div>
    </section>
  );
}
