"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AllegatoTicket, OrigineAllegatoTicket } from "@/lib/types";
import {
  ATTESA,
  INFO,
  MALVA,
  NEUTRO,
  OK,
  chip,
} from "@/components/badges";
import {
  DownloadIcon,
  LoaderIcon,
  PaperclipIcon,
  PlusIcon,
  TrashIcon,
} from "@/components/icons";
import {
  allegatoImmagine,
  fileDaClipboard,
  formattaDimensioneAllegato,
} from "@/lib/allegati-client";

interface TicketAllegatiProps {
  ticketId: string;
  isClosed: boolean;
  puoEliminare?: boolean;
  refreshKey?: string | number;
}

const ORIGINI: Record<OrigineAllegatoTicket, { label: string; stile: string }> = {
  caricato: { label: "Caricato", stile: INFO },
  email_ricevuta: { label: "Email ricevuta", stile: ATTESA },
  email_inviata: { label: "Email inviata", stile: MALVA },
  nota_interna: { label: "Nota interna", stile: NEUTRO },
  nota_tecnica: { label: "Nota tecnica", stile: OK },
};

function dataOra(valore: string): string {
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

function estensioneFile(nome: string): string {
  const ext = nome.split(".").pop() ?? "";
  return ext.slice(0, 4).toUpperCase() || "FILE";
}

export default function TicketAllegati({
  ticketId,
  isClosed,
  puoEliminare = false,
  refreshKey = "",
}: TicketAllegatiProps) {
  const [allegati, setAllegati] = useState<AllegatoTicket[]>([]);
  const [caricandoLista, setCaricandoLista] = useState(true);
  const [caricando, setCaricando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [errore, setErrore] = useState("");
  const [trascinando, setTrascinando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const caricaLista = useCallback(async () => {
    setCaricandoLista(true);
    try {
      const res = await fetch(
        `/api/tickets/${encodeURIComponent(ticketId)}/allegati`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        allegati?: AllegatoTicket[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Errore di caricamento.");
      setAllegati(data.allegati ?? []);
      setErrore("");
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di caricamento.");
    } finally {
      setCaricandoLista(false);
    }
  }, [ticketId]);

  useEffect(() => {
    void caricaLista();
  }, [caricaLista, refreshKey]);

  const aggiungiFile = useCallback(
    async (files: File[]) => {
      if (files.length === 0 || isClosed) return;
      setCaricando(true);
      setErrore("");
      try {
        for (const file of files) {
          const fd = new FormData();
          fd.append("file", file);
          const res = await fetch(
            `/api/tickets/${encodeURIComponent(ticketId)}/allegati`,
            { method: "POST", body: fd }
          );
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) {
            throw new Error(data.error ?? "Errore di caricamento.");
          }
        }
        await caricaLista();
      } catch (err) {
        setErrore(err instanceof Error ? err.message : "Errore di caricamento.");
      } finally {
        setCaricando(false);
      }
    },
    [caricaLista, isClosed, ticketId]
  );

  const elimina = useCallback(
    async (a: AllegatoTicket) => {
      if (!a.eliminabile || eliminandoId) return;
      if (
        !window.confirm(
          `Eliminare definitivamente l'allegato "${a.nome_originale}"? L'operazione non può essere annullata.`
        )
      ) {
        return;
      }
      setEliminandoId(a.id);
      setErrore("");
      try {
        const res = await fetch(
          `/api/tickets/${encodeURIComponent(ticketId)}/allegati/${encodeURIComponent(a.id)}`,
          { method: "DELETE" }
        );
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Errore di eliminazione.");
        setAllegati((prev) => prev.filter((x) => x.id !== a.id));
      } catch (err) {
        setErrore(err instanceof Error ? err.message : "Errore di eliminazione.");
      } finally {
        setEliminandoId(null);
      }
    },
    [eliminandoId, ticketId]
  );

  const totaleDimensione = useMemo(
    () => allegati.reduce((acc, a) => acc + (Number(a.dimensione) || 0), 0),
    [allegati]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-caldo-testo">
          {allegati.length === 0
            ? "Nessun allegato"
            : `${allegati.length} ${allegati.length === 1 ? "allegato" : "allegati"} · ${formattaDimensioneAllegato(totaleDimensione)}`}
        </p>
        <div className="flex items-center gap-2">
          {caricandoLista && (
            <span className="inline-flex items-center gap-1 text-[10px] text-caldo-testo">
              <LoaderIcon className="h-3 w-3 animate-spin" />
              Aggiornamento…
            </span>
          )}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={isClosed || caricando}
            title={
              isClosed
                ? "Ticket chiuso: riaprilo per caricare allegati"
                : "Carica un allegato nel ticket"
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-crema-contorno bg-white px-3 py-1.5 text-xs font-semibold text-inchiostro shadow-sm transition hover:bg-crema-scuro disabled:cursor-not-allowed disabled:opacity-50"
          >
            {caricando ? (
              <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <PlusIcon className="h-3.5 w-3.5" />
            )}
            {caricando ? "Caricamento…" : "Allega file"}
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            aria-label="Scegli file da allegare al ticket"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void aggiungiFile(files);
            }}
          />
        </div>
      </div>

      {!isClosed && (
        <div
          tabIndex={0}
          onPaste={(e) => {
            if (caricando) return;
            const files = fileDaClipboard(e.clipboardData);
            if (files.length > 0) {
              e.preventDefault();
              void aggiungiFile(files);
            }
          }}
          onDragOver={(e) => {
            if (isClosed) return;
            e.preventDefault();
            setTrascinando(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setTrascinando(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setTrascinando(false);
            if (isClosed || caricando) return;
            const files = Array.from(e.dataTransfer.files ?? []);
            void aggiungiFile(files);
          }}
          className={`flex flex-wrap items-center gap-2 rounded-2xl border border-dashed px-3 py-2 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro/40 ${
            trascinando
              ? "border-inchiostro bg-lime/15 text-inchiostro"
              : "border-crema-contorno bg-white/60 text-caldo-testo"
          }`}
        >
          <PaperclipIcon className="h-3.5 w-3.5 shrink-0" />
          <span>
            Trascina qui i file, incolla un&apos;immagine (Ctrl+V) oppure usa
            <strong className="font-semibold text-inchiostro"> Allega file</strong>.
            Max 10 MB per file.
          </span>
        </div>
      )}

      {errore && (
        <p
          role="alert"
          className="rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
        >
          {errore}
        </p>
      )}

      {caricandoLista && allegati.length === 0 ? (
        <p className="text-xs text-caldo-testo">Caricamento allegati…</p>
      ) : allegati.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-crema-contorno bg-white/40 p-5 text-center">
          <PaperclipIcon className="mx-auto h-5 w-5 text-caldo-testo" />
          <p className="mt-1.5 text-sm font-medium text-inchiostro">
            Nessun allegato nel ticket
          </p>
          <p className="mt-0.5 text-xs text-caldo-testo">
            Gli allegati delle email, delle note e quelli caricati qui compariranno
            in questo elenco.
          </p>
        </div>
      ) : (
        <ul className="space-y-1.5">
          {allegati.map((a) => {
            const origine = ORIGINI[a.origine];
            const immagine = allegatoImmagine(a.tipo_mime);
            return (
              <li
                key={`${a.origine}-${a.id}`}
                className="flex items-center gap-2.5 rounded-2xl border border-crema-bordo/70 bg-white/70 p-2.5"
              >
                {immagine ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={a.download_url}
                    alt={a.nome_originale}
                    className="h-10 w-10 shrink-0 rounded-lg border border-crema-bordo object-cover"
                  />
                ) : (
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-crema-scuro text-[9px] font-bold text-caldo-testo">
                    {estensioneFile(a.nome_originale)}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-inchiostro">
                    {a.nome_originale}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-caldo-testo">
                    <span>{formattaDimensioneAllegato(a.dimensione)}</span>
                    <span>·</span>
                    <span className="tabular">{dataOra(a.data_creazione)}</span>
                    <span className="inline-flex">
                      <span className={chip(origine.stile, { taglia: "xs", peso: "medio" })}>
                        {origine.label}
                      </span>
                    </span>
                  </p>
                  {a.contesto && (
                    <p className="truncate text-[10px] text-caldo-testo/80" title={a.contesto}>
                      {a.contesto}
                    </p>
                  )}
                </div>
                <a
                  href={a.download_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Scarica ${a.nome_originale}`}
                  aria-label={`Scarica ${a.nome_originale}`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/70 bg-white/80 text-inchiostro shadow-sm transition hover:bg-white"
                >
                  <DownloadIcon className="h-3.5 w-3.5" />
                </a>
                {a.eliminabile && puoEliminare && (
                  <button
                    type="button"
                    onClick={() => void elimina(a)}
                    disabled={eliminandoId === a.id}
                    title="Elimina allegato"
                    aria-label={`Elimina allegato ${a.nome_originale}`}
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-stato-urgenza-bordo bg-white/80 text-stato-urgenza-testo transition hover:bg-stato-urgenza-bg disabled:cursor-wait disabled:opacity-60"
                  >
                    {eliminandoId === a.id ? (
                      <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <TrashIcon className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
