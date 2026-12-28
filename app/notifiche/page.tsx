"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import AreaTabs from "@/components/AreaTabs";
import { useOperatore } from "@/lib/operatore-client";
import type { TicketUrgenteDashboard } from "@/lib/types";
import { useNotifiche, type Notifica } from "@/components/NotificheProvider";
import TicketUrgentiBanner from "@/components/dashboard/TicketUrgentiBanner";
import InboxDettaglio, {
  type AzioneInbox,
  type DettaglioInbox,
  type RigaInboxDettaglio,
} from "@/components/InboxDettaglio";
import {
  BellIcon,
  ChevronLeftIcon,
  HeadsetIcon,
  LoaderIcon,
  MessageIcon,
  PlusIcon,
  RefreshIcon,
  SendIcon,
  TicketIcon,
  UserIcon,
  XIcon,
} from "@/components/icons";

type Filtro = "tutte" | "non_lette";
type ScopeTicket = "nuovi" | "assegnati" | "team";

const SCOPES_TICKET: { valore: ScopeTicket; etichetta: string }[] = [
  { valore: "nuovi", etichetta: "Nuovi" },
  { valore: "assegnati", etichetta: "Assegnati" },
  { valore: "team", etichetta: "Team" },
];
type VistaChat = "lista" | "thread" | "nuova";

interface Conteggi {
  totale: number;
  sistema: number;
  ticket: number;
  menzione: number;
  messaggio: number;
  richiesta_contatto: number;
}

interface ThreadChat {
  id: string;
  titolo: string;
  ultimo_messaggio: string;
  ultimo_mittente_nome: string | null;
  data_ultimo: string;
  non_letti: number;
  controparte_nome: string | null;
  broadcast: boolean;
}

interface Panorama {
  conteggi: Conteggi;
  notifiche: Notifica[];
  menzioni: Notifica[];
  ticket: Notifica[];
  ticket_urgenti: TicketUrgenteDashboard[];
  chat: ThreadChat[];
}

interface Operatore {
  id: string;
  nome: string;
  email: string;
  ruolo: string;
}

const CONTEGGI_ZERO: Conteggi = {
  totale: 0,
  sistema: 0,
  ticket: 0,
  menzione: 0,
  messaggio: 0,
  richiesta_contatto: 0,
};

const PAGE = 100;

