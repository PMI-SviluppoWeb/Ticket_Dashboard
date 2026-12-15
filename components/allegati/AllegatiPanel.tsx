"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AllegatoGenerico } from "@/lib/types";
import {
  DownloadIcon,
  LoaderIcon,
  PaperclipIcon,
  TrashIcon,
} from "@/components/icons";
import {
  allegatoImmagine,
  caricaAllegato,
  eliminaAllegato,
  fileDaClipboard,
  formattaDimensioneAllegato,
} from "@/lib/allegati-client";

interface AllegatiPanelProps {
  entitaTipo: "progetto" | "attivita";
  entitaId: string;
}

// Allegati persistenti di progetto o attivita': caricamento diretto
// sull'entita', elenco con download/anteprima ed eliminazione.
export default function AllegatiPanel({ entitaTipo, entitaId }: AllegatiPanelProps) {
  const [allegati, setAllegati] = useState<AllegatoGenerico[]>([]);
  const [caricando, setCaricando] = useState(false);
  const [caricandoLista, setCaricandoLista] = useState(true);
  const [errore, setErrore] = useState("");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const caricaLista = useCallback(async () => {
    setCaricandoLista(true);
    try {
      const res = await fetch(
        `/api/allegati?entita_tipo=${entitaTipo}&entita_id=${encodeURIComponent(entitaId)}`,
        { cache: "no-store" }
      );
      const data = (await res.json().catch(() => ({}))) as {
        allegati?: AllegatoGenerico[];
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
  }, [entitaTipo, entitaId]);

  useEffect(() => {
    void caricaLista();
  }, [caricaLista]);

  const aggiungiFile = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setCaricando(true);
      setErrore("");
      try {
        for (const file of files) {
          const caricato = await caricaAllegato(file, { entitaTipo, entitaId });
          setAllegati((prev) => [...prev, caricato as AllegatoGenerico]);
        }
      } catch (err) {
        setErrore(err instanceof Error ? err.message : "Errore di caricamento.");
      } finally {
        setCaricando(false);
      }
    },
    [entitaTipo, entitaId]
  );

  const rimuovi = useCallback(async (id: string) => {
    try {
      await eliminaAllegato(id);
      setAllegati((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di eliminazione.");
    }
  }, []);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <PaperclipIcon className="h-4 w-4 shrink-0 text-caldo-testo" />
        <h3 className="font-display text-sm font-semibold text-inchiostro">
          Allegati
          {allegati.length > 0 && (
            <span className="ml-1.5 rounded-full bg-crema-scuro px-2 py-0.5 text-[11px] font-semibold text-caldo-testo">
              {allegati.length}
            </span>
          )}
        </h3>
      </div>

      <div
        tabIndex={0}
        onPaste={(e) => {
          const files = fileDaClipboard(e.clipboardData, false);
          if (files.length === 0) return;
          e.preventDefault();
          e.stopPropagation();
          void aggiungiFile(files);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const files = Array.from(e.dataTransfer.files ?? []);
          if (files.length > 0) void aggiungiFile(files);
        }}
        className={`flex flex-wrap items-center gap-2 rounded-control border border-dashed px-3 py-2 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inchiostro/20 ${
          dragging
            ? "border-inchiostro bg-lime/15"
            : "border-crema-contorno bg-crema-scuro/40"
        }`}
      >
        <button
          type="button"
          disabled={caricando}
          onClick={() => inputRef.current?.click()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-crema-contorno bg-white px-3 py-1.5 text-xs font-semibold text-inchiostro transition hover:bg-crema-scuro disabled:cursor-not-allowed disabled:opacity-50"
        >
          {caricando ? (
            <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <PaperclipIcon className="h-3.5 w-3.5" />
          )}
          {caricando ? "Caricamento..." : "Allega"}
        </button>
        <span className="text-[11px] text-caldo-testo">
          Trascina, incolla un&apos;immagine (Ctrl+V) o seleziona un file
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length > 0) void aggiungiFile(files);
          }}
        />
      </div>

      {errore && <p className="text-xs text-pericolo">{errore}</p>}

      {caricandoLista ? (
        <p className="text-xs text-caldo-testo">Caricamento allegati...</p>
      ) : allegati.length === 0 ? (
        <p className="text-xs text-caldo-testo">Nessun allegato.</p>
      ) : (
        <ul className="space-y-1.5">
          {allegati.map((a) => (
            <li
              key={a.id}
              className="flex items-center gap-2.5 rounded-control border border-crema-contorno bg-white px-3 py-2 text-xs text-inchiostro"
            >
              {allegatoImmagine(a.tipo_mime) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/allegati/${encodeURIComponent(a.id)}`}
                  alt={a.nome_originale}
                  className="h-10 w-10 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-crema-scuro text-caldo-testo">
                  <PaperclipIcon className="h-4 w-4" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <a
                  href={`/api/allegati/${encodeURIComponent(a.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 font-medium underline-offset-2 hover:underline"
                  title={`Apri ${a.nome_originale}`}
                >
                  <span className="truncate">{a.nome_originale}</span>
                  <DownloadIcon className="h-3 w-3 shrink-0 text-caldo-testo" />
                </a>
                <p className="text-[10px] text-caldo-testo">
                  {formattaDimensioneAllegato(a.dimensione)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void rimuovi(a.id)}
                aria-label={`Elimina ${a.nome_originale}`}
                className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-caldo-testo transition hover:bg-stato-urgenza-bg hover:text-stato-urgenza-testo"
              >
                <TrashIcon className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
