"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTempiAzioni, useTempiStato } from "@/components/TempiContext";
import { ClockIcon, LoaderIcon, RefreshIcon, TrashIcon } from "@/components/icons";
import { formatCronometro, formatDurata, secondiTrascorsi } from "@/lib/durata";
import type { VoceTempoEstesa } from "@/lib/types";

interface GestoreTempoTicketProps {
  ticketId: string;
  operatoreCorrenteId?: string | null;
  tempoEffettivoMinuti?: number | null;
  onApplicaTotale?: (minuti: number) => void | Promise<void>;
}

function dataOraIt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Gestore del tempo del ticket: più voci per operatore, pausa/ripresa,
// fermata con salvataggio, elenco dei segmenti e somma complessiva.
export default function GestoreTempoTicket({
  ticketId,
  operatoreCorrenteId = null,
  tempoEffettivoMinuti = null,
  onApplicaTotale,
}: GestoreTempoTicketProps) {
  const { aperta, caricamento } = useTempiStato();
  const { inCorsoSu, avvia, ferma, elimina } = useTempiAzioni();
  const inCorso = inCorsoSu({ ticket_id: ticketId });
  const [voci, setVoci] = useState<VoceTempoEstesa[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");
  const [inPausa, setInPausa] = useState(false);
  const [adesso, setAdesso] = useState(() => Date.now());
  const [applicando, setApplicando] = useState(false);

  const caricaVoci = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/tempi/bersaglio?ticket_id=${encodeURIComponent(ticketId)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { voci?: VoceTempoEstesa[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento dei tempi.");
      setVoci(data.voci ?? []);
      setErrore("");
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento dei tempi.");
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    void caricaVoci();
  }, [caricaVoci]);

  // Ricarica quando il cronometro parte/si ferma (cambia la voce aperta).
  const statoVoce = aperta?.id ?? "";
  useEffect(() => {
    void caricaVoci();
  }, [caricaVoci, statoVoce]);

  // Tick locale solo se c'è almeno una voce aperta nel ticket.
  const haVociAperte = voci.some((v) => !v.fine);
  useEffect(() => {
    if (!haVociAperte) return;
    const id = setInterval(() => setAdesso(Date.now()), 1000);
    return () => clearInterval(id);
  }, [haVociAperte]);

  const vociConSecondi = useMemo(
    () =>
      voci.map((v) => {
        const secondi = secondiTrascorsi(v.inizio, v.fine, adesso);
        return { ...v, secondi, minuti: v.fine ? Math.round(secondi / 60) : null };
      }),
    [voci, adesso]
  );

  const totaleChiuso = useMemo(() => {
    const secondi = vociConSecondi
      .filter((v) => v.fine)
      .reduce((acc, v) => acc + v.secondi, 0);
    return Math.round(secondi / 60);
  }, [vociConSecondi]);

  const perOperatore = useMemo(() => {
    const mappa = new Map<string, number>();
    for (const v of vociConSecondi) {
      if (!v.fine) continue;
      const nome = v.operatore || "Operatore";
      mappa.set(nome, (mappa.get(nome) ?? 0) + (v.minuti ?? 0));
    }
    return Array.from(mappa.entries())
      .map(([nome, minuti]) => ({ nome, minuti }))
      .sort((a, b) => b.minuti - a.minuti);
  }, [vociConSecondi]);

  const avviaQui = async () => {
    setErrore("");
    setInPausa(false);
    await avvia({ ticket_id: ticketId });
  };

  const pausa = async () => {
    setInPausa(true);
    await ferma();
  };

  const stop = async () => {
    setInPausa(false);
    await ferma();
  };

  const eliminaVoce = async (id: string) => {
    await elimina(id);
    await caricaVoci();
  };

  const applicaTotale = async () => {
    if (!onApplicaTotale || totaleChiuso <= 0) return;
    setApplicando(true);
    try {
      await onApplicaTotale(totaleChiuso);
    } finally {
      setApplicando(false);
    }
  };

  const allineato =
    tempoEffettivoMinuti !== null &&
    tempoEffettivoMinuti !== undefined &&
    Math.round(tempoEffettivoMinuti) === totaleChiuso;

  return (
    <div className="space-y-3">
      <div className="rounded-control border border-crema-contorno bg-crema-scuro/50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-caldo-testo">
              <ClockIcon className="h-3 w-3" />
              Tempo registrato
            </p>
            <p className="tabular mt-0.5 text-base font-semibold text-inchiostro">
              {totaleChiuso > 0 ? formatDurata(totaleChiuso) : "Nessun tempo"}
              {haVociAperte && (
                <span className="ml-2 text-xs font-medium text-stato-ok-testo">
                  + {formatCronometro(
                    vociConSecondi
                      .filter((v) => !v.fine)
                      .reduce((acc, v) => acc + v.secondi, 0)
                  )}{" "}
                  in corso
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {inCorso ? (
              <>
                <button
                  type="button"
                  onClick={() => void pausa()}
                  disabled={caricamento}
                  className="cursor-pointer rounded-full border border-stato-attesa-bordo bg-stato-attesa-bg px-3 py-1.5 text-xs font-semibold text-stato-attesa-testo transition hover:bg-stato-attesa-bg/70 disabled:opacity-50"
                >
                  Pausa
                </button>
                <button
                  type="button"
                  onClick={() => void stop()}
                  disabled={caricamento}
                  className="cursor-pointer rounded-full bg-inchiostro px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
                >
                  Stop e salva
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void avviaQui()}
                disabled={caricamento}
                className="cursor-pointer rounded-full bg-inchiostro px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
              >
                {inPausa ? "Riprendi" : "Avvia timer"}
              </button>
            )}
            <button
              type="button"
              onClick={() => void caricaVoci()}
              disabled={loading}
              aria-label="Aggiorna tempi del ticket"
              className="grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-crema-contorno bg-white text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-50"
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {aperta && !inCorso && (
          <p className="mt-2 border-t border-crema-bordo pt-2 text-[10px] text-caldo-testo">
            C&apos;è un timer attivo su un altro elemento: avviarne uno qui chiuderà quello.
          </p>
        )}
        {(errore || caricamento) && (
          <p className="mt-2 text-[11px] text-caldo-testo">
            {errore || "Aggiornamento del cronometro…"}
          </p>
        )}
      </div>

      {vociConSecondi.length > 0 && (
        <div className="rounded-control border border-crema-contorno bg-white">
          <div className="flex items-center justify-between border-b border-crema-bordo px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
              Voci di tempo ({vociConSecondi.length})
            </p>
            {perOperatore.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-caldo-testo">
                {perOperatore.map((o) => (
                  <span key={o.nome} className="tabular">
                    {o.nome}: <strong className="text-inchiostro">{formatDurata(o.minuti)}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>
          <ul className="max-h-56 overflow-y-auto">
            {vociConSecondi.map((v) => {
              const mia = v.operatore_id === operatoreCorrenteId;
              return (
                <li
                  key={v.id}
                  className="flex items-start gap-2 border-b border-crema-bordo/70 px-3 py-2 text-xs last:border-b-0"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-inchiostro">{v.operatore || "Operatore"}</strong>
                      {!v.fine ? (
                        <span className="rounded-full border border-stato-ok-bordo bg-stato-ok-bg px-1.5 py-0.5 text-[9px] font-semibold uppercase text-stato-ok-testo">
                          In corso
                        </span>
                      ) : null}
                      <span className="tabular text-[10px] text-caldo-testo">
                        {dataOraIt(v.inizio)} → {v.fine ? dataOraIt(v.fine) : "adesso"}
                      </span>
                    </span>
                    {v.descrizione && (
                      <span className="mt-0.5 block truncate text-[11px] text-caldo-testo">
                        {v.descrizione}
                      </span>
                    )}
                  </span>
                  <span className="tabular shrink-0 text-right font-semibold text-inchiostro">
                    {v.fine ? formatDurata(v.minuti ?? 0) : formatCronometro(v.secondi)}
                  </span>
                  {mia && v.fine && (
                    <button
                      type="button"
                      onClick={() => void eliminaVoce(v.id)}
                      aria-label="Elimina voce di tempo"
                      title="Elimina voce di tempo"
                      className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full text-caldo-testo transition hover:bg-stato-urgenza-bg hover:text-stato-urgenza-testo"
                    >
                      <TrashIcon className="h-3 w-3" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {onApplicaTotale && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => void applicaTotale()}
            disabled={applicando || totaleChiuso <= 0 || allineato}
            className="cursor-pointer rounded-full border border-crema-contorno bg-white px-3 py-1.5 font-semibold text-inchiostro transition hover:bg-crema-scuro disabled:cursor-not-allowed disabled:opacity-50"
          >
            {applicando
              ? "Applico…"
              : allineato
                ? "Tempo effettivo allineato"
                : "Usa totale come tempo effettivo"}
          </button>
          {totaleChiuso > 0 && (
            <span className="text-caldo-testo">
              Somma delle voci chiuse: <strong className="tabular text-inchiostro">{formatDurata(totaleChiuso)}</strong>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