function quando(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function scorriA(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export default function NotifichePage() {
  const router = useRouter();
  const { operatore } = useOperatore();
  const {
    markRead,
    markAllRead,
    refresh: refreshProvider,
  } = useNotifiche();

  const [filtro, setFiltro] = useState<Filtro>("tutte");
  const [ticketScope, setTicketScope] = useState<ScopeTicket>("assegnati");
  const [conteggi, setConteggi] = useState<Conteggi>(CONTEGGI_ZERO);
  const [notifiche, setNotifiche] = useState<Notifica[]>([]);
  const [menzioni, setMenzioni] = useState<Notifica[]>([]);
  const [ticketNotifiche, setTicketNotifiche] = useState<Notifica[]>([]);
  const [ticketUrgenti, setTicketUrgenti] = useState<TicketUrgenteDashboard[]>([]);
  const [chat, setChat] = useState<ThreadChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingAltre, setLoadingAltre] = useState(false);

  const [vistaChat, setVistaChat] = useState<VistaChat>("lista");
  const [threadId, setThreadId] = useState<string | null>(null);
  const [thread, setThread] = useState<Notifica[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [risposta, setRisposta] = useState("");
  const [invioRisposta, setInvioRisposta] = useState(false);
  const [nuovaChat, setNuovaChat] = useState({ destinatario_id: "", messaggio: "" });
  const [invioNuova, setInvioNuova] = useState(false);
  const [operatori, setOperatori] = useState<Operatore[]>([]);

  // Dettaglio email aperto da una notifica di triage: riusa il modale della
  // Posta in arrivo (corpo, thread, allegati e azioni crea/aggancia/ignora).
  const [emailModal, setEmailModal] = useState<{
    id: string;
    riga: RigaInboxDettaglio | null;
    dettaglio: DettaglioInbox | null;
    caricando: boolean;
    errore: string;
    busy: boolean;
  } | null>(null);

  const isAdmin = operatore?.ruolo === "admin";

  const caricaPanorama = useCallback(async () => {
    setLoading(true);
    setErrore("");
    try {
      const res = await fetch(
        `/api/notifications/panoramica?filtro=${filtro}&ticket_scope=${ticketScope}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as Partial<Panorama> & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento.");
      setConteggi(data.conteggi ?? CONTEGGI_ZERO);
      setNotifiche(data.notifiche ?? []);
      setMenzioni(data.menzioni ?? []);
      setTicketNotifiche(data.ticket ?? []);
      setTicketUrgenti(data.ticket_urgenti ?? []);
      setChat(data.chat ?? []);
      setOffset((data.notifiche ?? []).length);
      setHasMore((data.notifiche ?? []).length >= PAGE);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento.");
    } finally {
      setLoading(false);
    }
  }, [filtro, ticketScope]);

  useEffect(() => {
    void caricaPanorama();
  }, [caricaPanorama]);

  useEffect(() => {
    let vivo = true;
    fetch("/api/operatori", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { operatori?: Operatore[] } | null) => {
        if (vivo && data) setOperatori(data.operatori ?? []);
      })
      .catch(() => {
        // Il composer mostra solo i destinatari disponibili.
      });
    return () => {
      vivo = false;
    };
  }, []);

  const caricaAltre = useCallback(async () => {
    if (loadingAltre || !hasMore) return;
    setLoadingAltre(true);
    setErrore("");
    try {
      const params = new URLSearchParams({
        limit: String(PAGE),
        offset: String(offset),
        solo_non_lette: String(filtro === "non_lette"),
      });
      const res = await fetch(`/api/notifications?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        notifications?: Notifica[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento.");
      const arrivate = data.notifications ?? [];
      setNotifiche((prev) => {
        const ids = new Set(prev.map((n) => n.id));
        return [...prev, ...arrivate.filter((n) => !ids.has(n.id))];
      });
      setOffset((prev) => prev + arrivate.length);
      setHasMore(arrivate.length >= PAGE);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento.");
    } finally {
      setLoadingAltre(false);
    }
  }, [filtro, hasMore, loadingAltre, offset]);

  const apriThread = useCallback(
    async (id: string) => {
      setVistaChat("thread");
      setThreadId(id);
      setThreadLoading(true);
      setRisposta("");
      setErrore("");
      try {
        const res = await fetch(`/api/messaggi/${encodeURIComponent(id)}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as { messaggi?: Notifica[]; error?: string };
        if (!res.ok) throw new Error(data.error ?? "Conversazione non trovata.");
        setThread(data.messaggi ?? []);
        await refreshProvider();
        await caricaPanorama();
      } catch (err) {
        setThread([]);
        setVistaChat("lista");
        setThreadId(null);
        setErrore(err instanceof Error ? err.message : "Errore nel caricamento.");
      } finally {
        setThreadLoading(false);
      }
    },
    [caricaPanorama, refreshProvider]
  );

  const apriEmail = useCallback(async (id: string) => {
    setEmailModal({
      id,
      riga: null,
      dettaglio: null,
      caricando: true,
      errore: "",
      busy: false,
    });
    try {
      const res = await fetch(`/api/inbox/${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { email?: DettaglioInbox; error?: string };
      if (!res.ok || !data.email) {
        throw new Error(data.error ?? "Errore nel caricamento dell'email.");
      }
      setEmailModal({
        id,
        riga: data.email,
        dettaglio: data.email,
        caricando: false,
        errore: "",
        busy: false,
      });
    } catch (err) {
      setEmailModal({
        id,
        riga: null,
        dettaglio: null,
        caricando: false,
        errore: err instanceof Error ? err.message : "Errore nel caricamento dell'email.",
        busy: false,
      });
    }
  }, []);

  const eseguiAzioneEmail = useCallback(
    async (azione: AzioneInbox, ticketId?: string): Promise<boolean> => {
      if (!emailModal) return false;
      setEmailModal((prev) =>
        prev ? { ...prev, busy: true, errore: "" } : prev
      );
      try {
        const res = await fetch(
          `/api/inbox/${encodeURIComponent(emailModal.id)}/azione`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ azione, ticketId }),
          }
        );
        const data = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Operazione non riuscita.");
        setEmailModal(null);
        await caricaPanorama();
        await refreshProvider();
        return true;
      } catch (err) {
        setEmailModal((prev) =>
          prev
            ? {
                ...prev,
                busy: false,
                errore: err instanceof Error ? err.message : "Operazione non riuscita.",
              }
            : prev
        );
        return false;
      }
    },
    [caricaPanorama, emailModal, refreshProvider]
  );

  // Deep link dalla campanella: /notifiche?thread=... oppure ?email=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const idThread = params.get("thread");
    const idEmail = params.get("email");
    if (idThread) void apriThread(idThread);
    if (idEmail) void apriEmail(idEmail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const apri = useCallback(
    async (n: Notifica) => {
      if (!n.letta) {
        await markRead(n.id);
        const aggiorna = (lista: Notifica[]) =>
          lista.map((x) => (x.id === n.id ? { ...x, letta: true } : x));
        setNotifiche(aggiorna);
        setMenzioni(aggiorna);
        setTicketNotifiche(aggiorna);
      }
      if (n.categoria === "messaggio" && n.thread_id) {
        await apriThread(n.thread_id);
        return;
      }
      if (n.email_inbox_id) {
        await apriEmail(n.email_inbox_id);
        return;
      }
      if (n.richiesta_contatto_id || n.categoria === "richiesta_contatto") {
        router.push("/richieste-contatto");
        return;
      }
      if (n.tipo === "triage") {
        // Notifiche storiche create prima del collegamento all'email.
        router.push("/inbox?stato=da_verificare");
        return;
      }
      if (n.ticket_id) {
        router.push(`/tickets/${n.ticket_id}`);
        return;
      }
      void caricaPanorama();
    },
    [apriEmail, apriThread, caricaPanorama, markRead, router]
  );

  const segnaTutte = useCallback(async () => {
    await markAllRead();
    await caricaPanorama();
  }, [caricaPanorama, markAllRead]);

  const cambiaFiltro = useCallback(
    (nuovo: Filtro) => {
      scorriA("pannello-notifiche");
      if (nuovo === filtro) return;
      setFiltro(nuovo);
      setNotifiche([]);
      setOffset(0);
      setHasMore(false);
    },
    [filtro]
  );

  const chiudiChat = useCallback(() => {
    setVistaChat("lista");
    setThreadId(null);
    setThread([]);
    setRisposta("");
    setNuovaChat({ destinatario_id: "", messaggio: "" });
  }, []);

  const apriNuovaChat = useCallback(() => {
    setVistaChat("nuova");
    setThreadId(null);
    setThread([]);
    setNuovaChat({ destinatario_id: "", messaggio: "" });
    setErrore("");
  }, []);

  const oggettoNuovaChat = useMemo(() => {
    if (nuovaChat.destinatario_id === "TUTTI") return "Comunicato a tutti";
    const nome = operatori.find((o) => o.id === nuovaChat.destinatario_id)?.nome;
    return nome ? `Chat con ${nome}` : "";
  }, [nuovaChat.destinatario_id, operatori]);

  const inviaNuovaChat = useCallback(async () => {
    const messaggio = nuovaChat.messaggio.trim();
    if (!nuovaChat.destinatario_id || !messaggio || invioNuova) return;
    setInvioNuova(true);
    setErrore("");
    try {
      const res = await fetch("/api/messaggi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinatario_id:
            nuovaChat.destinatario_id === "TUTTI" ? null : nuovaChat.destinatario_id,
          oggetto: oggettoNuovaChat,
          messaggio,
        }),
      });
      const data = (await res.json()) as { messaggio?: Notifica; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Invio non riuscito.");
      setNuovaChat({ destinatario_id: "", messaggio: "" });
      if (data.messaggio?.thread_id) {
        await apriThread(data.messaggio.thread_id);
      } else {
        await caricaPanorama();
      }
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Invio non riuscito.");
    } finally {
      setInvioNuova(false);
    }
  }, [apriThread, caricaPanorama, invioNuova, nuovaChat, oggettoNuovaChat]);

  const inviaRisposta = useCallback(async () => {
    const testo = risposta.trim();
    if (!testo || !threadId || invioRisposta) return;
    setInvioRisposta(true);
    setErrore("");
    try {
      const res = await fetch("/api/messaggi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thread_id: threadId, messaggio: testo }),
      });
      const data = (await res.json()) as { messaggio?: Notifica; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Invio non riuscito.");
      setRisposta("");
      if (data.messaggio?.thread_id) {
        await apriThread(data.messaggio.thread_id);
      } else {
        await apriThread(threadId);
      }
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Invio non riuscito.");
    } finally {
      setInvioRisposta(false);
    }
  }, [apriThread, invioRisposta, risposta, threadId]);

  const threadCorrente = useMemo(
    () => chat.find((t) => t.id === threadId) ?? null,
    [chat, threadId]
  );

  const titoloThread = threadCorrente?.broadcast
    ? threadCorrente.titolo
    : threadCorrente?.controparte_nome
      ? `Chat con ${threadCorrente.controparte_nome}`
      : threadCorrente?.titolo ?? thread[0]?.titolo ?? "Conversazione";

  const destinatari = operatori.filter((o) => o.id !== operatore?.id);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5">
      <PageHeader
        titolo="Notifiche"
        sottotitolo="Aggiornamenti ticket, richieste di contatto, menzioni e messaggi interni dell'operatore loggato."
        azioni={
          <button
            type="button"
            onClick={() => {
              void caricaPanorama();
              void refreshProvider();
            }}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-crema-contorno bg-white px-3.5 py-2 text-sm font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-60"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Aggiorna
          </button>
        }
      />

      <AreaTabs areaId="notifiche" />

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi
          label="Non lette"
          nota="tutte le categorie"
          value={conteggi.totale}
          icona={BellIcon}
          skin="lime"
          onClick={() => cambiaFiltro("non_lette")}
        />
        <Kpi
          label="Messaggi"
          nota="non letti"
          value={conteggi.messaggio}
          icona={MessageIcon}
          skin="info"
          onClick={() => scorriA("pannello-chat")}
        />
        <Kpi
          label="Menzioni"
          nota="non lette"
          value={conteggi.menzione}
          icona={UserIcon}
          skin="attesa"
          onClick={() => scorriA("pannello-menzioni")}
        />
        <Kpi
          label="Ticket"
          nota={
            ticketScope === "nuovi"
              ? "non letti · nuovi"
              : ticketScope === "assegnati"
                ? "non letti · assegnati"
                : "non letti · team"
          }
          value={conteggi.ticket}
          icona={TicketIcon}
          skin="ok"
          onClick={() => scorriA("pannello-ticket")}
        />
        <Kpi
          label="Richieste"
          nota="contatto non lette"
          value={conteggi.richiesta_contatto}
          icona={HeadsetIcon}
          skin="attesa"
          onClick={() => router.push("/richieste-contatto")}
        />
      </div>

      {errore && (
        <div
          role="alert"
          className="mt-4 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg p-3 text-sm font-medium text-stato-urgenza-testo"
        >
          {errore}
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Notifiche */}
        <Pannello id="pannello-notifiche" label="Notifiche" className="max-h-[70dvh] xl:col-span-4 xl:h-[70dvh]">
          <PannelloHeader titolo="Notifiche" conteggio={conteggi.totale}>
            <div className="flex rounded-full bg-crema-scuro p-0.5" role="group" aria-label="Filtro notifiche">
              <button
                type="button"
                aria-pressed={filtro === "tutte"}
                onClick={() => cambiaFiltro("tutte")}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  filtro === "tutte" ? "bg-white text-inchiostro shadow-sm" : "text-caldo-testo hover:text-inchiostro"
                }`}
              >
                Tutte
              </button>
              <button
                type="button"
                aria-pressed={filtro === "non_lette"}
                onClick={() => cambiaFiltro("non_lette")}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  filtro === "non_lette" ? "bg-white text-inchiostro shadow-sm" : "text-caldo-testo hover:text-inchiostro"
                }`}
              >
                Non lette
              </button>
            </div>
            <button
              type="button"
              onClick={() => void segnaTutte()}
              disabled={conteggi.totale === 0}
              className="cursor-pointer text-[11px] font-medium text-caldo-testo transition hover:text-inchiostro hover:underline disabled:cursor-not-allowed disabled:opacity-40"
            >
              Segna tutte
            </button>
          </PannelloHeader>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {loading && notifiche.length === 0 ? (
              <ScheletroLista />
            ) : notifiche.length === 0 ? (
              <Vuoto
                icona={BellIcon}
                titolo="Nessuna notifica"
                testo={filtro === "non_lette" ? "Non ci sono notifiche non lette." : "Qui arrivano aggiornamenti, menzioni e messaggi."}
              />
            ) : (
              <ul>
                {notifiche.map((n) => (
                  <li key={n.id}>
                    <RigaNotifica n={n} onClick={() => void apri(n)} />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {hasMore && (
            <div className="border-t border-crema-bordo p-2">
              <button
                type="button"
                onClick={() => void caricaAltre()}
                disabled={loadingAltre}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-control px-3 py-2 text-xs font-semibold text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-60"
              >
                {loadingAltre ? <LoaderIcon className="h-3.5 w-3.5 animate-spin" /> : null}
                Carica altre
              </button>
            </div>
          )}
        </Pannello>

        {/* Urgenti + Menzioni + Ticket */}
        <div className="flex flex-col gap-4 xl:col-span-4 xl:h-[70dvh]">
          <TicketUrgentiBanner urgenti={ticketUrgenti} eyebrow="Notifiche" />
          <Pannello
            id="pannello-menzioni"
            label="Menzioni"
            className="max-h-[50dvh] xl:max-h-none xl:min-h-0 xl:flex-1"
          >
            <PannelloHeader titolo="Menzioni" conteggio={conteggi.menzione} />
            <div className="min-h-0 flex-1 overflow-y-auto">
              {menzioni.length === 0 ? (
                <Vuoto icona={UserIcon} titolo="Nessuna menzione" testo="Quando un operatore ti menziona in una nota, la trovi qui." />
              ) : (
                <ul>
                  {menzioni.map((n) => (
                    <li key={n.id}>
                      <RigaNotifica n={n} onClick={() => void apri(n)} compatta />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Pannello>

          <Pannello
            id="pannello-ticket"
            label="Aggiornamenti ticket"
            className="max-h-[50dvh] xl:max-h-none xl:min-h-0 xl:flex-1"
          >
            <PannelloHeader titolo="Ticket" conteggio={conteggi.ticket}>
              <div
                className="flex rounded-full bg-crema-scuro p-0.5"
                role="group"
                aria-label="Filtro notifiche ticket"
              >
                {SCOPES_TICKET.map((scope) => (
                  <button
                    key={scope.valore}
                    type="button"
                    aria-pressed={ticketScope === scope.valore}
                    onClick={() => setTicketScope(scope.valore)}
                    className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      ticketScope === scope.valore
                        ? "bg-white text-inchiostro shadow-sm"
                        : "text-caldo-testo hover:text-inchiostro"
                    }`}
                  >
                    {scope.etichetta}
                  </button>
                ))}
              </div>
            </PannelloHeader>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {ticketNotifiche.length === 0 ? (
                <Vuoto
                  icona={TicketIcon}
                  titolo="Nessun aggiornamento"
                  testo={
                    ticketScope === "nuovi"
                      ? "Le notifiche dei nuovi ticket arrivati compaiono qui."
                      : ticketScope === "assegnati"
                        ? "Le notifiche dei ticket assegnati a te compaiono qui."
                        : "Le nuove email e i cambi di stato dei ticket del team compaiono qui."
                  }
                />
              ) : (
                <ul>
                  {ticketNotifiche.map((n) => (
                    <li key={n.id}>
                      <RigaNotifica n={n} onClick={() => void apri(n)} compatta />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Pannello>
        </div>

        {/* Chat */}
        <Pannello
          id="pannello-chat"
          label="Chat interne"
          className="max-h-[70dvh] xl:col-span-4 xl:h-[70dvh]"
        >
          <PannelloHeader
            titolo={vistaChat === "nuova" ? "Nuova chat" : vistaChat === "thread" ? titoloThread : "Chat"}
            conteggio={vistaChat === "lista" ? chat.length : undefined}
          >
            {vistaChat === "lista" ? (
              <button
                type="button"
                onClick={apriNuovaChat}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-inchiostro px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-inchiostro-profondo"
              >
                <PlusIcon className="h-3 w-3" />
                Nuova chat
              </button>
            ) : (
              <button
                type="button"
                onClick={chiudiChat}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-crema-contorno px-2.5 py-1 text-[11px] font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro"
              >
                <ChevronLeftIcon className="h-3 w-3" />
                Chat
              </button>
            )}
          </PannelloHeader>

          {vistaChat === "lista" ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {chat.length === 0 ? (
                <Vuoto icona={MessageIcon} titolo="Nessuna chat" testo="Avvia una nuova conversazione con un operatore del team." />
              ) : (
                <ul>
                  {chat.map((t) => (
                    <li key={t.id}>
                      <button
                        type="button"
                        onClick={() => void apriThread(t.id)}
                        className="flex w-full items-start gap-3 border-b border-crema-bordo px-4 py-3 text-left transition hover:bg-crema-scuro"
                      >
                        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-stato-info-bg text-stato-info-testo ring-1 ring-stato-info-bordo">
                          <MessageIcon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-inchiostro">
                              {t.controparte_nome ?? t.titolo}
                            </span>
                            <span className="tabular ml-auto shrink-0 text-[10px] text-caldo-testo/80">
                              {quando(t.data_ultimo)}
                            </span>
                            {t.non_letti > 0 && (
                              <span className="tabular grid h-4 min-w-4 place-items-center rounded-full bg-inchiostro px-1 text-[10px] font-bold text-white">
                                {t.non_letti}
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-caldo-testo">
                            {t.broadcast ? "Comunicato" : t.titolo}
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-xs text-caldo-testo">
                            {t.ultimo_mittente_nome ? `${t.ultimo_mittente_nome}: ` : ""}
                            {t.ultimo_messaggio}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : vistaChat === "nuova" ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <label className="block text-xs font-semibold text-caldo-testo">
                Destinatario
                <select
                  value={nuovaChat.destinatario_id}
                  onChange={(e) =>
                    setNuovaChat((c) => ({ ...c, destinatario_id: e.target.value }))
                  }
                  className="mt-1 w-full cursor-pointer rounded-control border border-crema-contorno bg-white px-3 py-2 text-sm text-inchiostro focus:border-inchiostro focus:outline-none"
                >
                  <option value="">Seleziona…</option>
                  {isAdmin && <option value="TUTTI">Tutti gli operatori (comunicato)</option>}
                  {destinatari.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nome}
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-[11px] text-caldo-testo">
                Oggetto: <strong className="text-inchiostro">{oggettoNuovaChat || "—"}</strong>
              </p>
              <label className="mt-3 block text-xs font-semibold text-caldo-testo">
                Messaggio
                <textarea
                  value={nuovaChat.messaggio}
                  onChange={(e) =>
                    setNuovaChat((c) => ({ ...c, messaggio: e.target.value }))
                  }
                  rows={5}
                  placeholder="Scrivi il primo messaggio..."
                  className="mt-1 w-full resize-y rounded-control border border-crema-contorno px-3 py-2 text-sm text-inchiostro focus:border-inchiostro focus:outline-none"
                />
              </label>
              <div className="mt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={chiudiChat}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-crema-contorno bg-white px-3 py-1.5 text-xs font-medium text-caldo-testo hover:bg-crema-scuro hover:text-inchiostro"
                >
                  <XIcon className="h-3 w-3" />
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={() => void inviaNuovaChat()}
                  disabled={
                    invioNuova ||
                    !nuovaChat.destinatario_id ||
                    !nuovaChat.messaggio.trim()
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-inchiostro px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {invioNuova ? (
                    <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <SendIcon className="h-3.5 w-3.5" />
                  )}
                  Invia
                </button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
                {threadLoading ? (
                  <div className="flex justify-center py-10">
                    <LoaderIcon className="h-5 w-5 animate-spin text-inchiostro" />
                  </div>
                ) : thread.length === 0 ? (
                  <Vuoto icona={MessageIcon} titolo="Conversazione vuota" testo="Scrivi il primo messaggio." />
                ) : (
                  thread.map((m) => {
                    const mio = m.mittente_id === operatore?.id;
                    return (
                      <div key={m.id} className={`flex ${mio ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                            mio
                              ? "rounded-br-md bg-inchiostro text-white"
                              : "rounded-bl-md border border-white/70 bg-crema-scuro text-inchiostro"
                          }`}
                        >
                          <p
                            className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${
                              mio ? "text-white/60" : "text-caldo-testo"
                            }`}
                          >
                            {m.mittente_nome ?? "Sistema"}
                          </p>
                          <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{m.messaggio}</p>
                          <p
                            className={`tabular mt-1.5 text-[10px] ${
                              mio ? "text-white/55" : "text-caldo-testo"
                            }`}
                          >
                            {quando(m.data_creazione)}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="border-t border-crema-bordo p-3">
                <div className="overflow-hidden rounded-2xl border border-crema-contorno bg-white">
                  <textarea
                    value={risposta}
                    onChange={(e) => setRisposta(e.target.value)}
                    rows={2}
                    placeholder="Scrivi una risposta..."
                    className="w-full resize-none border-0 bg-transparent px-3 py-2.5 text-sm text-inchiostro placeholder-caldo-testo focus:outline-none"
                  />
                  <div className="flex items-center justify-between border-t border-crema-bordo px-3 py-2">
                    <span className="text-[10px] text-caldo-testo">
                      Messaggio interno tra operatori
                    </span>
                    <button
                      type="button"
                      onClick={() => void inviaRisposta()}
                      disabled={invioRisposta || !risposta.trim()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-inchiostro px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {invioRisposta ? (
                        <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <SendIcon className="h-3.5 w-3.5" />
                      )}
                      Invia
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </Pannello>
      </div>

      {emailModal && emailModal.riga ? (
        <InboxDettaglio
          riga={emailModal.riga}
          dettaglio={emailModal.dettaglio}
          caricando={emailModal.caricando}
          errore={emailModal.errore}
          busy={emailModal.busy}
          onClose={() => setEmailModal(null)}
          onAzione={eseguiAzioneEmail}
        />
      ) : emailModal ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4"
          onClick={() => setEmailModal(null)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Dettaglio email"
            className="w-full max-w-md rounded-panel border border-crema-contorno bg-white p-6 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            {emailModal.caricando ? (
              <div className="flex items-center gap-2 text-sm text-caldo-testo">
                <LoaderIcon className="h-4 w-4 animate-spin" />
                Caricamento email...
              </div>
            ) : (
              <>
                <p role="alert" className="text-sm text-stato-urgenza-testo">
                  {emailModal.errore || "Email non disponibile."}
                </p>
                <button
                  type="button"
                  onClick={() => setEmailModal(null)}
                  className="mt-4 cursor-pointer rounded-full bg-inchiostro px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Chiudi
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ UI */

type IconaComponente = (props: { className?: string }) => JSX.Element;

function Pannello({
  id,
  label,
  className = "",
  children,
}: {
  id?: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-label={label}
      className={`scroll-mt-28 flex min-h-0 flex-col overflow-hidden rounded-card border border-white/70 bg-white shadow-glass ${className}`}
    >
      {children}
    </section>
  );
}

function PannelloHeader({
  titolo,
  conteggio,
  children,
}: {
  titolo: string;
  conteggio?: number;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-crema-bordo px-4 py-3">
      <h2 className="text-sm font-semibold text-inchiostro">{titolo}</h2>
      {conteggio !== undefined && (
        <span className="tabular rounded-full bg-crema-scuro px-2 py-0.5 text-[10px] font-semibold text-caldo-testo">
          {conteggio}
        </span>
      )}
      {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

type SkinKpi = "lime" | "info" | "attesa" | "ok";

function Kpi({
  label,
  nota,
  value,
  icona: Icona,
  skin,
  onClick,
}: {
  label: string;
  nota: string;
  value: number;
  icona: IconaComponente;
  skin: SkinKpi;
  onClick: () => void;
}) {
  const sfondo =
    skin === "lime"
      ? "bg-lime/15 text-lime-testo"
      : skin === "info"
        ? "bg-stato-info-bg text-stato-info-testo"
        : skin === "attesa"
          ? "bg-stato-attesa-bg text-stato-attesa-testo"
          : "bg-stato-ok-bg text-stato-ok-testo";
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex cursor-pointer items-center gap-3 rounded-card border border-white/70 bg-white px-4 py-3 text-left shadow-soft transition hover:shadow-glass"
    >
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-control ${sfondo}`}>
        <Icona className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-caldo-testo">
          {label}
        </span>
        <span className="tabular block font-display text-2xl font-semibold leading-tight text-inchiostro">
          {value}
        </span>
        <span className="block text-[10px] text-caldo-testo">{nota}</span>
      </span>
    </button>
  );
}

function RigaNotifica({
  n,
  onClick,
  compatta = false,
}: {
  n: Notifica;
  onClick: () => void;
  compatta?: boolean;
}) {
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
  const colore =
    n.categoria === "messaggio"
      ? "bg-stato-info-bg text-stato-info-testo ring-stato-info-bordo"
      : n.categoria === "menzione"
        ? "bg-stato-attesa-bg text-stato-attesa-testo ring-stato-attesa-bordo"
        : n.categoria === "ticket"
          ? "bg-stato-ok-bg text-stato-ok-testo ring-stato-ok-bordo"
          : n.categoria === "richiesta_contatto"
            ? "bg-stato-urgenza-bg text-stato-urgenza-testo ring-stato-urgenza-bordo"
            : "bg-crema-scuro text-caldo-testo ring-crema-contorno";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-start gap-3 border-b border-crema-bordo px-4 text-left transition hover:bg-crema-scuro ${
        compatta ? "py-2.5" : "py-3"
      } ${!n.letta ? "bg-crema-scuro/60" : ""}`}
    >
      <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl ring-1 ${colore}`}>
        <Icona className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span
            className={`truncate text-sm text-inchiostro ${
              !n.letta ? "font-semibold" : "font-medium"
            }`}
          >
            {n.titolo}
          </span>
          {!n.letta && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-inchiostro" aria-label="Non letta" />
          )}
        </span>
        <span className={`mt-0.5 block text-xs text-caldo-testo ${compatta ? "line-clamp-1" : "line-clamp-2"}`}>
          {n.messaggio}
        </span>
        <span className="tabular mt-1 block text-[10px] text-caldo-testo/80">
          {quando(n.data_creazione)}
        </span>
      </span>
    </button>
  );
}

function Vuoto({
  icona: Icona,
  titolo,
  testo,
}: {
  icona: IconaComponente;
  titolo: string;
  testo: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-lime/20 text-lime-testo">
        <Icona className="h-5 w-5" />
      </span>
      <p className="text-sm font-medium text-inchiostro">{titolo}</p>
      <p className="max-w-xs text-xs text-caldo-testo">{testo}</p>
    </div>
  );
}

function ScheletroLista() {
  return (
    <div className="animate-pulse divide-y divide-crema-bordo">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 px-4 py-3">
          <div className="h-8 w-8 rounded-xl bg-crema-scuro" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-2.5 w-2/3 rounded-full bg-crema-scuro" />
            <div className="h-2 w-full rounded-full bg-crema-scuro" />
            <div className="h-2 w-1/3 rounded-full bg-crema-scuro" />
          </div>
        </div>
      ))}
    </div>
  );
}
