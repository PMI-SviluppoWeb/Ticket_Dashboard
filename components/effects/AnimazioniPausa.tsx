"use client";

import { useEffect } from "react";

// Ferma le animazioni ambientali (i blob dell'aurora) quando la pagina non è
// visibile o la finestra non è a fuoco. Le card usano `backdrop-filter`: finché
// il fondo animato si muove, ogni card ricalcola la sfocatura a ogni frame.
// Fermarlo quando nessuno guarda evita lavoro continuo con l'app in secondo
// piano (in Electron il rendering è comunque sospeso, ma così vale anche nel
// browser e a finestra visibile ma non a fuoco).
export default function AnimazioniPausa() {
  useEffect(() => {
    const root = document.documentElement;

    const aggiorna = () => {
      root.classList.toggle("app-motion-paused", document.hidden || !document.hasFocus());
    };

    aggiorna();
    document.addEventListener("visibilitychange", aggiorna);
    window.addEventListener("focus", aggiorna);
    window.addEventListener("blur", aggiorna);

    return () => {
      document.removeEventListener("visibilitychange", aggiorna);
      window.removeEventListener("focus", aggiorna);
      window.removeEventListener("blur", aggiorna);
      root.classList.remove("app-motion-paused");
    };
  }, []);

  return null;
}
