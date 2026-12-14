"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import { useOperatore } from "@/lib/operatore-client";
import { useNotifiche, type Notifica } from "@/components/NotificheProvider";
import {
  BellIcon,
  CheckCircleIcon,
  LoaderIcon,
  MessageIcon,
  PlusIcon,
  RefreshIcon,
  SendIcon,
  TicketIcon,
  XIcon,
} from "@/components/icons";

type Tab = "tutte" | "non_lette" | "ticket" | "menzioni" | "messaggi";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "tutte", label: "Tutte" },
  { id: "non_lette", label: "Non lette" },
  { id: "ticket", label: "Ticket" },
  { id: "menzioni", label: "Menzioni" },
  { id: "messaggi", label: "Messaggi" },
];

interface Operatore {
  id: string;
  nome: string;
  email: string;
  ruolo: string;
}

function quando(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function IconaNotifica({ n }: { n: Notifica }) {
  if (n.categoria === "messaggio") {
    return (
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-stato-info-bordo bg-stato-info-bg text-stato-info-testo">
        <MessageIcon className="h-4 w-4" />
      </span>
    );
  }
  if (n.categoria === "menzione") {
    return (
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo">
        <BellIcon className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo">
      <TicketIcon className="h-4 w-4" />
    </span>
  );
}

export default function NotifichePage() {
  const router = useRouter();
  const { operatore } = useOperatore();
  const {
    count,
    markRead,
    markAllRead,
    refresh: refreshProvider,
  } = useNotifiche();

  const [tab, setTab] = useState<Tab>("tutte");
  const [items, setItems] = useState<Notifica[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [threadId, setThreadId] = useState<string | null>(null);
  const [thread, setThread] = useState<Notifica[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [risposta, setRisposta] = useState("");
  const [invioRisposta, setInvioRisposta] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [operatori, setOperatori] = useState<Operatore[]>([]);
  const [composer, setComposer] = useState({
    destinatario_id: "",
    oggetto: "",
    messaggio: "",
  });
  const [invioComposer, setInvioComposer] = useState(false);

  const isAdmin = operatore?.ruolo === "admin";

  const carica = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ includi_inviati: "true", limit: "100" });
      if (tab === "non_lette") params.set("solo_non_lette", "true");
      if (tab === "ticket") params.set("categoria", "ticket");
      if (tab === "menzioni") params.set("categoria", "menzione");
      if (tab === "messaggi") params.set("categoria", "messaggio");

      const res = await fetch(`/api/notifications?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { notifications?: Notifica[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento.");
      setItems(data.notifications ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore nel caricamento.");
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void carica();
  }, [carica]);

  const apriThread = useCallback(
    async (id: string) => {
      setThreadId(id);
      setThreadLoading(true);
      setRisposta("");
      setError("");
      try {
        const res = await fetch(`/api/messaggi/${encodeURIComponent(id)}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as { messaggi?: Notifica[]; error?: string };
        if (!res.ok) throw new Error(data.error ?? "Conversazione non trovata.");
        setThread(data.messaggi ?? []);
        await refreshProvider();
        await carica();
      } catch (err) {
        setThread([]);
        setError(err instanceof Error ? err.message : "Errore nel caricamento.");
      } finally {
        setThreadLoading(false);
      }
    },
    [carica, refreshProvider]
  );

  // Deep link dalla campanella: /notifiche?thread=...
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("thread");
    if (id) void apriThread(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let vivo = true;
    fetch("/api/operatori", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { operatori?: Operatore[] } | null) => {
        if (vivo && data) setOperatori(data.operatori ?? []);
      })
      .catch(() => {
        // Senza elenco il composer mostra solo l'invio a tutti (admin).
      });
    return () => {
      vivo = false;
    };
  }, []);

  const apri = useCallback(
    async (n: Notifica) => {
      if (!n.letta) {
        await markRead(n.id);
        setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, letta: true } : x)));
      }
      if (n.categoria === "messaggio" && n.thread_id) {
        await apriThread(n.thread_id);
        return;
      }
      if (n.ticket_id) router.push(`/tickets/${n.ticket_id}`);
    },
    [apriThread, markRead, router]
  );

  const segnaTutte = useCallback(async () => {
    const opts =
      tab === "ticket"
        ? { categoria: "ticket" }
        : tab === "menzioni"
          ? { categoria: "menzione" }
          : tab === "messaggi"
            ? { categoria: "messaggio" }
            : undefined;
    await markAllRead(opts);
    await carica();
  }, [carica, markAllRead, tab]);

  const inviaRisposta = useCallback(async () => {
    const testo = risposta.trim();
    if (!testo || !threadId || invioRisposta) return;
    setInvioRisposta(true);
    setError("");
    try {
      const res = await fetch("/api/messaggi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thread_id: threadId, messaggio: testo }),
      });
      const data = (await res.json()) as { messaggio?: Notifica; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Invio non riuscito.");
      setRisposta("");
      // A un broadcast si risponde in una nuova conversazione 1:1.
      if (data.messaggio?.thread_id) {
        await apriThread(data.messaggio.thread_id);
      } else {
        await apriThread(threadId);
      }
      await refreshProvider();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invio non riuscito.");
    } finally {
      setInvioRisposta(false);
    }
  }, [apriThread, invioRisposta, refreshProvider, risposta, threadId]);

  const inviaComposer = useCallback(async () => {
    const oggetto = composer.oggetto.trim();
    const messaggio = composer.messaggio.trim();
    if (!oggetto || !messaggio || invioComposer) return;
    setInvioComposer(true);
    setError("");
    try {
      const res = await fetch("/api/messaggi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // "TUTTI" e stringa vuota significano broadcast (solo admin).
          destinatario_id:
            composer.destinatario_id && composer.destinatario_id !== "TUTTI"
              ? composer.destinatario_id
              : null,
          oggetto,
          messaggio,
        }),
      });
      const data = (await res.json()) as { messaggio?: Notifica; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Invio non riuscito.");
      setComposerOpen(false);
      setComposer({ destinatario_id: "", oggetto: "", messaggio: "" });
      setTab("messaggi");
      await carica();
      await refreshProvider();
      if (data.messaggio?.thread_id) await apriThread(data.messaggio.thread_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invio non riuscito.");
    } finally {
      setInvioComposer(false);
    }
  }, [apriThread, carica, composer, invioComposer, refreshProvider]);

  const voci = useMemo(() => {
    if (tab !== "messaggi") return items;
    // Nella tab Messaggi si mostra una riga per conversazione (l'ultimo
    // messaggio), non ogni singolo turno. La conversazione resta "da leggere"
    // se almeno un suo messaggio non è letto.
    const perThread = new Map<string, Notifica>();
    const conNonLette = new Set<string>();
    for (const n of items) {
      if (!n.thread_id) continue;
      if (!n.letta) conNonLette.add(n.thread_id);
      if (!perThread.has(n.thread_id)) perThread.set(n.thread_id, n);
    }
    return Array.from(perThread.values()).map((n) =>
      n.thread_id && conNonLette.has(n.thread_id) ? { ...n, letta: false } : n
    );
  }, [items, tab]);

  const puoScrivere =
    isAdmin || operatori.some((o) => o.id !== operatore?.id);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5">
      <div className="mx-auto max-w-6xl">
        <PageHeader
          titolo="Notifiche"
          sottotitolo="Aggiornamenti dei ticket, menzioni e messaggi interni dell'operatore loggato."
          conteggio={count > 0 ? count : undefined}
          azioni={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void carica()}
                disabled={loading}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-crema-contorno bg-white px-3.5 py-2 text-sm font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-60"
              >
                <RefreshIcon className="h-3.5 w-3.5" />
                Aggiorna
              </button>
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                disabled={!puoScrivere}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-inchiostro px-4 py-2 text-sm font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-60"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                Nuovo messaggio
              </button>
            </div>
          }
        />

        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-crema-contorno bg-white p-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setThreadId(null);
                setThread([]);
              }}
              className={`cursor-pointer rounded-control px-3 py-1.5 text-sm font-semibold transition-colors duration-200 ${
                tab === t.id
                  ? "bg-inchiostro text-white"
                  : "text-caldo-testo hover:bg-crema-scuro hover:text-inchiostro"
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void segnaTutte()}
            disabled={count === 0}
            className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CheckCircleIcon className="h-3.5 w-3.5" />
            Segna come lette
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg p-3 text-sm font-medium text-stato-urgenza-testo"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <section className="overflow-hidden rounded-card border border-crema-contorno bg-white lg:col-span-5">
            {loading && voci.length === 0 ? (
              <div className="flex items-center justify-center py-16">
                <LoaderIcon className="h-6 w-6 animate-spin text-inchiostro" />
              </div>
            ) : voci.length === 0 ? (
              <div className="px-5 py-16 text-center">
                <BellIcon className="mx-auto h-8 w-8 text-caldo-testo" />
                <p className="mt-3 text-sm font-medium text-inchiostro">
                  Nessuna notifica in questa vista
                </p>
                <p className="mt-1 text-xs text-caldo-testo">
                  Gli aggiornamenti dei ticket e i messaggi compariranno qui.
                </p>
              </div>
            ) : (
              <ul className="max-h-[70vh] divide-y divide-crema-bordo overflow-y-auto">
                {voci.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => void apri(n)}
                      className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-crema-scuro ${
                        !n.letta ? "bg-crema-scuro/60" : ""
                      } ${threadId && n.thread_id === threadId ? "ring-2 ring-inset ring-inchiostro/30" : ""}`}
                    >
                      <IconaNotifica n={n} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p
                            className={`truncate text-sm text-inchiostro ${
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
                        <p className="mt-0.5 line-clamp-2 text-xs text-caldo-testo">
                          {n.mittente_nome ? `${n.mittente_nome}: ` : ""}
                          {n.messaggio}
                        </p>
                        <p className="tabular mt-1 text-[10px] text-caldo-testo/80">
                          {quando(n.data_creazione)}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-card border border-crema-contorno bg-white lg:col-span-7">
            {!threadId ? (
              <div className="px-5 py-16 text-center">
                <MessageIcon className="mx-auto h-8 w-8 text-caldo-testo" />
                <p className="mt-3 text-sm font-medium text-inchiostro">
                  Seleziona una conversazione
                </p>
                <p className="mt-1 text-xs text-caldo-testo">
                  Apri un messaggio dalla lista per vedere il thread e rispondere.
                </p>
              </div>
            ) : (
              <div className="flex max-h-[70vh] flex-col">
                <div className="flex items-center justify-between border-b border-crema-bordo px-5 py-3">
                  <div>
                    <h2 className="text-sm font-semibold text-inchiostro">
                      Conversazione
                    </h2>
                    <p className="text-[11px] text-caldo-testo">
                      {thread.length} {thread.length === 1 ? "messaggio" : "messaggi"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setThreadId(null);
                      setThread([]);
                    }}
                    className="grid h-8 w-8 cursor-pointer place-items-center rounded-full text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro"
                    aria-label="Chiudi conversazione"
                  >
                    <XIcon className="h-4 w-4" />
                  </button>
                </div>

                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
                  {threadLoading ? (
                    <div className="flex justify-center py-10">
                      <LoaderIcon className="h-5 w-5 animate-spin text-inchiostro" />
                    </div>
                  ) : (
                    thread.map((m) => {
                      const mio = m.mittente_id === operatore?.id;
                      return (
                        <div
                          key={m.id}
                          className={`flex ${mio ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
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
                            <p className="whitespace-pre-wrap">{m.messaggio}</p>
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
          </section>
        </div>
      </div>

      {composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-inchiostro/40 px-4 py-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) setComposerOpen(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void inviaComposer();
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Nuovo messaggio"
            className="w-full max-w-lg overflow-hidden rounded-card bg-white shadow-soft"
          >
            <div className="flex items-center justify-between border-b border-crema-bordo px-5 py-4">
              <h2 className="text-base font-semibold text-inchiostro">Nuovo messaggio</h2>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full text-caldo-testo hover:bg-crema-scuro hover:text-inchiostro"
                aria-label="Chiudi"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 px-5 py-4">
              <label className="block text-xs font-semibold text-caldo-testo">
                Destinatario
                <select
                  value={composer.destinatario_id}
                  onChange={(e) =>
                    setComposer((c) => ({ ...c, destinatario_id: e.target.value }))
                  }
                  className="mt-1 w-full cursor-pointer rounded-control border border-crema-contorno bg-white px-3 py-2 text-sm text-inchiostro focus:border-inchiostro focus:outline-none"
                >
                  <option value="">Seleziona…</option>
                  {isAdmin && <option value="TUTTI">Tutti gli operatori (comunicato)</option>}
                  {operatori
                    .filter((o) => o.id !== operatore?.id)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.nome}
                      </option>
                    ))}
                </select>
              </label>

              <label className="block text-xs font-semibold text-caldo-testo">
                Oggetto
                <input
                  value={composer.oggetto}
                  onChange={(e) =>
                    setComposer((c) => ({ ...c, oggetto: e.target.value }))
                  }
                  className="mt-1 w-full rounded-control border border-crema-contorno px-3 py-2 text-sm text-inchiostro focus:border-inchiostro focus:outline-none"
                  placeholder="Oggetto del messaggio"
                />
              </label>

              <label className="block text-xs font-semibold text-caldo-testo">
                Messaggio
                <textarea
                  value={composer.messaggio}
                  onChange={(e) =>
                    setComposer((c) => ({ ...c, messaggio: e.target.value }))
                  }
                  rows={4}
                  className="mt-1 w-full resize-y rounded-control border border-crema-contorno px-3 py-2 text-sm text-inchiostro focus:border-inchiostro focus:outline-none"
                  placeholder="Scrivi il messaggio..."
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-crema-bordo px-5 py-3">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="cursor-pointer rounded-full border border-crema-contorno bg-white px-4 py-2 text-sm font-medium text-caldo-testo hover:bg-crema-scuro hover:text-inchiostro"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={
                  invioComposer ||
                  !composer.oggetto.trim() ||
                  !composer.messaggio.trim() ||
                  !composer.destinatario_id
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-inchiostro px-4 py-2 text-sm font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-60"
              >
                {invioComposer ? (
                  <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <SendIcon className="h-3.5 w-3.5" />
                )}
                Invia
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
