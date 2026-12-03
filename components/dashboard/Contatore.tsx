"use client";

import { useEffect, useRef, useState } from "react";

interface ContatoreProps {
  valore: number;
  durata?: number;
  className?: string;
}

// Numero che sale da 0 al valore con easing, una sola volta al mount e poi a
// ogni cambio reale. Rispetta `prefers-reduced-motion` (mostra subito il valore)
// e formatta in italiano. Serve per i KPI dell'hero: un numero che "arriva"
// comunica movimento senza distrarre, a differenza di un contatore continuo.
export default function Contatore({ valore, durata = 900, className = "" }: ContatoreProps) {
  const [display, setDisplay] = useState(0);
  const precedente = useRef(0);

  useEffect(() => {
    const target = Number.isFinite(valore) ? valore : 0;

    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      precedente.current = target;
      setDisplay(target);
      return;
    }

    const from = precedente.current;
    if (from === target) {
      setDisplay(target);
      return;
    }

    let raf = 0;
    const inizio = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - inizio) / durata);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (target - from) * eased));
      if (p < 1) {
        raf = requestAnimationFrame(step);
      } else {
        precedente.current = target;
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [valore, durata]);

  return <span className={className}>{display.toLocaleString("it-IT")}</span>;
}
