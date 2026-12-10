"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useOperatore } from "@/lib/operatore-client";
import PageHeader from "@/components/PageHeader";
import SectionBar from "@/components/SectionBar";
import {
  LoaderIcon,
  LockClosedIcon,
  RefreshIcon,
  SearchIcon,
  SendIcon,
  UserIcon,
} from "@/components/icons";
import type {
  ClientePanoramica,
  PrioritaCommerciale,
  StatoClienteCommerciale,
} from "@/lib/types";

const STATO_LABEL: Record<StatoClienteCommerciale, string> = {
  attivo: "Attivo",
  prospect: "Prospect",
  a_rischio: "A rischio",
  perso: "Perso",
};

const STATO_CLASSE: Record<StatoClienteCommerciale, string> = {
  attivo: "border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo",
  prospect: "border-stato-info-bordo bg-stato-info-bg text-stato-info-testo",
  a_rischio: "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo",
  perso: "border-stato-neutro-bordo bg-stato-neutro-bg text-stato-neutro-testo",
};

const PRIORITA_LABEL: Record<PrioritaCommerciale, string> = {
  alta: "Alta",
  media: "Media",
  bassa: "Bassa",
};

function minutiLabel(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function dataBreve(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export default function ClientiPage() {
  const { operatore, caricamento } = useOperatore();
  const isAdmin = operatore?.ruolo === "admin";

  const [clienti, setClienti] = useState<ClientePanoramica[]>([]);
  const [totale, setTotale] = useState(0);
  // Totale clienti attivi senza codice Arca, indipendente da filtri e pagina.
  const [daInviare, setDaInviare] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [paginaSize, setPaginaSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");
  const [q, setQ] = useState("");
  const [cerca, setCerca] = useState("");
  const [filtroStato, setFiltroStato] = useState<"" | StatoClienteCommerciale>("");
  const [syncing, setSyncing] = useState(false);
  const [esitoSync, setEsitoSync] = useState("");
  // id del cliente in invio, oppure "TUTTI" per l'invio massivo.
  const [invioArca, setInvioArca] = useState<string | null>(null);
  const [esitoArca, setEsitoArca] = useState("");

  const carica = useCallback(async () => {
    setLoading(true);
    setErrore("");
    try {
      const params = new URLSearchParams();
      if (cerca.trim()) params.set("q", cerca.trim());
      if (filtroStato) params.set("stato", filtroStato);
      params.set("pagina", String(pagina));
      params.set("paginaSize", String(paginaSize));
      const res = await fetch(`/api/clienti/panoramica?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        clienti?: ClientePanoramica[];
        totale?: number;
        paginaSize?: number;
        daInviare?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento.");
      const totaleRicevuto = data.totale ?? 0;
      setClienti(data.clienti ?? []);
      setTotale(totaleRicevuto);
      setDaInviare(data.daInviare ?? 0);
      // Se un filtro ha ridotto i risultati, l'ultima pagina potrebbe non
      // esistere più: si torna all'ultima valida.
      const pagineMax = Math.max(
        1,
        Math.ceil(totaleRicevuto / (data.paginaSize ?? paginaSize))
      );
      if (pagina > pagineMax) setPagina(pagineMax);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento.");
    } finally {
      setLoading(false);
    }
  }, [cerca, filtroStato, pagina, paginaSize]);

  useEffect(() => {
    if (isAdmin) void carica();
  }, [isAdmin, carica]);

  // Allineamento manuale da Arca (solo clienti: i fornitori sono esclusi).
  const sincronizzaArca = useCallback(async () => {
    setSyncing(true);
    setErrore("");
    setEsitoSync("");
    try {
      const res = await fetch("/api/clienti/sync", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        result?: {
          total: number;
          inserted: number;
          updated: number;
          fornitoriEsclusi: number;
          fornitoriDisattivati: number;
          errors?: string[];
        };
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error ?? "Sincronizzazione non riuscita.");
      }
      const r = data.result;
      setEsitoSync(
        `Sync completata: ${r.total} clienti letti, ${r.inserted} nuovi, ` +
          `${r.updated} aggiornati, ${r.fornitoriEsclusi} fornitori esclusi` +
          (r.fornitoriDisattivati > 0
            ? ` (${r.fornitoriDisattivati} disattivati)`
            : "") +
          (r.errors && r.errors.length > 0
            ? `. Attenzione: ${r.errors.length} errori nei log.`
            : ".")
      );
      await carica();
    } catch (err) {
      setErrore(
        err instanceof Error ? err.message : "Sincronizzazione non riuscita."
      );
    } finally {
      setSyncing(false);
    }
  }, [carica]);

  // Invia un singolo cliente locale ad Arca: crea se non ha ancora un cd_cf,
  // aggiorna (PATCH) se è già collegato.
  const inviaClienteAdArca = useCallback(
    async (cliente: ClientePanoramica) => {
      const azione = cliente.arca_cd_cf ? "Aggiornare" : "Creare";
      if (
        !window.confirm(
          `${azione} «${cliente.ragione_sociale}» in Arca?`
        )
      ) {
        return;
      }
      setInvioArca(cliente.id);
      setErrore("");
      setEsitoArca("");
      try {
        const res = await fetch(`/api/clienti/${cliente.id}/arca`, {
          method: "POST",
        });
        const data = (await res.json().catch(() => ({}))) as {
          cd_cf?: string;
          avviso?: string | null;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? "Invio ad Arca non riuscito.");
        }
        setEsitoArca(
          `${cliente.ragione_sociale} inviato ad Arca: ${data.cd_cf}` +
            (data.avviso ? `. Avviso: ${data.avviso}` : ".")
        );
        await carica();
      } catch (err) {
        setErrore(
          err instanceof Error ? err.message : "Invio ad Arca non riuscito."
        );
      } finally {
        setInvioArca(null);
      }
    },
    [carica]
  );

  // Invia in blocco tutti i clienti attivi che non hanno ancora un codice Arca.
  const inviaTuttiAdArca = useCallback(async () => {
    if (daInviare === 0) return;
    if (
      !window.confirm(
        `Creare ${daInviare} clienti in Arca? Verranno consumati ${daInviare} codici cliente.`
      )
    ) {
      return;
    }
    setInvioArca("TUTTI");
    setErrore("");
    setEsitoArca("");
    try {
      const res = await fetch("/api/clienti/arca/nuovi", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        totale?: number;
        inviati?: number;
        errori?: { cliente: string; errore: string }[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Invio ad Arca non riuscito.");
      setEsitoArca(
        `${data.inviati ?? 0} clienti inviati ad Arca su ${data.totale ?? daInviare}.`
      );
      if (data.errori && data.errori.length > 0) {
        setErrore(data.errori.map((e) => `${e.cliente}: ${e.errore}`).join(" · "));
      }
      await carica();
    } catch (err) {
      setErrore(
        err instanceof Error ? err.message : "Invio ad Arca non riuscito."
      );
    } finally {
      setInvioArca(null);
    }
  }, [daInviare, carica]);

  const pagine = Math.max(1, Math.ceil(totale / paginaSize));

  if (caricamento) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <LoaderIcon className="h-8 w-8 animate-spin text-inchiostro" />
      </div>
    );
  }

  if (!operatore || !isAdmin) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-card border border-crema-contorno bg-white p-8 text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-crema-scuro text-caldo-testo">
            <LockClosedIcon className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold text-inchiostro">Area riservata</h2>
          <p className="mt-2 text-sm text-caldo-testo">
            La gestione clienti è accessibile solo con un account amministratore.
          </p>
          <Link
            href="/login?redirect=/clienti"
            className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-control bg-inchiostro px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo"
          >
            Vai al login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5">
      <div className="w-full">
        <PageHeader
          titolo="Clienti"
          sottotitolo="Anagrafica del database locale: i clienti senza codice Arca si inviano con «Invia ad Arca». La sincronizzazione importa solo i clienti (fornitori esclusi)."
          conteggio={totale}
          azioni={
            <>
              {daInviare > 0 && (
                <button
                  type="button"
                  onClick={() => void inviaTuttiAdArca()}
                  disabled={invioArca !== null || syncing || loading}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-control border border-stato-attesa-bordo bg-stato-attesa-bg px-3 py-2 text-xs font-semibold text-stato-attesa-testo transition-colors duration-200 hover:bg-stato-attesa-bg/70 disabled:cursor-not-allowed disabled:opacity-60"
                  title="Crea in Arca tutti i clienti locali che non hanno ancora un codice"
                >
                  {invioArca === "TUTTI" ? (
                    <LoaderIcon className="h-4 w-4 animate-spin" />
                  ) : (
                    <SendIcon className="h-4 w-4" />
                  )}
                  Invia ad Arca ({daInviare})
                </button>
              )}
              <button
                type="button"
                onClick={() => void sincronizzaArca()}
                disabled={syncing || loading || invioArca !== null}
                className="inline-flex cursor-pointer items-center gap-2 rounded-control border border-crema-contorno bg-white px-3 py-2 text-xs font-semibold text-inchiostro transition-colors duration-200 hover:bg-crema-scuro disabled:cursor-not-allowed disabled:opacity-60"
                title="Importa da Arca solo le anagrafiche cliente (i fornitori sono esclusi)"
              >
                {syncing ? (
                  <LoaderIcon className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshIcon className="h-4 w-4" />
                )}
                {syncing ? "Sincronizzo…" : "Sincronizza Arca"}
              </button>
              <button
                type="button"
                onClick={() => void carica()}
                disabled={loading}
                className="inline-flex cursor-pointer items-center gap-2 rounded-control bg-inchiostro px-3 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <LoaderIcon className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshIcon className="h-4 w-4" />
                )}
                Aggiorna
              </button>
            </>
          }
        />

        {esitoSync && (
          <div
            role="status"
            className="mb-4 rounded-control border border-stato-ok-bordo bg-stato-ok-bg p-3 text-sm font-medium text-stato-ok-testo"
          >
            {esitoSync}
          </div>
        )}

        {esitoArca && (
          <div
            role="status"
            className="mb-4 rounded-control border border-stato-ok-bordo bg-stato-ok-bg p-3 text-sm font-medium text-stato-ok-testo"
          >
            {esitoArca}
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setCerca(q);
              setPagina(1);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-caldo-testo" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Ragione sociale, referente, città, email, P.IVA…"
                className="w-64 rounded-control border border-crema-contorno bg-white py-1.5 pl-8 pr-3 text-xs text-inchiostro placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
              />
            </div>
            <button
              type="submit"
              className="cursor-pointer rounded-control border border-crema-contorno bg-white px-3 py-1.5 text-xs font-medium text-caldo-testo transition-colors duration-200 hover:text-inchiostro"
            >
              Cerca
            </button>
          </form>

          <select
            value={filtroStato}
            onChange={(e) => {
              setFiltroStato(e.target.value as "" | StatoClienteCommerciale);
              setPagina(1);
            }}
            aria-label="Filtra per stato cliente"
            className="rounded-control border border-crema-contorno bg-white px-3 py-1.5 text-xs text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
          >
            <option value="">Tutti gli stati</option>
            {(Object.keys(STATO_LABEL) as StatoClienteCommerciale[]).map((s) => (
              <option key={s} value={s}>
                {STATO_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        {errore && (
          <p
            role="alert"
            className="mb-4 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg p-3 text-sm text-stato-urgenza-testo"
          >
            {errore}
          </p>
        )}

        <div className="overflow-hidden rounded-card border border-crema-contorno bg-white">
          <SectionBar
            titolo="Elenco clienti"
            icona={UserIcon}
            conteggio={totale}
          />
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <LoaderIcon className="h-6 w-6 animate-spin text-inchiostro" />
            </div>
          ) : clienti.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-caldo-testo">
              Nessun cliente trovato.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-crema-bordo bg-crema-scuro text-[11px] uppercase tracking-wide text-caldo-testo">
                    <th className="px-5 py-3 font-medium">Cliente</th>
                    <th className="px-5 py-3 font-medium">Arca</th>
                    <th className="px-5 py-3 font-medium">Stato</th>
                    <th className="px-5 py-3 text-right font-medium">Ticket aperti</th>
                    <th className="px-5 py-3 text-right font-medium">Ore</th>
                    <th className="px-5 py-3 text-right font-medium">Questionari</th>
                    <th className="px-5 py-3 font-medium">Ultimo questionario</th>
                  </tr>
                </thead>
                <tbody>
                  {clienti.map((c) => (
                    <tr
                      key={c.id}
                      className="border-b border-crema-bordo transition-colors duration-200 last:border-0 hover:bg-crema-scuro"
                    >
                      <td className="px-5 py-3">
                        <Link
                          href={`/clienti/${c.id}`}
                          className="font-medium text-inchiostro underline-offset-2 hover:underline"
                        >
                          {c.ragione_sociale}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-caldo-testo">
                          {[c.nome_contatto, c.citta].filter(Boolean).join(" · ") || "—"}
                        </p>
                      </td>
                      <td className="px-5 py-3">
                        {c.arca_cd_cf ? (
                          <div className="flex flex-col items-start gap-1">
                            <span className="inline-flex items-center rounded-full border border-stato-ok-bordo bg-stato-ok-bg px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-stato-ok-testo">
                              Sincronizzato
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="tabular text-[10px] text-caldo-testo">
                                {c.arca_cd_cf}
                              </span>
                              <button
                                type="button"
                                onClick={() => void inviaClienteAdArca(c)}
                                disabled={invioArca !== null || syncing}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-control border border-crema-contorno bg-white px-1.5 py-0.5 text-[10px] font-medium text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-60"
                                title="Aggiorna questo cliente in Arca con i dati locali"
                              >
                                {invioArca === c.id ? (
                                  <LoaderIcon className="h-3 w-3 animate-spin" />
                                ) : (
                                  <RefreshIcon className="h-3 w-3" />
                                )}
                                Aggiorna
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col items-start gap-1">
                            <span className="inline-flex items-center rounded-full border border-stato-attesa-bordo bg-stato-attesa-bg px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-stato-attesa-testo">
                              Da inviare
                            </span>
                            <button
                              type="button"
                              onClick={() => void inviaClienteAdArca(c)}
                              disabled={invioArca !== null || syncing}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-control border border-stato-attesa-bordo bg-white px-1.5 py-0.5 text-[10px] font-semibold text-stato-attesa-testo transition-colors duration-200 hover:bg-stato-attesa-bg disabled:cursor-not-allowed disabled:opacity-60"
                              title="Crea questo cliente in Arca"
                            >
                              {invioArca === c.id ? (
                                <LoaderIcon className="h-3 w-3 animate-spin" />
                              ) : (
                                <SendIcon className="h-3 w-3" />
                              )}
                              Invia
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                            STATO_CLASSE[c.stato_cliente]
                          }`}
                        >
                          {STATO_LABEL[c.stato_cliente]}
                        </span>
                        <p className="mt-1 text-[10px] text-caldo-testo">
                          Priorità {PRIORITA_LABEL[c.priorita_commerciale]}
                          {c.settore ? ` · ${c.settore}` : ""}
                        </p>
                      </td>
                      <td className="tabular px-5 py-3 text-right text-inchiostro">
                        {c.ticket_aperti}
                      </td>
                      <td className="tabular px-5 py-3 text-right text-caldo-testo">
                        {minutiLabel(c.ore_minuti)}
                      </td>
                      <td className="tabular px-5 py-3 text-right text-inchiostro">
                        {c.questionari_compilati}
                      </td>
                      <td className="px-5 py-3 text-xs text-caldo-testo">
                        {dataBreve(c.ultimo_questionario)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totale > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-crema-bordo/70 px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs text-caldo-testo">
                <label htmlFor="clienti-pagina-size">Righe</label>
                <select
                  id="clienti-pagina-size"
                  value={paginaSize}
                  onChange={(e) => {
                    setPaginaSize(Number(e.target.value));
                    setPagina(1);
                  }}
                  className="rounded-control border border-crema-contorno bg-white px-2 py-1 text-xs text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                >
                  {[25, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <span className="tabular">
                  {(pagina - 1) * paginaSize + 1}–
                  {Math.min(pagina * paginaSize, totale)} di {totale}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagina <= 1 || loading}
                  onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  className="cursor-pointer rounded-full border border-white/70 bg-white/70 px-3 py-1.5 text-xs font-semibold text-caldo-testo shadow-sm transition-colors duration-200 hover:bg-white hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ‹ Prec
                </button>
                <span className="tabular text-xs font-medium text-caldo-testo">
                  Pagina {pagina} di {pagine}
                </span>
                <button
                  type="button"
                  disabled={pagina >= pagine || loading}
                  onClick={() => setPagina((p) => Math.min(pagine, p + 1))}
                  className="cursor-pointer rounded-full border border-white/70 bg-white/70 px-3 py-1.5 text-xs font-semibold text-caldo-testo shadow-sm transition-colors duration-200 hover:bg-white hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Succ ›
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
