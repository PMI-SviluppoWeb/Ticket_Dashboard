// Ponte verso il client Electron. Nel browser `window.ticketDesktop` non
// esiste: tutte le funzioni restano innocue e l'app web continua a funzionare.
//
// La logica pura sta qui e non nel componente: cosi' il calcolo delle notifiche
// "nuove" e' testabile senza DOM.

export interface DesktopNotificationPayload {
  titolo: string;
  messaggio: string;
  ticketId?: string | null;
}

export interface DesktopBridge {
  notify?: (payload: DesktopNotificationPayload) => void;
  setBadge?: (count: number) => void;
}

export interface NotificaDesktop {
  id: string;
  titolo: string;
  messaggio: string;
  ticket_id: string | null;
  letta: boolean;
}

export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { ticketDesktop?: DesktopBridge }).ticketDesktop ?? null;
}

// Confronta l'elenco precedente con quello appena letto:
// - al primo caricamento (precedenti === null) non si notifica nulla, altrimenti
//   l'apertura dell'app "suonerebbe" tutte le notifiche vecchie;
// - si notificano solo le notifiche nuove e non ancora lette;
// - gli id gia' visti restano in memoria per non duplicare il toast se una
//   notifica rientra nell'elenco (l'API restituisce le ultime 50).
export function notificheDaMostrare(
  precedenti: ReadonlySet<string> | null,
  attuali: readonly NotificaDesktop[]
): { daMostrare: NotificaDesktop[]; viste: Set<string> } {
  const viste = new Set(attuali.map((n) => n.id));
  if (precedenti === null) return { daMostrare: [], viste };

  const daMostrare = attuali.filter((n) => !n.letta && !precedenti.has(n.id));
  precedenti.forEach((id) => viste.add(id));

  return { daMostrare, viste };
}
