"use client";

import { useEffect } from "react";

// Spotlight morbido che segue il puntatore DENTRO le card (vetro).
// Elegante e leggero: un solo listener throttlato con requestAnimationFrame,
// niente librerie. Disattivato su touch e con prefers-reduced-motion.
const SELETTORE = "main .rounded-card, main .rounded-panel";

export default function CardSpotlight() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let corrente: HTMLElement | null = null;
    let frame = 0;
    let ultimo: PointerEvent | null = null;

    const pulisci = () => {
      if (!corrente) return;
      corrente.classList.remove("spotlight");
      corrente.style.removeProperty("--mx");
      corrente.style.removeProperty("--my");
      corrente = null;
    };

    const applica = () => {
      frame = 0;
      if (!ultimo) return;
      const target = ultimo.target;
      const el =
        target instanceof Element ? target.closest<HTMLElement>(SELETTORE) : null;

      if (!el) {
        pulisci();
        return;
      }
      if (el !== corrente) {
        pulisci();
        corrente = el;
        el.classList.add("spotlight");
      }
      const rect = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${ultimo.clientX - rect.left}px`);
      el.style.setProperty("--my", `${ultimo.clientY - rect.top}px`);
    };

    const onMove = (event: PointerEvent) => {
      ultimo = event;
      if (!frame) frame = requestAnimationFrame(applica);
    };

    const onLeave = () => {
      ultimo = null;
      pulisci();
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);

    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
      if (frame) cancelAnimationFrame(frame);
      pulisci();
    };
  }, []);

  return null;
}
