"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useOperatore } from "@/lib/operatore-client";
import { useDebounce } from "@/lib/useDebounce";
import {
  CheckCircleIcon,
  FolderIcon,
  LoaderIcon,
  MailIcon,
  PaperclipIcon,
  PlusIcon,
  RefreshIcon,
  RotateCcwIcon,
  SearchIcon,
  SettingsIcon,
} from "@/components/icons";
import EmailDettaglio, {
  type AzioneEmail,
  type DettaglioEmail,
  type EmailListRow,
} from "@/components/email/EmailDettaglio";
import ComposerEmailModal from "@/components/email/ComposerEmailModal";
import type { CasellaVisibile } from "@/lib/types";

type Cartella =
  | "arrivo"
  | "da_verificare"
  | "ticket"
  | "gestite"
  | "ignorate"
  | "errori"
  | "inviati";

interface Conteggi {
  arrivo: number;
  da_verificare: number;
  ticket: number;
  gestite: number;
  ignorate: number;
  errori: number;
  inviati: number;
}

const CARTELLE: Array<{ id: Cartella; label: string }> = [
  { id: "arrivo", label: "In arrivo" },
  { id: "da_verificare", label: "Da verificare" },
  { id: "ticket", label: "Ticket" },
  { id: "gestite", label: "Gestite" },
  { id: "ignorate", label: "Ignorate" },
  { id: "inviati", label: "Inviati" },
  { id: "errori", label: "Errori" },
];

const CHIAVE_CASELLA = "email-client:casella";

const pad = (n: number) => String(n).padStart(2, "0");

