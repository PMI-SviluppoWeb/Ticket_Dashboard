"use client";

import { useCallback, useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import {
  LoaderIcon,
  PaperclipIcon,
  SendIcon,
  XIcon,
} from "@/components/icons";
import type { CasellaVisibile } from "@/lib/types";

interface AllegatoCaricato {
  id: string;
  nome_originale: string;
  dimensione: number;
}

interface ComposerEmailModalProps {
  aperto: boolean;
  caselle: CasellaVisibile[];
  casellaIniziale?: string;
  a?: string;
  oggetto?: string;
  rispondiA?: string;
  segnaGestitaIniziale?: boolean;
  titolo?: string;
  onChiudi: () => void;
  onInviata: () => void | Promise<void>;
}

// Composer del client Posta: nuovo messaggio o risposta a una email in arrivo.
// Gli allegati usano lo stesso upload temporaneo dei ticket (/api/allegati) e
// vengono collegati all'email inviata dopo l'invio.
export default function ComposerEmailModal({
  aperto,
  caselle,
  casellaIniziale = "",
  a = "",
  oggetto = "",
  rispondiA = "",
  segnaGestitaIniziale = false,
  titolo,
  onChiudi,
  onInviata,
}: ComposerEmailModalProps) {
  const [casellaId, setCasellaId] = useState(casellaIniziale);
  const [destinatario, setDestinatario] = useState(a);
  const [oggettoMsg, setOggettoMsg] = useState(oggetto);
  const [messaggio, setMessaggio] = useState("");
  const [segnaGestita, setSegnaGestita] = useState(segnaGestitaIniziale);
  const [allegati, setAllegati] = useState<AllegatoCaricato[]>([]);
  const [caricandoFile, setCaricandoFile] = useState(false);
  const [inviando, setInviando] = useState(false);
  const [errore, setErrore] = useState("");

  useEffect(() => {
    if (!aperto) return;
    setCasellaId(casellaIniziale || caselle[0]?.id || "");
    setDestinatario(a);
    setOggettoMsg(oggetto);
    setMessaggio("");
    setSegnaGestita(segnaGestitaIniziale);
    setAllegati([]);
    setErrore("");
  }, [aperto, casellaIniziale, caselle, a, oggetto, segnaGestitaIniziale]);

  const caricaFile = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setCaricandoFile(true);
    setErrore("");
    try {
      const nuovi: AllegatoCaricato[] = [];
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("entitaTipo", "temporaneo");
        const res = await fetch("/api/allegati", { method: "POST", body: fd });
        const data = (await res.json().catch(() => ({}))) as {
          id?: string;
          nome_originale?: string;
          dimensione?: number;
          error?: string;
        };
        if (!res.ok || !data.id) {
          throw new Error(data.error ?? `Caricamento di ${file.name} non riuscito.`);
        }
        nuovi.push({
          id: data.id,
          nome_originale: data.nome_originale ?? file.name,
          dimensione: Number(data.dimensione ?? file.size),
        });
      }
      setAllegati((prev) => [...prev, ...nuovi]);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento degli allegati.");
    } finally {
      setCaricandoFile(false);
    }
  }, []);

  const invia = useCallback(async () => {
    if (inviando) return;
    setErrore("");
    if (!casellaId) {
      setErrore("Scegli la casella mittente.");
      return;
    }
    if (!destinatario.trim()) {
      setErrore("Inserisci il destinatario.");
      return;
    }
    if (!oggettoMsg.trim()) {
      setErrore("Inserisci l'oggetto.");
      return;
    }
    if (!messaggio.trim() && allegati.length === 0) {
      setErrore("Scrivi un messaggio o aggiungi un allegato.");
      return;
    }
    setInviando(true);
    try {
      const res = await fetch("/api/email/invia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          casellaId,
          a: destinatario.trim(),
          oggetto: oggettoMsg.trim(),
          messaggio: messaggio.trim(),
          allegati: allegati.map((al) => al.id),
          rispondiA: rispondiA || undefined,
          segnaGestita: rispondiA ? segnaGestita : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Invio non riuscito.");
      await onInviata();
      onChiudi();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Invio non riuscito.");
    } finally {
      setInviando(false);
    }
  }, [
    allegati,
    casellaId,
    destinatario,
    inviando,
    messaggio,
    oggettoMsg,
    onChiudi,
    onInviata,
    rispondiA,
    segnaGestita,
  ]);

  return (
    <Modal
      open={aperto}
      onClose={() => {
        if (!inviando) onChiudi();
      }}
      title={titolo ?? (rispondiA ? "Rispondi" : "Nuova email")}
      icon={<SendIcon className="h-4 w-4" />}
      size="lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onChiudi}
            disabled={inviando}
            className="cursor-pointer rounded-full border border-crema-contorno bg-white px-3.5 py-1.5 text-xs font-medium text-caldo-testo transition hover:bg-crema-scuro disabled:opacity-50"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={() => void invia()}
            disabled={inviando || caricandoFile}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-inchiostro px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
          >
            {inviando ? (
              <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <SendIcon className="h-3.5 w-3.5" />
            )}
            {inviando ? "Invio…" : "Invia"}
          </button>
        </div>
      }
    >
      {errore && (
        <p
          role="alert"
          className="mb-3 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
        >
          {errore}
        </p>
      )}

      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-caldo-testo">
            Da
          </span>
          <select
            value={casellaId}
            onChange={(e) => setCasellaId(e.target.value)}
            className="w-full cursor-pointer rounded-control border border-crema-contorno bg-white px-3 py-2 text-sm text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
          >
            <option value="">Seleziona casella…</option>
            {caselle
              .filter((c) => c.abilitata)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.etichetta} · {c.indirizzo}
                </option>
              ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-caldo-testo">
            A
          </span>
          <input
            type="email"
            value={destinatario}
            onChange={(e) => setDestinatario(e.target.value)}
            placeholder="cliente@azienda.it"
            className="w-full rounded-control border border-crema-contorno bg-white px-3 py-2 text-sm text-inchiostro placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-caldo-testo">
            Oggetto
          </span>
          <input
            type="text"
            value={oggettoMsg}
            onChange={(e) => setOggettoMsg(e.target.value)}
            className="w-full rounded-control border border-crema-contorno bg-white px-3 py-2 text-sm text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-caldo-testo">
            Messaggio
          </span>
          <textarea
            rows={8}
            value={messaggio}
            onChange={(e) => setMessaggio(e.target.value)}
            className="w-full resize-y rounded-control border border-crema-contorno bg-white px-3 py-2 text-sm leading-relaxed text-inchiostro placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
            placeholder="Scrivi la tua email…"
          />
        </label>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-crema-contorno bg-white px-3 py-1.5 text-xs font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro">
              <PaperclipIcon className="h-3.5 w-3.5" />
              {caricandoFile ? "Caricamento…" : "Allega file"}
              <input
                type="file"
                multiple
                className="hidden"
                disabled={caricandoFile}
                onChange={(e) => {
                  void caricaFile(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            {allegati.length > 0 && (
              <span className="text-[11px] text-caldo-testo">
                {allegati.length} allegat{allegati.length === 1 ? "o" : "i"}
              </span>
            )}
          </div>
          {allegati.length > 0 && (
            <ul className="mt-2 space-y-1">
              {allegati.map((al) => (
                <li
                  key={al.id}
                  className="flex items-center gap-2 rounded-control border border-crema-contorno bg-white px-2.5 py-1.5 text-xs text-inchiostro"
                >
                  <PaperclipIcon className="h-3 w-3 shrink-0 text-caldo-testo" />
                  <span className="min-w-0 flex-1 truncate">{al.nome_originale}</span>
                  <span className="text-[10px] text-caldo-testo">
                    {Math.max(1, Math.round(al.dimensione / 1024))} KB
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAllegati((prev) => prev.filter((x) => x.id !== al.id))
                    }
                    aria-label={`Rimuovi ${al.nome_originale}`}
                    className="cursor-pointer rounded-full p-0.5 text-caldo-testo hover:bg-crema-scuro hover:text-inchiostro"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {rispondiA && (
          <label className="flex cursor-pointer items-center gap-2 text-xs text-caldo-testo">
            <input
              type="checkbox"
              checked={segnaGestita}
              onChange={(e) => setSegnaGestita(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-inchiostro"
            />
            Segna l&apos;email originale come gestita dopo l&apos;invio
          </label>
        )}
      </div>
    </Modal>
  );
}
