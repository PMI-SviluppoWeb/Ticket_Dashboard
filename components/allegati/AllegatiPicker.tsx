"use client";

import { useRef, useState } from "react";
import {
  LoaderIcon,
  PaperclipIcon,
  XIcon,
} from "@/components/icons";
import {
  allegatoImmagine,
  fileDaClipboard,
  formattaDimensioneAllegato,
  type AllegatoCaricato,
} from "@/lib/allegati-client";

interface AllegatiPickerProps {
  allegati: AllegatoCaricato[];
  caricando?: boolean;
  errore?: string;
  onAggiungi: (files: File[]) => void | Promise<void>;
  onRimuovi: (id: string) => void;
  disabled?: boolean;
}

// Selettore allegati per i composer (email e note interne): file picker,
// drag&drop e incolla immagine dal clipboard sulla zona dedicata. Il paste
// nell'area di testo e' gestito dal chiamante per non intercettare il testo.
export default function AllegatiPicker({
  allegati,
  caricando = false,
  errore = "",
  onAggiungi,
  onRimuovi,
  disabled = false,
}: AllegatiPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function scegliFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length > 0) void onAggiungi(files);
  }

  return (
    <div className="space-y-2">
      <div
        tabIndex={disabled ? -1 : 0}
        onPaste={(e) => {
          if (disabled) return;
          const files = fileDaClipboard(e.clipboardData, false);
          if (files.length === 0) return;
          e.preventDefault();
          e.stopPropagation();
          void onAggiungi(files);
        }}
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragging(false);
          scegliFiles(e.dataTransfer.files);
        }}
        className={`flex flex-wrap items-center gap-2 rounded-xl border border-dashed px-2.5 py-2 text-[11px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inchiostro/20 ${
          dragging
            ? "border-inchiostro bg-lime/15"
            : "border-crema-contorno bg-white/60"
        }`}
      >
        <button
          type="button"
          disabled={disabled || caricando}
          onClick={() => inputRef.current?.click()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-crema-contorno bg-white px-2.5 py-1.5 text-[11px] font-semibold text-inchiostro transition hover:bg-crema-scuro disabled:cursor-not-allowed disabled:opacity-50"
        >
          {caricando ? (
            <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <PaperclipIcon className="h-3.5 w-3.5" />
          )}
          {caricando ? "Caricamento..." : "Allega file"}
        </button>
        <span className="text-caldo-testo">
          oppure trascina qui / incolla un&apos;immagine (Ctrl+V)
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            scegliFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {errore && <p className="text-[11px] text-pericolo">{errore}</p>}

      {allegati.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {allegati.map((a) => (
            <li
              key={a.id}
              className="flex max-w-full items-center gap-2 rounded-xl border border-crema-contorno bg-white px-2 py-1.5 text-[11px] text-inchiostro"
            >
              {allegatoImmagine(a.tipo_mime) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/allegati/${encodeURIComponent(a.id)}`}
                  alt={a.nome_originale}
                  className="h-8 w-8 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <PaperclipIcon className="h-3.5 w-3.5 shrink-0 text-caldo-testo" />
              )}
              <span className="min-w-0 truncate font-medium" title={a.nome_originale}>
                {a.nome_originale}
              </span>
              <span className="shrink-0 text-caldo-testo">
                {formattaDimensioneAllegato(a.dimensione)}
              </span>
              <button
                type="button"
                onClick={() => onRimuovi(a.id)}
                disabled={disabled}
                aria-label={`Rimuovi ${a.nome_originale}`}
                className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-50"
              >
                <XIcon className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
