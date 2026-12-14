"use client";

import { useState } from "react";
import type { EventoCalendario } from "@/lib/types";
import { perInputDateTime } from "@/lib/calendario";
import { INPUT_CLASS, LABEL_CLASS } from "@/components/calendario/stili";
import { TrashIcon, XIcon } from "@/components/icons";

// ===========================================================================
// Editor di un evento esterno "bidirezionale" (Fase 3).
//
// A differenza del popover/modal delle attività, questo scrive su
// /api/eventi-esterni/[id]: la modifica viene propagata a Google. Vale solo per
// sorgenti Google impostate come bidirezionali; gli ICS non aprono questo
// editor (restano in sola lettura).
// ===========================================================================

interface Props {
  evento: EventoCalendario;
  onChiudi: () => void;
  onSalvato: () => void;
}

export default function EditorEventoEsterno({ evento, onChiudi, onSalvato }: Props) {
  const [titolo, setTitolo] = useState(evento.titolo);
  const [inizio, setInizio] = useState(perInputDateTime(evento.data_inizio));
  const [fine, setFine] = useState(perInputDateTime(evento.data_scadenza));
  const [luogo, setLuogo] = useState(evento.luogo ?? "");
  const [descrizione, setDescrizione] = useState(evento.descrizione ?? "");
  const [saving, setSaving] = useState(false);
  const [errore, setErrore] = useState("");
  const [confermaDelete, setConfermaDelete] = useState(false);

  const salva = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!titolo.trim()) {
      setErrore("Il titolo è obbligatorio.");
      return;
    }
    setSaving(true);
    setErrore("");
    try {
      const res = await fetch(`/api/eventi-esterni/${evento.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titolo: titolo.trim(),
          data_inizio: inizio,
          data_scadenza: fine,
          luogo: luogo.trim() || null,
          descrizione: descrizione.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);
      onSalvato();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di salvataggio.");
    } finally {
      setSaving(false);
    }
  };

  const elimina = async () => {
    setSaving(true);
    setErrore("");
    try {
      const res = await fetch(`/api/eventi-esterni/${evento.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);
      onSalvato();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di eliminazione.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-inchiostro/40 px-4 py-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onChiudi();
      }}
    >
      <form
        onSubmit={salva}
        role="dialog"
        aria-modal="true"
        aria-label="Modifica evento del calendario esterno"
        className="w-full max-w-lg overflow-hidden rounded-card border border-crema-contorno bg-white shadow-soft"
      >
        <div className="flex items-start justify-between gap-4 border-b border-crema-bordo px-5 py-4">
          <div className="flex items-start gap-3">
            <span
              className="mt-1 h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: evento.sorgente_colore || "#6B7280" }}
              aria-hidden="true"
            />
            <div>
              <h2 className="text-base font-bold text-inchiostro">Evento esterno</h2>
              <p className="mt-0.5 text-xs text-caldo-testo">
                {evento.sorgente_nome ?? "Calendario collegato"}
                {evento.owner ? ` · ${evento.owner}` : ""} — le modifiche vengono
                salvate anche su Google.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onChiudi}
            aria-label="Chiudi"
            className="shrink-0 cursor-pointer rounded p-1 text-caldo-testo transition-colors duration-200 hover:text-inchiostro"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4">
          {errore && (
            <p className="mb-3 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo">
              {errore}
            </p>
          )}

          <div className="space-y-3">
            <div>
              <label className={LABEL_CLASS}>Titolo</label>
              <input
                value={titolo}
                onChange={(e) => setTitolo(e.target.value)}
                maxLength={200}
                className={INPUT_CLASS}
                autoFocus
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={LABEL_CLASS}>Inizio</label>
                <input
                  type="datetime-local"
                  value={inizio}
                  onChange={(e) => setInizio(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Fine</label>
                <input
                  type="datetime-local"
                  value={fine}
                  onChange={(e) => setFine(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>
            {evento.tutto_il_giorno && (
              <p className="text-[11px] text-caldo-testo">
                Evento «tutto il giorno»: per la scrittura su Google contano solo
                le date, non gli orari.
              </p>
            )}
            <div>
              <label className={LABEL_CLASS}>Luogo</label>
              <input
                value={luogo}
                onChange={(e) => setLuogo(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Descrizione</label>
              <textarea
                value={descrizione}
                onChange={(e) => setDescrizione(e.target.value)}
                rows={3}
                className={`${INPUT_CLASS} resize-y`}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-crema-bordo px-5 py-3">
          {confermaDelete ? (
            <span className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-stato-urgenza-testo">
                Eliminare anche su Google?
              </span>
              <button
                type="button"
                onClick={elimina}
                disabled={saving}
                className="cursor-pointer rounded-control bg-pericolo px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-200 hover:bg-pericolo-scuro disabled:cursor-not-allowed disabled:opacity-60"
              >
                Sì, elimina
              </button>
              <button
                type="button"
                onClick={() => setConfermaDelete(false)}
                className="cursor-pointer rounded-control border border-crema-contorno px-3 py-1.5 text-xs font-medium text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro"
              >
                No
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfermaDelete(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-control bg-pericolo/10 px-3 py-1.5 text-xs font-semibold text-pericolo transition-colors duration-200 hover:bg-pericolo/20"
            >
              <TrashIcon className="h-3.5 w-3.5" />
              Elimina
            </button>
          )}
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={onChiudi}
              className="cursor-pointer rounded-control border border-crema-contorno px-3.5 py-1.5 text-xs font-medium text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-control bg-inchiostro px-3.5 py-1.5 text-xs font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Salvataggio…" : "Salva"}
            </button>
          </span>
        </div>
      </form>
    </div>
  );
}
