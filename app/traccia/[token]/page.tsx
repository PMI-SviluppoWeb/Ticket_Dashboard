"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { LoaderIcon, TicketIcon } from "@/components/icons";
import { PriorityBadge, StatusBadge } from "@/components/badges";
import type { TrackingEvento, TrackingPubblico } from "@/lib/types";

function dataOra(valore: string | null | undefined): string {
  if (!valore) return "—";
  const d = new Date(valore);
  if (Number.isNaN(d.getTime())) return valore;
  return d.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const TONI: Record<TrackingEvento["tipo"], string> = {
  creazione: "bg-stato-info-testo",
  presa: "bg-stato-malva-testo",
  risoluzione: "bg-stato-ok-testo",
  riapertura: "bg-stato-attesa-testo",
  chiusura: "bg-stato-neutro-testo",
  nota: "bg-lime-scuro",
};

export default function TracciaPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === "string" ? params.token : "";

  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [ticket, setTicket] = useState<TrackingPubblico | null>(null);

  useEffect(() => {
    if (!token) {
      setCaricamento(false);
      setErrore("Il link non è valido o è incompleto.");
      return;
    }
    let annullato = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/tracking?token=${encodeURIComponent(token)}`,
          { cache: "no-store" }
        );
        const data = (await res.json().catch(() => ({}))) as {
          ticket?: TrackingPubblico;
          error?: string;
        };
        if (annullato) return;
        if (!res.ok || !data.ticket) {
          setErrore(
            res.status === 404
              ? "Ticket non trovato o link non più valido."
              : data.error ?? "Impossibile caricare il ticket."
          );
          return;
        }
        setTicket(data.ticket);
      } catch {
        if (!annullato) setErrore("Impossibile caricare il ticket.");
      } finally {
        if (!annullato) setCaricamento(false);
      }
    })();
    return () => {
      annullato = true;
    };
  }, [token]);

  if (caricamento) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-crema">
        <LoaderIcon className="h-8 w-8 animate-spin text-inchiostro" />
      </div>
    );
  }

  if (errore || !ticket) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-crema p-6">
        <div className="w-full max-w-md rounded-card border border-crema-contorno bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-inchiostro">
            Ticket non disponibile
          </h1>
          <p className="mt-2 text-sm text-caldo-testo">{errore}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-crema px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <header className="mb-6 flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-card bg-inchiostro text-white">
            <TicketIcon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-caldo-testo">
              {ticket.numero} · {ticket.cliente}
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold leading-tight tracking-tight text-inchiostro">
              {ticket.sommario}
            </h1>
          </div>
        </header>

        <section className="mb-5 rounded-card border border-crema-contorno bg-white p-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge stato={ticket.stato} />
            <PriorityBadge priorita={ticket.priorita} />
            <span className="text-xs text-caldo-testo">
              {ticket.modulo_software}
            </span>
          </div>
          <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-3 sm:block">
              <dt className="text-xs text-caldo-testo">Aperto il</dt>
              <dd className="font-medium text-inchiostro">
                {dataOra(ticket.creato_il)}
              </dd>
            </div>
            <div className="flex justify-between gap-3 sm:block">
              <dt className="text-xs text-caldo-testo">Ultimo aggiornamento</dt>
              <dd className="font-medium text-inchiostro">
                {dataOra(ticket.aggiornato_il)}
              </dd>
            </div>
            {ticket.preso_in_carico_il && (
              <div className="flex justify-between gap-3 sm:block">
                <dt className="text-xs text-caldo-testo">Preso in carico il</dt>
                <dd className="font-medium text-inchiostro">
                  {dataOra(ticket.preso_in_carico_il)}
                </dd>
              </div>
            )}
            {ticket.chiuso_il && (
              <div className="flex justify-between gap-3 sm:block">
                <dt className="text-xs text-caldo-testo">Chiuso il</dt>
                <dd className="font-medium text-inchiostro">
                  {dataOra(ticket.chiuso_il)}
                </dd>
              </div>
            )}
          </dl>
          {ticket.descrizione && (
            <div className="mt-4 rounded-control border border-crema-contorno bg-crema/60 p-3">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-caldo-testo">
                Descrizione
              </p>
              <p className="whitespace-pre-wrap text-sm text-inchiostro">
                {ticket.descrizione}
              </p>
            </div>
          )}
        </section>

        <section className="rounded-card border border-crema-contorno bg-white p-5">
          <h2 className="mb-4 font-display text-lg font-semibold text-inchiostro">
            Avanzamenti
          </h2>
          <ol className="relative ml-1.5 space-y-0.5 border-l border-crema-bordo/70 pl-5">
            {ticket.eventi.map((evento, i) => (
              <li key={`${evento.tipo}-${i}`} className="relative py-2.5">
                <span className="absolute -left-[1.6rem] top-3.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-white ring-1 ring-crema-contorno">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${TONI[evento.tipo]}`}
                    aria-hidden="true"
                  />
                </span>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-semibold text-inchiostro">
                    {evento.titolo}
                  </p>
                  <span className="shrink-0 text-[10px] text-caldo-testo">
                    {dataOra(evento.data)}
                  </span>
                </div>
                {evento.dettaglio && (
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-caldo-testo">
                    {evento.dettaglio}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>

        <p className="mt-6 text-center text-xs text-caldo-testo">
          Questa pagina mostra lo stato del tuo ticket. Per aggiornamenti o
          chiarimenti rispondi alla email di supporto.
        </p>
      </div>
    </div>
  );
}
