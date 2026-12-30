"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePolling } from "@/lib/usePolling";
import {
  getDesktopBridge,
  notificheDaMostrare,
  type NotificaDesktop,
} from "@/lib/desktop-bridge";
import { useOperatore } from "@/lib/operatore-client";
import { BellIcon, HeadsetIcon, MessageIcon, TicketIcon, UserIcon, XIcon } from "@/components/icons";

export interface Notifica extends NotificaDesktop {
  tipo: string;
  data_creazione: string;
  destinatario_id: string | null;
  categoria: string | null;
  mittente_id: string | null;
  mittente_nome: string | null;
  thread_id: string | null;
  email_inbox_id?: string | null;
  richiesta_contatto_id?: string | null;
}

interface ContestoNotifiche {
  notifications: Notifica[];
  count: number;
  // Ticket nuovi non ancora presi in carico: pallino sull'icona Dashboard.
  nuoviTicket: number;
  loading: boolean;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: (opts?: { categoria?: string; ticket_id?: string }) => Promise<void>;
}

const Contesto = createContext<ContestoNotifiche | null>(null);

function faviconConBadge(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#171717"/><rect x="18" y="18" width="28" height="28" rx="7" fill="#C8F25A"/><circle cx="50" cy="14" r="12" fill="#E5484D" stroke="#ffffff" stroke-width="3"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// Un solo polling per campanella, badge della sidebar e pagina Notifiche.
// Il feed della campanella è quello "ricevuto" (niente messaggi inviati), così
// il badge non cresce quando si scrive. I toast desktop e in-app nascono da qui.
export function NotificheProvider({ children }: { children: ReactNode }) {
  const { operatore } = useOperatore();
  const router = useRouter();
  const pathname = usePathname();
  const operatoreId = operatore?.id ?? null;

  const [notifications, setNotifications] = useState<Notifica[]>([]);
  const [count, setCount] = useState(0);
  const [nuoviTicket, setNuoviTicket] = useState(0);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<Notifica[]>([]);

  const visteRef = useRef<Set<string> | null>(null);
  const seqRef = useRef(0);
  const timersRef = useRef<Map<string, number>>(new Map());
  const titoloBaseRef = useRef<string | null>(null);
  const iconaOriginaleRef = useRef<{ href: string; type: string } | null>(null);

  const removeToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const fetchData = useCallback(async () => {
    const seq = ++seqRef.current;
    // Conteggio leggero e indipendente dal feed notifiche: un errore qui non
    // deve fermare campanella, toast o pagina Notifiche.
    fetch("/api/dashboard/badge", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { nuovi?: number } | null) => {
        if (data && typeof data.nuovi === "number") setNuoviTicket(data.nuovi);
      })
      .catch(() => {
        /* il pallino resta al valore precedente */
      });
    try {
      const res = await fetch("/api/notifications");
      if (!res.ok) return;
      const data = (await res.json()) as {
        notifications: Notifica[];
        count: number;
      };
      if (seq !== seqRef.current) return;

      setNotifications(data.notifications);
      setCount(data.count);

      const desktop = getDesktopBridge();
      if (!visteRef.current) {
        // Primo caricamento: niente toast per le notifiche già presenti.
        visteRef.current = new Set(data.notifications.map((n) => n.id));
        desktop?.setBadge?.(data.count);
        return;
      }

      const esito = notificheDaMostrare(visteRef.current, data.notifications);
      visteRef.current = esito.viste;
      desktop?.setBadge?.(data.count);

      // Nessun toast per i messaggi/comunicati scritti da te.
      const daMostrare = (esito.daMostrare as Notifica[]).filter(
        (n) => !n.mittente_id || n.mittente_id !== operatoreId
      );
      if (daMostrare.length === 0) return;

      const nuoviToast = daMostrare.slice(0, 5);
      setToasts((prev) => {
        const ids = new Set(prev.map((n) => n.id));
        return [...prev, ...nuoviToast.filter((n) => !ids.has(n.id))].slice(-5);
      });
      for (const n of nuoviToast) {
        if (timersRef.current.has(n.id)) continue;
        const timer = window.setTimeout(() => {
          timersRef.current.delete(n.id);
          setToasts((prev) => prev.filter((x) => x.id !== n.id));
        }, 12000);
        timersRef.current.set(n.id, timer);
      }

      if (daMostrare.length === 1) {
        const n = daMostrare[0];
        desktop?.notify?.({
          titolo: n.titolo,
          messaggio: n.messaggio,
          ticketId: n.ticket_id,
        });
      } else {
        desktop?.notify?.({
          titolo: `${daMostrare.length} nuove notifiche`,
          messaggio: "Apri Ticket Dashboard per vederle",
        });
      }
    } catch {
      // Il polling non deve mai disturbare la UI.
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [operatoreId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // Logout/smontaggio: il badge sulla taskbar non deve restare appeso.
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      getDesktopBridge()?.setBadge?.(0);
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  // Titolo della scheda: pallino e conteggio finché ci sono notifiche da leggere.
  useEffect(() => {
    if (titoloBaseRef.current === null) {
      titoloBaseRef.current = document.title.replace(/^●\s*(\(\d+\)\s*)?/, "");
    }
    document.title =
      count > 0 ? `● (${count}) ${titoloBaseRef.current}` : titoloBaseRef.current;
  }, [count, pathname]);

  // Favicon della scheda: pallino rosso quando ci sono notifiche non lette.
  useEffect(() => {
    let link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    if (count > 0) {
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        link.dataset.notificheBadge = "creata";
        document.head.appendChild(link);
      } else if (!link.dataset.notificheBadge) {
        iconaOriginaleRef.current = {
          href: link.getAttribute("href") ?? "",
          type: link.getAttribute("type") ?? "",
        };
        link.dataset.notificheBadge = "badge";
      }
      link.type = "image/svg+xml";
      link.href = faviconConBadge();
    } else if (link?.dataset.notificheBadge) {
      if (link.dataset.notificheBadge === "creata") {
        link.remove();
      } else if (iconaOriginaleRef.current) {
        link.href = iconaOriginaleRef.current.href;
        if (iconaOriginaleRef.current.type) {
          link.type = iconaOriginaleRef.current.type;
        } else {
          link.removeAttribute("type");
        }
        delete link.dataset.notificheBadge;
      }
    }
  }, [count, pathname]);

  useEffect(() => {
    return () => {
      if (titoloBaseRef.current !== null) document.title = titoloBaseRef.current;
      const link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
      if (link?.dataset.notificheBadge === "creata") link.remove();
    };
  }, []);

  // Anche a scheda in background: il pallino e il pop-up devono comparire
  // mentre l'utente sta guardando un'altra scheda del browser.
  usePolling(fetchData, 30000, true, true);

  const markRead = useCallback(async (id: string) => {
    const eraLetta = notifications.find((n) => n.id === id)?.letta;
    await fetch(`/api/notifications/${id}`, { method: "PATCH" }).catch(() => {});
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, letta: true } : n))
    );
    if (!eraLetta) setCount((prev) => Math.max(0, prev - 1));
  }, [notifications]);

  const apriToast = useCallback(
    async (n: Notifica) => {
      removeToast(n.id);
      if (!n.letta) await markRead(n.id);
      if (n.categoria === "messaggio" && n.thread_id) {
        router.push(`/notifiche?thread=${encodeURIComponent(n.thread_id)}`);
      } else if (n.richiesta_contatto_id || n.categoria === "richiesta_contatto") {
        router.push("/richieste-contatto");
      } else if (n.email_inbox_id) {
        router.push(`/notifiche?email=${encodeURIComponent(n.email_inbox_id)}`);
      } else if (n.ticket_id) {
        router.push(`/tickets/${n.ticket_id}`);
      } else {
        router.push("/notifiche");
      }
    },
    [markRead, removeToast, router]
  );

  const markAllRead = useCallback(
    async (opts?: { categoria?: string; ticket_id?: string }) => {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts ?? {}),
      }).catch(() => {});
      setNotifications((prev) => prev.map((n) => ({ ...n, letta: true })));
      setCount(0);
      // Riallinea il conteggio reale (ad esempio con un filtro per categoria).
      void fetchData();
    },
    [fetchData]
  );

  return (
    <Contesto.Provider
      value={{
        notifications,
        count,
        nuoviTicket,
        loading,
        refresh: fetchData,
        markRead,
        markAllRead,
      }}
    >
      {children}
      <div
        className="pointer-events-none fixed right-4 top-4 z-[150] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 print:hidden"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((n) => {
          const Icona =
            n.categoria === "messaggio"
              ? MessageIcon
              : n.categoria === "menzione"
                ? UserIcon
                : n.categoria === "ticket"
                  ? TicketIcon
                  : n.categoria === "richiesta_contatto"
                    ? HeadsetIcon
                    : BellIcon;
          return (
            <div
              key={n.id}
              role="status"
              className="pointer-events-auto flex w-full items-start gap-2.5 rounded-card border border-white/80 bg-white/95 p-3 text-left shadow-glass ring-1 ring-inchiostro/10 backdrop-blur-xl"
            >
              <button
                type="button"
                onClick={() => void apriToast(n)}
                className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left"
              >
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
                  <Icona className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-inchiostro">
                    {n.titolo}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-[11px] leading-snug text-caldo-testo">
                    {n.messaggio}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label="Chiudi notifica"
                onClick={() => removeToast(n.id)}
                className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro"
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </Contesto.Provider>
  );
}

export function useNotifiche(): ContestoNotifiche {
  const ctx = useContext(Contesto);
  if (!ctx) {
    throw new Error("useNotifiche va usato dentro <NotificheProvider>.");
  }
  return ctx;
}
