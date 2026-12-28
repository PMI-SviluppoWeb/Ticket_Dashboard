"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { BellIcon, CheckCircleIcon, HeadsetIcon, MessageIcon, TicketIcon } from "@/components/icons";
import { useNotifiche, type Notifica } from "@/components/NotificheProvider";

// Campanella dell'header: la UI è solo una vista sul NotificheProvider, che
// gestisce polling, badge desktop e toast. Così sidebar, campanella e pagina
// /notifiche condividono lo stesso stato.
export default function NotificationBell({ compatta = false }: { compatta?: boolean }) {
  const { notifications, count, loading, refresh, markRead, markAllRead } =
    useNotifiche();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number; width: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  // Il pannello è montato in un portal sul body con posizione fixed: nelle
  // card con backdrop-filter (es. cockpit della dashboard) un pannello
  // assoluto resterebbe intrappolato nello stacking context del contenitore.
  const aggiornaPosizione = useCallback(() => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const larghezza = Math.min(320, window.innerWidth - 16);
    setPos({
      top: rect.bottom + 8,
      right: Math.max(8, window.innerWidth - rect.right),
      width: larghezza,
    });
  }, []);

  // Apertura: aggiornamento immediato, senza spinner se l'elenco c'è già.
  useEffect(() => {
    if (!open) return;
    void refresh();
  }, [open, refresh]);

  // Posizionamento ancorato alla campanella; si aggiorna su resize e scroll
  // (anche dello scroll interno di `main`, che non fa bubbling).
  useEffect(() => {
    if (!open) return;
    aggiornaPosizione();
    window.addEventListener("resize", aggiornaPosizione);
    window.addEventListener("scroll", aggiornaPosizione, true);
    return () => {
      window.removeEventListener("resize", aggiornaPosizione);
      window.removeEventListener("scroll", aggiornaPosizione, true);
    };
  }, [open, aggiornaPosizione]);

  // Chiusura cliccando fuori o con Escape.
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target as Node) &&
        btnRef.current &&
        !btnRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const formatTime = (d: string) => {
    const date = new Date(d);
    if (isNaN(date.getTime())) return d;
    const now = new Date();
    const diffMin = Math.floor((now.getTime() - date.getTime()) / 60000);
    if (diffMin < 1) return "Adesso";
    if (diffMin < 60) return `${diffMin}m fa`;
    const diffOre = Math.floor(diffMin / 60);
    if (diffOre < 24) return `${diffOre}h fa`;
    return `${Math.floor(diffOre / 24)}g fa`;
  };

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="true"
        className={`relative grid cursor-pointer place-items-center rounded-full bg-white text-inchiostro duration-200 ${
          compatta
            ? "h-9 w-9 border border-crema-contorno shadow-sm hover:bg-crema-scuro"
            : "h-11 w-11 shadow-soft ring-1 ring-crema-contorno hover:bg-lime"
        }`}
        title="Notifiche"
        aria-label={count > 0 ? `Notifiche, ${count} non lette` : "Notifiche"}
      >
        <BellIcon className={compatta ? "h-4 w-4" : "h-5 w-5"} />
        {count > 0 && (
          <span
            className={`tabular absolute flex items-center justify-center rounded-full bg-inchiostro px-1 font-bold text-white ${
              compatta
                ? "-right-0.5 -top-0.5 h-3.5 min-w-3.5 text-[9px]"
                : "-right-0.5 -top-0.5 h-4 min-w-4 text-[10px]"
            }`}
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open &&
        pos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              position: "fixed",
              top: pos.top,
              right: pos.right,
              width: pos.width,
              maxHeight: `calc(100dvh - ${pos.top + 8}px)`,
            }}
            className="z-[110] flex flex-col overflow-hidden rounded-panel border border-crema-contorno bg-white shadow-lg"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-crema-bordo px-4 py-3">
              <h3 className="text-sm font-semibold text-inchiostro">Notifiche</h3>
              {count > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="cursor-pointer text-xs font-medium text-caldo-testo transition-colors duration-200 hover:text-inchiostro hover:underline"
                >
                  Segna tutte come lette
                </button>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {loading && notifications.length === 0 ? (
                <div className="py-8 text-center text-sm text-caldo-testo">Caricamento…</div>
              ) : notifications.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <p className="text-sm font-medium text-inchiostro">Nessuna notifica</p>
                  <p className="mt-1 text-xs text-caldo-testo">
                    Qui arrivano aggiornamenti, menzioni e messaggi.
                  </p>
                </div>
              ) : (
                notifications.map((n) => (
                  <RigaNotifica
                    key={n.id}
                    n={n}
                    formatTime={formatTime}
                    onRead={() => void markRead(n.id)}
                    onNavigate={() => setOpen(false)}
                  />
                ))
              )}
            </div>

            <Link
              href="/notifiche"
              onClick={() => setOpen(false)}
              className="block shrink-0 border-t border-crema-bordo bg-crema-scuro/50 px-4 py-2.5 text-center text-xs font-semibold text-inchiostro hover:bg-crema-scuro"
            >
              Apri il centro notifiche
            </Link>
          </div>,
          document.body
        )}
    </div>
  );
}

function RigaNotifica({
  n,
  formatTime,
  onRead,
  onNavigate,
}: {
  n: Notifica;
  formatTime: (d: string) => string;
  onRead: () => void;
  onNavigate: () => void;
}) {
  const messaggio = n.categoria === "messaggio";
  const menzione = n.categoria === "menzione";
  const richiesta = n.categoria === "richiesta_contatto";
  const Icona = messaggio
    ? MessageIcon
    : menzione
      ? BellIcon
      : richiesta
        ? HeadsetIcon
        : TicketIcon;
  const link = messaggio && n.thread_id
    ? `/notifiche?thread=${encodeURIComponent(n.thread_id)}`
    : richiesta
      ? "/richieste-contatto"
      : n.ticket_id
        ? `/tickets/${n.ticket_id}`
        : null;

  return (
    <div
      className={`flex items-start gap-3 border-b border-crema-bordo px-4 py-3 transition-colors duration-200 hover:bg-crema-scuro ${
        !n.letta ? "bg-crema-scuro/60" : ""
      }`}
    >
      <div
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
          messaggio
            ? "border-stato-info-bordo bg-stato-info-bg text-stato-info-testo"
            : menzione
              ? "border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo"
              : richiesta
                ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
                : "border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo"
        }`}
      >
        <Icona className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p
            className={`text-sm text-inchiostro ${
              !n.letta ? "font-semibold" : "font-medium"
            }`}
          >
            {n.titolo}
          </p>
          {!n.letta && (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-inchiostro"
              aria-label="Non letta"
            />
          )}
        </div>
        <p className="mt-0.5 line-clamp-2 text-xs text-caldo-testo">{n.messaggio}</p>
        <div className="mt-1 flex items-center gap-2">
          <span className="tabular text-[10px] text-caldo-testo/80">
            {formatTime(n.data_creazione)}
          </span>
          {link && (
            <Link
              href={link}
              onClick={onNavigate}
              className="text-[10px] font-medium text-inchiostro underline-offset-2 hover:underline"
            >
              {messaggio ? "Apri conversazione" : richiesta ? "Vedi richiesta" : "Vedi ticket"}
            </Link>
          )}
        </div>
      </div>
      {!n.letta && (
        <button
          type="button"
          onClick={onRead}
          className="mt-1 shrink-0 cursor-pointer rounded p-0.5 text-caldo-testo/60 transition-colors duration-200 hover:text-inchiostro"
          title="Segna come letta"
          aria-label="Segna come letta"
        >
          <CheckCircleIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
