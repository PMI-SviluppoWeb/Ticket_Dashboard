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
import { usePolling } from "@/lib/usePolling";
import {
  getDesktopBridge,
  notificheDaMostrare,
  type NotificaDesktop,
} from "@/lib/desktop-bridge";
import { useOperatore } from "@/lib/operatore-client";

export interface Notifica extends NotificaDesktop {
  tipo: string;
  data_creazione: string;
  destinatario_id: string | null;
  categoria: string | null;
  mittente_id: string | null;
  mittente_nome: string | null;
  thread_id: string | null;
}

interface ContestoNotifiche {
  notifications: Notifica[];
  count: number;
  loading: boolean;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: (opts?: { categoria?: string; ticket_id?: string }) => Promise<void>;
}

const Contesto = createContext<ContestoNotifiche | null>(null);

// Un solo polling per campanella, badge della sidebar e pagina Notifiche.
// Il feed della campanella è quello "ricevuto" (niente messaggi inviati), così
// il badge non cresce quando si scrive. I toast desktop nascono da qui.
export function NotificheProvider({ children }: { children: ReactNode }) {
  const { operatore } = useOperatore();
  const operatoreId = operatore?.id ?? null;
  const desktopAttivo = Boolean(getDesktopBridge());

  const [notifications, setNotifications] = useState<Notifica[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const visteRef = useRef<Set<string> | null>(null);
  const seqRef = useRef(0);

  const fetchData = useCallback(async () => {
    const seq = ++seqRef.current;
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
    return () => {
      getDesktopBridge()?.setBadge?.(0);
    };
  }, []);

  usePolling(fetchData, 30000, true, desktopAttivo);

  const markRead = useCallback(async (id: string) => {
    const eraLetta = notifications.find((n) => n.id === id)?.letta;
    await fetch(`/api/notifications/${id}`, { method: "PATCH" }).catch(() => {});
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, letta: true } : n))
    );
    if (!eraLetta) setCount((prev) => Math.max(0, prev - 1));
  }, [notifications]);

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
        loading,
        refresh: fetchData,
        markRead,
        markAllRead,
      }}
    >
      {children}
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
