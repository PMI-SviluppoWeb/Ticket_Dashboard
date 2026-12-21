"use client";

import { useCallback, useState, type DragEvent } from "react";
import Link from "next/link";
import type { TaskScadenzaDashboard } from "@/lib/types";
import { PRIORITY_STYLES } from "@/components/badges";
import SectionBar from "@/components/SectionBar";
import Pannello from "./Pannello";
import {
  CalendarIcon,
  GripVerticalIcon,
  ListChecksIcon,
  LoaderIcon,
} from "@/components/icons";

interface TaskLavorareCardProps {
  task: TaskScadenzaDashboard[];
  caricamento: boolean;
  onModificata: () => void;
  onDragTaskStart: (task: TaskScadenzaDashboard, event: DragEvent<HTMLDivElement>) => void;
  onDragTaskEnd: () => void;
  taskTrascinataId?: string | null;
  className?: string;
}

const PRIORITA_TASK: Record<TaskScadenzaDashboard["priorita"], string> = {
  ALTA: "Urgente",
  MEDIA: "Media",
  BASSA: "Bassa",
};

function contesto(task: TaskScadenzaDashboard): string {
  if (task.progetto_codice && task.progetto_nome) {
    return `${task.progetto_codice} · ${task.progetto_nome}`;
  }
  return task.progetto_nome ?? task.cliente_ragione_sociale ?? "Senza progetto";
}

function scadenzaBreve(task: TaskScadenzaDashboard): string | null {
  if (!task.data_scadenza) return null;
  const d = new Date(task.data_scadenza);
  if (Number.isNaN(d.getTime())) return task.data_scadenza;
  return d.toLocaleString("it-IT", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Task da lavorare in formato compatto: checkbox per completare e trascinamento
// verso la card del timer per avviare il cronometro sulla task.
export default function TaskLavorareCard({
  task,
  caricamento,
  onModificata,
  onDragTaskStart,
  onDragTaskEnd,
  taskTrascinataId = null,
  className = "",
}: TaskLavorareCardProps) {
  const [pendenti, setPendenti] = useState<Record<string, boolean>>({});
  const [errore, setErrore] = useState("");

  const completa = useCallback(
    async (t: TaskScadenzaDashboard) => {
      if (pendenti[t.id]) return;
      setPendenti((p) => ({ ...p, [t.id]: true }));
      setErrore("");
      try {
        const nuovoStato = t.stato === "COMPLETATA" ? "DA_FARE" : "COMPLETATA";
        const res = await fetch(`/api/attivita/${encodeURIComponent(t.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stato: nuovoStato }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Errore nel completamento.");
        onModificata();
      } catch (err) {
        setErrore(err instanceof Error ? err.message : "Errore nel completamento.");
      } finally {
        setPendenti((p) => ({ ...p, [t.id]: false }));
      }
    },
    [onModificata, pendenti]
  );

  return (
    <section id="task-da-lavorare" className="scroll-mt-28">
      <Pannello ariaLabel="Task da lavorare" className={className}>
        <SectionBar
          titolo="Task da lavorare"
          icona={ListChecksIcon}
          conteggio={caricamento ? undefined : task.length}
        >
          <Link
            href="/progetti"
            className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/75 px-2.5 py-1 text-[11px] font-semibold text-caldo-testo shadow-sm transition hover:bg-white hover:text-inchiostro"
          >
            <ListChecksIcon className="h-3 w-3" />
            Task
          </Link>
        </SectionBar>

        {errore && (
          <p
            role="alert"
            className="mx-3 mt-2 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
          >
            {errore}
          </p>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {caricamento && task.length === 0 ? (
            <div className="space-y-1.5 p-1">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="flex items-start gap-2.5 rounded-2xl px-2 py-2.5">
                  <div className="h-4 w-4 rounded bg-crema-scuro" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="h-2.5 w-2/3 rounded-full bg-crema-scuro" />
                    <div className="h-2 w-1/2 rounded-full bg-crema-scuro" />
                  </div>
                </div>
              ))}
            </div>
          ) : task.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-8 text-center">
              <p className="text-sm font-medium text-inchiostro">Nessuna task da lavorare</p>
              <p className="text-xs text-caldo-testo">Le attività aperte compariranno qui.</p>
            </div>
          ) : (
            <ul className="space-y-1">
              {task.map((t) => {
                const completata = t.stato === "COMPLETATA";
                const occupato = Boolean(pendenti[t.id]);
                const trascinata = taskTrascinataId === t.id;
                const scadenza = scadenzaBreve(t);
                return (
                  <li key={t.id}>
                    <div
                      draggable={!completata && !occupato}
                      onDragStart={(e) => {
                        if (completata || occupato) {
                          e.preventDefault();
                          return;
                        }
                        onDragTaskStart(t, e);
                      }}
                      onDragEnd={onDragTaskEnd}
                      className={`group flex items-start gap-2.5 rounded-2xl border px-2.5 py-2.5 transition ${
                        trascinata
                          ? "border-dashed border-inchiostro/40 bg-crema-scuro/80"
                          : "border-transparent hover:border-white/80 hover:bg-white/80"
                      } ${!completata && !occupato ? "cursor-grab active:cursor-grabbing" : ""}`}
                      title={
                        completata
                          ? undefined
                          : "Trascina nella card Gestione dei tempi per avviare il timer"
                      }
                    >
                      <input
                        type="checkbox"
                        checked={completata}
                        onChange={() => void completa(t)}
                        disabled={occupato}
                        aria-label={`Segna completata: ${t.titolo}`}
                        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-inchiostro disabled:cursor-wait disabled:opacity-50"
                      />
                      {!completata && (
                        <GripVerticalIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-caldo-testo/35 transition group-hover:text-caldo-testo" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={t.progetto_id ? `/progetti/${t.progetto_id}` : "/progetti"}
                            draggable={false}
                            className={`min-w-0 truncate text-sm font-semibold transition hover:text-inchiostro ${
                              completata ? "text-caldo-testo line-through" : "text-inchiostro"
                            }`}
                          >
                            {t.titolo}
                          </Link>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${PRIORITY_STYLES[t.priorita]}`}
                          >
                            {PRIORITA_TASK[t.priorita]}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-caldo-testo">
                          <span className="truncate">{contesto(t)}</span>
                          {scadenza && (
                            <span
                              className={`inline-flex items-center gap-1 ${
                                t.in_ritardo && !completata
                                  ? "font-semibold text-stato-urgenza-testo"
                                  : ""
                              }`}
                            >
                              <CalendarIcon className="h-3 w-3" />
                              {scadenza}
                            </span>
                          )}
                          {occupato && <LoaderIcon className="h-3 w-3 animate-spin" />}
                        </div>
                      </div>
                    </div>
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
