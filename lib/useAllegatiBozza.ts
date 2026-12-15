"use client";

import { useCallback, useState } from "react";
import {
  caricaAllegato,
  eliminaAllegato,
  fileDaClipboard,
  type AllegatoCaricato,
} from "@/lib/allegati-client";

// Bozza di allegati per composer (email/nota interna): i file vengono caricati
// subito come temporanei e collegati al messaggio/email solo al salvataggio.
export function useAllegatiBozza() {
  const [allegati, setAllegati] = useState<AllegatoCaricato[]>([]);
  const [caricando, setCaricando] = useState(false);
  const [errore, setErrore] = useState("");

  const aggiungiFile = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    setCaricando(true);
    setErrore("");
    try {
      for (const file of files) {
        const caricato = await caricaAllegato(file);
        setAllegati((prev) => [...prev, caricato]);
      }
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di caricamento.");
    } finally {
      setCaricando(false);
    }
  }, []);

  const rimuovi = useCallback((id: string) => {
    setAllegati((prev) => prev.filter((a) => a.id !== id));
    void eliminaAllegato(id).catch(() => {});
  }, []);

  const svuota = useCallback(() => {
    setAllegati([]);
    setErrore("");
  }, []);

  const incolla = useCallback(
    (data: DataTransfer | null): boolean => {
      const files = fileDaClipboard(data, true);
      if (files.length === 0) return false;
      void aggiungiFile(files);
      return true;
    },
    [aggiungiFile]
  );

  return { allegati, caricando, errore, aggiungiFile, rimuovi, svuota, incolla };
}
