"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "@/components/icons";

type ModalSize = "sm" | "md" | "lg" | "xl";

const SIZES: Record<ModalSize, string> = {
  sm: "max-w-md",
  md: "max-w-xl",
  lg: "max-w-3xl",
  xl: "max-w-5xl",
};

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  /** Titolo accessibile e visibile nell'intestazione. */
  title: string;
  /** Riga piccola sopra il titolo (facoltativa, solo se nomina un gruppo reale). */
  eyebrow?: string;
  /** Icona mostrata nel riquadro lime accanto al titolo. */
  icon?: ReactNode;
  children: ReactNode;
  /** Azioni in fondo, su una barra separata. */
  footer?: ReactNode;
  size?: ModalSize;
  className?: string;
}

// Modale condiviso dell'applicazione.
//
// Prima ogni overlay era ricostruito a mano (velo, card, Escape, focus), con
// piccole differenze fra una pagina e l'altra. Questo è il punto unico:
// - renderizzato in un PORTAL sul body, così non eredita il `transform` di
//   `main > *` (che crea un containing block e rompeva `position: fixed`);
// - chiusura con Escape, clic sul velo e pulsante dedicato;
// - focus portato dentro e restituito al trigger alla chiusura, Tab contenuto;
// - superficie di vetro coerente con il resto dell'interfaccia.
export default function Modal({
  open,
  onClose,
  title,
  eyebrow,
  icon,
  children,
  footer,
  size = "lg",
  className = "",
}: ModalProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;

    previousFocus.current =
      typeof document !== "undefined" ? (document.activeElement as HTMLElement) : null;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;

      // Focus trap semplice: il Tab resta dentro la card finché è aperta.
      const card = cardRef.current;
      if (!card) return;
      const nodes = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (node) => node.offsetParent !== null
      );
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    const raf = requestAnimationFrame(() => cardRef.current?.focus());

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      cancelAnimationFrame(raf);
      previousFocus.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="anim-velo fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-inchiostro/40 px-3 py-4 backdrop-blur-sm sm:px-4 sm:py-12"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`anim-dialog relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-card border border-white/70 bg-white/95 shadow-glass ring-1 ring-white/60 backdrop-blur-2xl focus:outline-none sm:max-h-[88dvh] ${SIZES[size]} ${className}`}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-crema-bordo/80 px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-start gap-3">
            {icon && (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-lime text-lime-testo shadow-[0_8px_20px_-10px_rgba(180,224,60,0.9)]">
                {icon}
              </span>
            )}
            <div className="min-w-0">
              {eyebrow && (
                <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-caldo-testo">
                  {eyebrow}
                </p>
              )}
              <h2 className="truncate font-display text-lg font-semibold tracking-tight text-inchiostro sm:text-xl">
                {title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-crema-contorno bg-white/70 text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-inchiostro"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
          {children}
        </div>

        {footer && (
          <footer className="shrink-0 border-t border-crema-bordo/80 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body
  );
}