function quandoBreve(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const oggi = new Date();
  const stessoGiorno =
    d.getDate() === oggi.getDate() &&
    d.getMonth() === oggi.getMonth() &&
    d.getFullYear() === oggi.getFullYear();
  if (stessoGiorno) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

function etichettaStato(r: EmailListRow): { label: string; classe: string } {
  if (r.inviata) {
    return {
      label: "Inviata",
      classe: "border-stato-info-bordo bg-stato-info-bg text-stato-info-testo",
    };
  }
  if (r.gestita_il) {
    return {
      label: "Gestita",
      classe: "border-stato-info-bordo bg-stato-info-bg text-stato-info-testo",
    };
  }
  const esito =
    r.stato_triage ??
    (r.stato === "processata" ? "ticket" : r.stato === "ignorata" ? "ignora" : null);
  if (esito === "ticket") {
    return {
      label: "Ticket",
      classe: "border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo",
    };
  }
  if (esito === "ignora") {
    return {
      label: "Ignorata",
      classe: "border-stato-neutro-bordo bg-stato-neutro-bg text-stato-neutro-testo",
    };
  }
  return {
    label: "Da verificare",
    classe: "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo",
  };
}

export default function InboxPage() {
  const { operatore, caricamento } = useOperatore();

  const [caselle, setCaselle] = useState<CasellaVisibile[]>([]);
  const [caselleLoading, setCaselleLoading] = useState(true);
  const [casellaId, setCasellaId] = useState("");
  const [cartella, setCartella] = useState<Cartella>("arrivo");
  const [q, setQ] = useState("");
  const qDebounce = useDebounce(q, 250);

  const [righe, setRighe] = useState<EmailListRow[]>([]);
  const [totale, setTotale] = useState(0);
  const [conteggi, setConteggi] = useState<Conteggi>({
    arrivo: 0,
    da_verificare: 0,
    ticket: 0,
    gestite: 0,
    ignorate: 0,
    errori: 0,
    inviati: 0,
  });
  const [pagina, setPagina] = useState(1);
  const [loading, setLoading] = useState(true);
  const [caricandoAltro, setCaricandoAltro] = useState(false);
  const [error, setError] = useState("");
  const seqLista = useRef(0);

  const [rigaSelezionata, setRigaSelezionata] = useState<EmailListRow | null>(null);
  const [dettaglio, setDettaglio] = useState<DettaglioEmail | null>(null);
  const [caricandoDettaglio, setCaricandoDettaglio] = useState(false);
  const [erroreDettaglio, setErroreDettaglio] = useState("");
  const seqDettaglio = useRef(0);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [selezionate, setSelezionate] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [composer, setComposer] = useState<{
    aperto: boolean;
    titolo?: string;
    casellaIniziale?: string;
    a?: string;
    oggetto?: string;
    rispondiA?: string;
    segnaGestitaIniziale?: boolean;
  }>({ aperto: false });

  // Link legacy dalla dashboard/notifiche: /inbox?stato=da_verificare
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const stato = params.get("stato");
    if (params.get("cartella")) {
      const c = params.get("cartella") as Cartella;
      if (CARTELLE.some((x) => x.id === c)) setCartella(c);
    } else if (stato === "da_verificare") setCartella("da_verificare");
    else if (stato === "processata") setCartella("ticket");
    else if (stato === "ignorata") setCartella("ignorate");
    const salvata = window.localStorage.getItem(CHIAVE_CASELLA);
    if (salvata) setCasellaId(salvata);
  }, []);

  useEffect(() => {
    if (casellaId) window.localStorage.setItem(CHIAVE_CASELLA, casellaId);
    else window.localStorage.removeItem(CHIAVE_CASELLA);
  }, [casellaId]);

  useEffect(() => {
    if (!operatore) return;
    let annullato = false;
    fetch("/api/caselle/visibili", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { caselle?: CasellaVisibile[] } | null) => {
        if (!annullato && data) setCaselle(data.caselle ?? []);
      })
      .catch(() => {
        /* lista caselle vuota: la pagina mostra lo stato vuoto */
      })
      .finally(() => {
        if (!annullato) setCaselleLoading(false);
      });
    return () => {
      annullato = true;
    };
  }, [operatore]);

  const carica = useCallback(
    async (targetPagina: number, aggiungi: boolean) => {
      const seq = ++seqLista.current;
      if (aggiungi) setCaricandoAltro(true);
      else setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          cartella,
          pagina: String(targetPagina),
          limit: "50",
        });
        if (casellaId) params.set("casella_id", casellaId);
        if (qDebounce.trim()) params.set("q", qDebounce.trim());
        const res = await fetch(`/api/inbox?${params.toString()}`, { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as {
          inbox?: EmailListRow[];
          totale?: number;
          conteggi?: Conteggi;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento.");
        if (seq !== seqLista.current) return;
        const lista = data.inbox ?? [];
        setRighe((prev) => (aggiungi ? [...prev, ...lista] : lista));
        setTotale(Number(data.totale ?? 0));
        if (data.conteggi) setConteggi(data.conteggi);
        setPagina(targetPagina);
      } catch (err) {
        if (seq === seqLista.current) {
          setError(err instanceof Error ? err.message : "Errore nel caricamento.");
        }
      } finally {
        if (seq === seqLista.current) {
          setLoading(false);
          setCaricandoAltro(false);
        }
      }
    },
    [cartella, casellaId, qDebounce]
  );

  useEffect(() => {
    if (!operatore) return;
    void carica(1, false);
  }, [operatore, carica, refreshNonce]);

  useEffect(() => {
    setRigaSelezionata(null);
    setDettaglio(null);
    setSelezionate(new Set());
  }, [cartella, casellaId]);

  const apriDettaglio = useCallback(async (riga: EmailListRow) => {
    const seq = ++seqDettaglio.current;
    setRigaSelezionata(riga);
    setDettaglio(null);
    setCaricandoDettaglio(true);
    setErroreDettaglio("");
    try {
      const res = await fetch(`/api/inbox/${riga.id}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as {
        email?: DettaglioEmail;
        error?: string;
      };
      if (!res.ok || !data.email) {
        throw new Error(data.error ?? "Errore nel caricamento dell'email.");
      }
      if (seq !== seqDettaglio.current) return;
      setDettaglio(data.email);
    } catch (err) {
      if (seq === seqDettaglio.current) {
        setErroreDettaglio(
          err instanceof Error ? err.message : "Errore nel caricamento dell'email."
        );
      }
    } finally {
      if (seq === seqDettaglio.current) setCaricandoDettaglio(false);
    }
  }, []);

  const ricaricaDettaglio = useCallback(
    async (riga: EmailListRow) => {
      try {
        const res = await fetch(`/api/inbox/${riga.id}`, { cache: "no-store" });
        const data = (await res.json().catch(() => ({}))) as {
          email?: DettaglioEmail;
        };
        if (res.ok && data.email) setDettaglio(data.email);
      } catch {
        /* il dettaglio resta quello precedente */
      }
    },
    []
  );

  const eseguiAzione = useCallback(
    async (
      id: string,
      azione: AzioneEmail,
      ticketId?: string,
      ricarica = true
    ): Promise<boolean> => {
      if (!ricarica) {
        const res = await fetch(`/api/inbox/${id}/azione`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ azione, ticketId }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? "Operazione non riuscita.");
        }
        return true;
      }
      setBusyId(id);
      setErroreDettaglio("");
      try {
        const res = await fetch(`/api/inbox/${id}/azione`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ azione, ticketId }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Operazione non riuscita.");
        setRefreshNonce((n) => n + 1);
        if (rigaSelezionata?.id === id) await ricaricaDettaglio(rigaSelezionata);
        return true;
      } catch (err) {
        setErroreDettaglio(
          err instanceof Error ? err.message : "Operazione non riuscita."
        );
        return false;
      } finally {
        setBusyId(null);
      }
    },
    [ricaricaDettaglio, rigaSelezionata]
  );

  const azioneDaLista = useCallback(
    async (r: EmailListRow, azione: AzioneEmail) => {
      setBusyId(r.id);
      setError("");
      try {
        const res = await fetch(`/api/inbox/${r.id}/azione`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ azione }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Operazione non riuscita.");
        setRefreshNonce((n) => n + 1);
        if (rigaSelezionata?.id === r.id) await ricaricaDettaglio(r);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Operazione non riuscita.");
      } finally {
        setBusyId(null);
      }
    },
    [ricaricaDettaglio, rigaSelezionata]
  );

  const eseguiBulk = useCallback(
    async (azione: AzioneEmail) => {
      if (selezionate.size === 0 || bulkBusy) return;
      setBulkBusy(true);
      setError("");
      try {
        for (const id of Array.from(selezionate)) {
          await eseguiAzione(id, azione, undefined, false);
        }
        setSelezionate(new Set());
        setRefreshNonce((n) => n + 1);
        if (rigaSelezionata && selezionate.has(rigaSelezionata.id)) {
          await ricaricaDettaglio(rigaSelezionata);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Operazione non riuscita.");
      } finally {
        setBulkBusy(false);
      }
    },
    [bulkBusy, eseguiAzione, ricaricaDettaglio, rigaSelezionata, selezionate]
  );

  const toggleSelezione = useCallback((id: string) => {
    setSelezionate((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const caselleAbilitate = useMemo(
    () => caselle.filter((c) => c.abilitata),
    [caselle]
  );

  if (caricamento) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <LoaderIcon className="h-8 w-8 animate-spin text-inchiostro" />
      </div>
    );
  }

  if (!operatore) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-card border border-crema-contorno bg-white p-8 text-center">
          <h2 className="text-lg font-semibold text-inchiostro">Accesso richiesto</h2>
          <p className="mt-2 text-sm text-caldo-testo">
            Devi effettuare il login per accedere a questa pagina.
          </p>
          <Link
            href="/login?redirect=/inbox"
            className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-control bg-inchiostro px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo"
          >
            Vai al login
          </Link>
        </div>
      </div>
    );
  }

  const totalPagina = righe.length;
  const puoCaricareAltro = totalPagina < totale;
  const mostraBulk = selezionate.size > 0 && cartella !== "inviati";

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col px-3 py-3 sm:px-4 sm:py-4">
      {caselleLoading ? (
        <div className="flex flex-1 items-center justify-center rounded-card border border-dashed border-crema-contorno bg-white">
          <LoaderIcon className="h-6 w-6 animate-spin text-inchiostro" />
        </div>
      ) : caselle.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-card border border-dashed border-crema-contorno bg-white p-10 text-center">
          <MailIcon className="h-8 w-8 text-caldo-testo" />
          <p className="text-sm font-medium text-inchiostro">Nessuna casella configurata</p>
          <p className="max-w-md text-xs text-caldo-testo">
            Aggiungi una casella email per iniziare a ricevere e inviare messaggi da qui.
          </p>
          <Link
            href="/caselle"
            className="mt-2 inline-flex items-center gap-1.5 rounded-control bg-inchiostro px-3 py-1.5 text-xs font-semibold text-white"
          >
            <SettingsIcon className="h-3.5 w-3.5" />
            Impostazioni caselle
          </Link>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden rounded-card border border-crema-contorno bg-white shadow-soft">
          {/* Colonna sinistra: caselle, cartelle, ricerca, lista email */}
          <aside
            className={`min-h-0 w-full flex-col border-r border-crema-bordo bg-crema-scuro/20 md:flex md:w-[390px] md:shrink-0 xl:w-[430px] ${
              rigaSelezionata ? "hidden" : "flex"
            }`}
          >
            <div className="border-b border-crema-bordo px-3 py-2.5">
              <div className="flex items-center gap-2">
                <h1 className="flex items-center gap-2 font-display text-lg font-semibold text-inchiostro">
                  <MailIcon className="h-4 w-4 text-caldo-testo" />
                  Posta
                </h1>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setComposer({
                        aperto: true,
                        casellaIniziale: casellaId || caselleAbilitate[0]?.id || "",
                        titolo: "Nuova email",
                      })
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-inchiostro px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-inchiostro-profondo"
                  >
                    <PlusIcon className="h-3 w-3" />
                    Nuova email
                  </button>
                  <button
                    type="button"
                    onClick={() => setRefreshNonce((n) => n + 1)}
                    disabled={loading}
                    aria-label="Aggiorna"
                    title="Aggiorna"
                    className="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-50"
                  >
                    <RefreshIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  </button>
                  <Link
                    href="/caselle"
                    aria-label="Impostazioni caselle email"
                    title="Impostazioni caselle"
                    className="grid h-7 w-7 place-items-center rounded-full text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro"
                  >
                    <SettingsIcon className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <label className="min-w-0 flex-1">
                  <span className="sr-only">Casella</span>
                  <select
                    value={casellaId}
                    onChange={(e) => setCasellaId(e.target.value)}
                    aria-label="Seleziona casella email"
                    className="w-full cursor-pointer rounded-control border border-crema-contorno bg-white px-2 py-1.5 text-xs font-medium text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                  >
                    <option value="">Tutte le caselle</option>
                    {caselle.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.etichetta} · {c.indirizzo}
                        {c.abilitata ? "" : " (disabilitata)"}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mt-2 flex flex-wrap gap-1" role="tablist" aria-label="Cartelle email">
                {CARTELLE.map((c) => {
                  const attiva = cartella === c.id;
                  const conteggio = conteggi[c.id];
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={attiva}
                      onClick={() => setCartella(c.id)}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold transition ${
                        attiva
                          ? "border-inchiostro bg-inchiostro text-white"
                          : "border-crema-contorno bg-white text-caldo-testo hover:bg-crema-scuro hover:text-inchiostro"
                      }`}
                    >
                      {c.label}
                      {typeof conteggio === "number" && (
                        <span
                          className={`tabular rounded-full px-1 text-[9px] ${
                            attiva ? "bg-white/20 text-white" : "bg-crema-scuro text-caldo-testo"
                          }`}
                        >
                          {conteggio}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="relative mt-2">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-caldo-testo" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Cerca mittente, oggetto, testo…"
                  aria-label="Cerca email"
                  className="w-full rounded-full border border-crema-contorno bg-white py-1.5 pl-8 pr-3 text-xs text-inchiostro placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                />
              </div>

              {mostraBulk && (
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control border border-stato-info-bordo bg-stato-info-bg px-2 py-1.5 text-[11px] text-stato-info-testo">
                  <span className="font-semibold">{selezionate.size} selezionate</span>
                  {cartella === "gestite" ? (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void eseguiBulk("ripristina")}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-crema-contorno bg-white px-2 py-0.5 font-semibold text-inchiostro disabled:opacity-50"
                    >
                      <RotateCcwIcon className="h-3 w-3" />
                      Ripristina
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void eseguiBulk("gestisci")}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-inchiostro px-2 py-0.5 font-semibold text-white disabled:opacity-50"
                    >
                      {bulkBusy ? (
                        <LoaderIcon className="h-3 w-3 animate-spin" />
                      ) : (
                        <CheckCircleIcon className="h-3 w-3" />
                      )}
                      Segna gestite
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelezionate(new Set())}
                    className="ml-auto cursor-pointer text-[10px] underline"
                  >
                    Annulla
                  </button>
                </div>
              )}
            </div>

            {error && (
              <p
                role="alert"
                className="mx-3 mt-2 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
              >
                {error}
              </p>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-caldo-testo">
                  <LoaderIcon className="h-4 w-4 animate-spin" />
                  Caricamento email…
                </div>
              ) : righe.length === 0 ? (
                <div className="flex flex-col items-center gap-2 p-8 text-center">
                  <FolderIcon className="h-7 w-7 text-caldo-testo" />
                  <p className="text-xs font-medium text-inchiostro">
                    Nessuna email in questa cartella.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {righe.map((r) => {
                    const badge = etichettaStato(r);
                    const selezionata = rigaSelezionata?.id === r.id;
                    const occupato = busyId === r.id;
                    const selezionabile = cartella !== "inviati";
                    return (
                      <article
                        key={r.id}
                        onClick={() => void apriDettaglio(r)}
                        className={`group cursor-pointer rounded-control border px-2.5 py-2 transition ${
                          selezionata
                            ? "border-stato-info-bordo bg-stato-info-bg/45"
                            : "border-transparent bg-white hover:border-crema-contorno"
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {selezionabile && (
                            <input
                              type="checkbox"
                              checked={selezionate.has(r.id)}
                              onChange={() => toggleSelezione(r.id)}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Seleziona ${r.subject || r.from_email}`}
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-inchiostro"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-1.5">
                              <p className="min-w-0 flex-1 truncate text-xs font-semibold text-inchiostro">
                                {r.inviata
                                  ? `A: ${r.destinatario ?? r.subject}`
                                  : r.from_nome || r.from_email}
                              </p>
                              <span className="tabular shrink-0 text-[10px] text-caldo-testo">
                                {quandoBreve(r.data_creazione)}
                              </span>
                            </div>
                            <p className="truncate text-[11px] font-medium text-inchiostro">
                              {r.subject || "(senza oggetto)"}
                            </p>
                            {r.body_preview && (
                              <p className="mt-0.5 line-clamp-2 text-[10px] leading-3 text-caldo-testo">
                                {r.body_preview}
                              </p>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${badge.classe}`}
                              >
                                {badge.label}
                              </span>
                              {r.ha_allegati && (
                                <PaperclipIcon
                                  className="h-3 w-3 text-caldo-testo"
                                  aria-label="Con allegati"
                                />
                              )}
                              {r.casella_etichetta && (
                                <span
                                  className="max-w-[110px] truncate rounded border border-crema-contorno bg-crema-scuro px-1 py-0.5 text-[9px] text-caldo-testo"
                                  title={r.casella_indirizzo ?? undefined}
                                >
                                  {r.casella_etichetta}
                                </span>
                              )}
                              {r.numero_ticket && r.ticket_id && (
                                <Link
                                  href={`/tickets/${r.ticket_id}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="rounded border border-stato-ok-bordo bg-stato-ok-bg px-1 py-0.5 text-[9px] font-semibold text-stato-ok-testo hover:underline"
                                >
                                  {r.numero_ticket}
                                </Link>
                              )}
                              {!r.inviata && (
                                <button
                                  type="button"
                                  disabled={occupato}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void azioneDaLista(
                                      r,
                                      r.gestita_il ? "ripristina" : "gestisci"
                                    );
                                  }}
                                  title={
                                    r.gestita_il
                                      ? "Ripristina in In arrivo"
                                      : "Segna come gestita (archivia)"
                                  }
                                  aria-label={
                                    r.gestita_il
                                      ? "Ripristina email"
                                      : "Segna email come gestita"
                                  }
                                  className="ml-auto grid h-5 w-5 cursor-pointer place-items-center rounded-full text-caldo-testo opacity-0 transition hover:bg-crema-scuro hover:text-inchiostro focus:opacity-100 group-hover:opacity-100"
                                >
                                  {occupato ? (
                                    <LoaderIcon className="h-3 w-3 animate-spin" />
                                  ) : r.gestita_il ? (
                                    <RotateCcwIcon className="h-3 w-3" />
                                  ) : (
                                    <CheckCircleIcon className="h-3 w-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}

                  {puoCaricareAltro && (
                    <button
                      type="button"
                      disabled={caricandoAltro}
                      onClick={() => void carica(pagina + 1, true)}
                      className="mt-2 w-full cursor-pointer rounded-control border border-crema-contorno bg-white py-2 text-[11px] font-semibold text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-50"
                    >
                      {caricandoAltro
                        ? "Caricamento…"
                        : `Carica altre (${totale - totalPagina})`}
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>

          {/* Colonna destra: dettaglio email */}
          <section
            className={`min-h-0 min-w-0 flex-1 flex-col bg-white ${
              rigaSelezionata ? "flex" : "hidden md:flex"
            }`}
          >
            <EmailDettaglio
              riga={rigaSelezionata}
              email={dettaglio}
              caricando={caricandoDettaglio}
              errore={erroreDettaglio}
              busy={rigaSelezionata ? busyId === rigaSelezionata.id : false}
              onAzione={(azione, ticketId) =>
                rigaSelezionata
                  ? eseguiAzione(rigaSelezionata.id, azione, ticketId)
                  : Promise.resolve(false)
              }
              onRispondi={(mail) =>
                setComposer({
                  aperto: true,
                  titolo: "Rispondi",
                  casellaIniziale:
                    mail.casella_id || casellaId || caselleAbilitate[0]?.id || "",
                  a: mail.from_email,
                  oggetto: /^\s*(re|r|rif)\s*:/i.test(mail.subject)
                    ? mail.subject
                    : `Re: ${mail.subject}`,
                  rispondiA: mail.id,
                  segnaGestitaIniziale: true,
                })
              }
              onBack={() => {
                setRigaSelezionata(null);
                setDettaglio(null);
                setErroreDettaglio("");
              }}
            />
          </section>
        </div>
      )}

      <ComposerEmailModal
        aperto={composer.aperto}
        caselle={caselleAbilitate}
        casellaIniziale={composer.casellaIniziale}
        a={composer.a}
        oggetto={composer.oggetto}
        rispondiA={composer.rispondiA}
        segnaGestitaIniziale={composer.segnaGestitaIniziale}
        titolo={composer.titolo}
        onChiudi={() => setComposer({ aperto: false })}
        onInviata={async () => {
          setRefreshNonce((n) => n + 1);
          if (rigaSelezionata) await ricaricaDettaglio(rigaSelezionata);
        }}
      />
    </div>
  );
}
