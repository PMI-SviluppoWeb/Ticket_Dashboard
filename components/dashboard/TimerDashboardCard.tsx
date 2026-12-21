"use client";

import { useMemo, useState, type DragEvent } from "react";
import CronometroLive from "@/components/CronometroLive";
import { useTempiAzioni, useTempiStato } from "@/components/TempiContext";
import { TimerIcon } from "@/components/icons";
import { formatDurata, secondiTrascorsi } from "@/lib/durata";
import type { TaskScadenzaDashboard, TicketListRow } from "@/lib/types";

interface TimerDashboardCardProps {
  taskTrascinata: TaskScadenzaDashboard | null;
  ticketTrascinato: TicketListRow | null;
  onDropTask: (taskId: string) => void;
  onDropTicket: (ticketId: string) => void;
  className?: string;
}

// Card "Gestione dei tempi" della dashboard: mostra la sessione attiva e
// accetta il trascinamento di una task per avviare il cronometro su quella
// attivita' (bersaglio attivita_id).
export default function TimerDashboardCard({
  taskTrascinata,
  ticketTrascinato,
  onDropTask,
  onDropTicket,
  className = "",
}: TimerDashboardCardProps) {
  const { aperta, voci, caricamento, errore } = useTempiStato();
  const { ferma } = useTempiAzioni();
  const [dropAttivo, setDropAttivo] = useState(false);

  const minutiOggi = useMemo(() => {
    const inizio = new Date();
    inizio.setHours(0, 0, 0, 0);
    const secondi = voci
      .filter((v) => v.fine && new Date(v.inizio).getTime() >= inizio.getTime())
      .reduce(
        (acc, v) => acc + secondiTrascorsi(v.inizio, v.fine, Date.now()),
        0
      );
    return Math.round(secondi / 60);
  }, [voci]);

  const accettaDrop = (event: DragEvent<HTMLElement>): boolean => {
    const tipi = Array.from(event.dataTransfer.types);
    return (
      Boolean(taskTrascinata) ||
      Boolean(ticketTrascinato) ||
      tipi.includes("application/x-dashboard-task-id") ||
      tipi.includes("application/x-dashboard-ticket-id")
    );
  };

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!accettaDrop(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (!dropAttivo) setDropAttivo(true);
  };

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    const prossimo = event.relatedTarget as Node | null;
    if (!prossimo || !event.currentTarget.contains(prossimo)) {
      setDropAttivo(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    if (!accettaDrop(event)) return;
    event.preventDefault();
    setDropAttivo(false);
    const taskId = event.dataTransfer.getData("application/x-dashboard-task-id");
    if (taskId) {
      onDropTask(taskId);
      return;
    }
    const ticketId = event.dataTransfer.getData("application/x-dashboard-ticket-id");
    if (ticketId) onDropTicket(ticketId);
  };

  const evidenziaDrop =
    dropAttivo || Boolean(taskTrascinata) || Boolean(ticketTrascinato);
  const etichettaDrop = ticketTrascinato
    ? ` su ${ticketTrascinato.numero} · ${ticketTrascinato.cliente}`
    : taskTrascinata
      ? ` su «${taskTrascinata.titolo}»`
      : "";

  return (
    <section
      id="gestione-tempi"
      aria-label="Gestione dei tempi"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`relative overflow-hidden rounded-card border border-white/10 bg-inchiostro p-4 text-white shadow-glass ${className}`}
    >
      <div
        className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-lime/15 blur-2xl"
        aria-hidden="true"
      />

      <div className="relative flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/70">
          <TimerIcon className="h-3.5 w-3.5 text-lime" />
          Gestione dei tempi
        </span>
        <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/70">
          Oggi {minutiOggi > 0 ? formatDurata(minutiOggi) : "—"}
        </span>
      </div>

      <div className="relative mt-4 rounded-2xl border border-white/10 bg-white/[0.06] p-4">
        {aperta ? (
          <>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-lime">
              Sessione attiva
            </p>
            <p className="mt-1 line-clamp-1 text-sm font-semibold text-white">
              {aperta.bersaglio ?? aperta.descrizione ?? "Tempo generico"}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <CronometroLive className="tabular font-display text-4xl font-semibold leading-none tracking-tight text-white" />
              <button
                type="button"
                onClick={() => void ferma()}
                disabled={caricamento}
                className="cursor-pointer rounded-full bg-lime px-4 py-2 text-xs font-bold text-lime-testo transition hover:bg-lime-scuro disabled:cursor-not-allowed disabled:opacity-50"
              >
                {caricamento ? "Fermo…" : "Pausa"}
              </button>
            </div>
          </>
        ) : (
          <div className="py-1">
            <p className="text-sm font-semibold text-white/90">Nessun timer attivo</p>
            <p className="mt-1 text-xs text-white/55">
              Trascina qui una task per avviare il timer su quell&apos;attività.
            </p>
          </div>
        )}
      </div>

      {errore && (
        <p className="relative mt-2 text-[11px] font-medium text-stato-urgenza-bg" role="alert">
          {errore}
        </p>
      )}

      {evidenziaDrop && (
        <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-[1.4rem] border-2 border-dashed border-lime bg-inchiostro/85 px-4 text-center text-xs font-semibold text-lime">
          Rilascia per avviare il timer{etichettaDrop}
        </div>
      )}
    </section>
  );
}
