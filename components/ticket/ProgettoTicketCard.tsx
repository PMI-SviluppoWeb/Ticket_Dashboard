"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Modal from "@/components/ui/Modal";
import { FolderIcon, LoaderIcon, PlusIcon, SearchIcon } from "@/components/icons";
import type {
  Cliente,
  Priorita,
  ProgettoCollegatoTicket,
  ProgettoListRow,
  Ticket,
} from "@/lib/types";

interface ProgettoTicketCardProps {
  ticket: Ticket;
  operatori: Array<{ id: string; nome: string; ruolo?: string }>;
}

interface FormProgettoTicket {
  nome: string;
  descrizione: string;
  cliente_id: string;
  priorita: Priorita;
  responsabile: string;
  persone: string[];
  data_inizio: string;
  data_fine: string;
  note: string;
}

const INPUT_CLASS =
  "w-full rounded-control border border-crema-contorno bg-white px-3 py-2 text-xs text-inchiostro placeholder-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro";
const LABEL_CLASS =
  "mb-1 block text-[10px] font-semibold uppercase tracking-wider text-caldo-testo";

function formDaTicket(ticket: Ticket): FormProgettoTicket {
  const assegnatari =
    ticket.assegnatari && ticket.assegnatari.length > 0
      ? ticket.assegnatari
      : ticket.operatore
        ? [{ id: "", nome: ticket.operatore }]
        : [];
  return {
    nome: (ticket.sommario_problema || `Progetto ${ticket.cliente}`).slice(0, 160),
    descrizione: ticket.descrizione_dettagliata ?? "",
    cliente_id: ticket.cliente_id ?? "",
    priorita: ticket.priorita,
    responsabile: assegnatari[0]?.nome ?? "",
    persone: assegnatari.slice(1).map((a) => a.nome),
    data_inizio: "",
    data_fine: ticket.data_scadenza ? `${ticket.data_scadenza}T18:00` : "",
    note: `Creato dal ticket ${ticket.numero}`,
  };
}

export default function ProgettoTicketCard({ ticket, operatori }: ProgettoTicketCardProps) {
  const [progetti, setProgetti] = useState<ProgettoCollegatoTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");

  const [mostraForm, setMostraForm] = useState(false);
  const [form, setForm] = useState<FormProgettoTicket>(() => formDaTicket(ticket));
  const [clienti, setClienti] = useState<Cliente[]>([]);
  const [caricandoClienti, setCaricandoClienti] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [formErrore, setFormErrore] = useState("");
  const [creatoId, setCreatoId] = useState<string | null>(null);

  const [mostraCerca, setMostraCerca] = useState(false);
  const [qProgetto, setQProgetto] = useState("");
  const [risultati, setRisultati] = useState<ProgettoListRow[]>([]);
  const [cercando, setCercando] = useState(false);
  const [collegandoId, setCollegandoId] = useState<string | null>(null);

  const caricaProgetti = useCallback(async () => {
    setLoading(true);
    setErrore("");
    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(ticket.id)}/progetti`, {
        cache: "no-store",
      });
      const data = (await res.json()) as {
        progetti?: ProgettoCollegatoTicket[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento dei progetti.");
      setProgetti(data.progetti ?? []);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento dei progetti.");
    } finally {
      setLoading(false);
    }
  }, [ticket.id]);

  useEffect(() => {
    void caricaProgetti();
  }, [caricaProgetti]);

  const caricaClienti = useCallback(async () => {
    if (clienti.length > 0) return;
    setCaricandoClienti(true);
    try {
      const res = await fetch("/api/clienti?limit=500", { cache: "no-store" });
      const data = (await res.json()) as { clienti?: Cliente[] };
      const lista = data.clienti ?? [];
      setClienti(lista);
      setForm((prev) => {
        if (prev.cliente_id) return prev;
        const match = lista.find(
          (c) => c.ragione_sociale.toLowerCase() === ticket.cliente.toLowerCase()
        );
        return match ? { ...prev, cliente_id: match.id } : prev;
      });
    } catch {
      // Il cliente resta selezionabile a mano se la lista non arriva.
    } finally {
      setCaricandoClienti(false);
    }
  }, [clienti.length, ticket.cliente]);

  const apriForm = () => {
    setForm(formDaTicket(ticket));
    setFormErrore("");
    setMostraForm(true);
    void caricaClienti();
  };

  const salvaProgetto = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormErrore("");
    if (!form.nome.trim()) {
      setFormErrore("Il nome del progetto è obbligatorio.");
      return;
    }
    if (!form.cliente_id) {
      setFormErrore("Seleziona un cliente dall'elenco.");
      return;
    }
    setSalvando(true);
    try {
      const res = await fetch(`/api/tickets/${encodeURIComponent(ticket.id)}/progetti`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: form.nome,
          descrizione: form.descrizione || null,
          cliente_id: form.cliente_id,
          priorita: form.priorita,
          responsabile: form.responsabile || null,
          persone: form.persone,
          data_inizio: form.data_inizio || null,
          data_fine: form.data_fine || null,
          note: form.note || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        progetto?: { id: string };
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Creazione progetto non riuscita.");
      setCreatoId(data.progetto?.id ?? null);
      setMostraForm(false);
      await caricaProgetti();
    } catch (err) {
      setFormErrore(err instanceof Error ? err.message : "Creazione progetto non riuscita.");
    } finally {
      setSalvando(false);
    }
  };

  // Ricerca progetto esistente da collegare.
  useEffect(() => {
    if (!mostraCerca) return;
    const q = qProgetto.trim();
    if (!q) {
      setRisultati([]);
      setCercando(false);
      return;
    }
    let vivo = true;
    setCercando(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/progetti?q=${encodeURIComponent(q)}&paginaSize=10`,
          { cache: "no-store" }
        );
        const data = (await res.json()) as { progetti?: ProgettoListRow[] };
        if (vivo) setRisultati(data.progetti ?? []);
      } catch {
        if (vivo) setRisultati([]);
      } finally {
        if (vivo) setCercando(false);
      }
    }, 250);
    return () => {
      vivo = false;
      window.clearTimeout(timer);
    };
  }, [mostraCerca, qProgetto]);

  const collegaProgetto = async (progettoId: string) => {
    setCollegandoId(progettoId);
    setErrore("");
    try {
      const res = await fetch(`/api/progetti/${encodeURIComponent(progettoId)}/tickets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket_id: ticket.id }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Collegamento non riuscito.");
      setMostraCerca(false);
      setQProgetto("");
      setRisultati([]);
      await caricaProgetti();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Collegamento non riuscito.");
    } finally {
      setCollegandoId(null);
    }
  };

  const collegatiIds = new Set(progetti.map((p) => p.id));

  return (
    <section className="rounded-card border border-white/70 bg-white/80 p-4 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stato-info-bg text-stato-info-testo ring-1 ring-stato-info-bordo">
            <FolderIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold tracking-tight text-inchiostro">
              Progetto
            </h2>
            <p className="text-xs text-caldo-testo">Collega o crea un progetto da questo ticket</p>
          </div>
        </div>
        <button
          type="button"
          onClick={apriForm}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-inchiostro px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-inchiostro-profondo"
        >
          <PlusIcon className="h-3 w-3" />
          Crea progetto
        </button>
      </div>

      {errore && (
        <p
          role="alert"
          className="mt-3 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-[11px] font-medium text-stato-urgenza-testo"
        >
          {errore}
        </p>
      )}

      <div className="mt-3 space-y-2">
        {loading ? (
          <p className="flex items-center gap-2 text-xs text-caldo-testo">
            <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
            Caricamento progetti...
          </p>
        ) : progetti.length === 0 ? (
          <p className="text-xs text-caldo-testo">
            Nessun progetto collegato. Crea un progetto da questo ticket per tenere traccia del
            lavoro e agganciare altri ticket.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {progetti.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/progetti/${p.id}`}
                  className={`flex items-center justify-between gap-2 rounded-control border px-3 py-2 text-xs transition hover:bg-crema-scuro ${
                    creatoId === p.id
                      ? "border-stato-ok-bordo bg-stato-ok-bg/60"
                      : "border-crema-contorno bg-white"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-inchiostro">
                      {p.nome}
                    </span>
                    <span className="block truncate text-[10px] text-caldo-testo">
                      {p.codice} · {p.cliente_ragione_sociale} · {p.stato}
                    </span>
                  </span>
                  <span className="shrink-0 text-[10px] font-semibold text-stato-info-testo">
                    Apri →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-3 border-t border-crema-bordo pt-2">
        <button
          type="button"
          onClick={() => setMostraCerca((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-caldo-testo transition hover:text-inchiostro"
        >
          <SearchIcon className="h-3 w-3" />
          {mostraCerca ? "Chiudi ricerca progetto" : "Collega a progetto esistente"}
        </button>
        {mostraCerca && (
          <div className="mt-2 space-y-2">
            <input
              value={qProgetto}
              onChange={(e) => setQProgetto(e.target.value)}
              placeholder="Cerca progetto per nome o codice..."
              className={INPUT_CLASS}
            />
            {cercando ? (
              <p className="flex items-center gap-1.5 text-[11px] text-caldo-testo">
                <LoaderIcon className="h-3 w-3 animate-spin" />
                Ricerca...
              </p>
            ) : risultati.length > 0 ? (
              <ul className="max-h-40 space-y-1 overflow-y-auto">
                {risultati.map((p) => {
                  const gia = collegatiIds.has(p.id);
                  return (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-control border border-crema-contorno bg-white px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-inchiostro">
                          {p.nome}
                        </span>
                        <span className="block truncate text-[10px] text-caldo-testo">
                          {p.codice} · {p.cliente_ragione_sociale}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={gia || collegandoId !== null}
                        onClick={() => void collegaProgetto(p.id)}
                        className="shrink-0 cursor-pointer rounded-full bg-inchiostro px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {gia ? "Collegato" : collegandoId === p.id ? "Collego…" : "Collega"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : qProgetto.trim() ? (
              <p className="text-[11px] text-caldo-testo">Nessun progetto trovato.</p>
            ) : null}
          </div>
        )}
      </div>

      <Modal
        open={mostraForm}
        onClose={() => {
          if (!salvando) setMostraForm(false);
        }}
        title="Crea progetto dal ticket"
        eyebrow={ticket.numero}
        icon={<FolderIcon className="h-4 w-4" />}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMostraForm(false)}
              disabled={salvando}
              className="cursor-pointer rounded-full border border-crema-contorno bg-white px-3.5 py-1.5 text-xs font-medium text-caldo-testo transition hover:bg-crema-scuro disabled:opacity-50"
            >
              Annulla
            </button>
            <button
              type="submit"
              form="form-progetto-da-ticket"
              disabled={salvando}
              className="cursor-pointer rounded-full bg-inchiostro px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
            >
              {salvando ? "Creo…" : "Crea progetto"}
            </button>
          </div>
        }
      >
        <form id="form-progetto-da-ticket" onSubmit={salvaProgetto} className="space-y-3">
          {formErrore && (
            <p
              role="alert"
              className="rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
            >
              {formErrore}
            </p>
          )}
          <div>
            <label className={LABEL_CLASS} htmlFor="pt-nome">
              Nome *
            </label>
            <input
              id="pt-nome"
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              className={INPUT_CLASS}
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={LABEL_CLASS} htmlFor="pt-cliente">
                Cliente *
              </label>
              <select
                id="pt-cliente"
                value={form.cliente_id}
                onChange={(e) => setForm({ ...form, cliente_id: e.target.value })}
                className={INPUT_CLASS}
                required
              >
                <option value="">
                  {caricandoClienti ? "Caricamento clienti…" : "Seleziona un cliente…"}
                </option>
                {clienti.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.ragione_sociale}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="pt-priorita">
                Priorità
              </label>
              <select
                id="pt-priorita"
                value={form.priorita}
                onChange={(e) =>
                  setForm({ ...form, priorita: e.target.value as Priorita })
                }
                className={INPUT_CLASS}
              >
                <option value="BASSA">Bassa</option>
                <option value="MEDIA">Media</option>
                <option value="ALTA">Alta</option>
              </select>
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS} htmlFor="pt-descrizione">
              Descrizione
            </label>
            <textarea
              id="pt-descrizione"
              value={form.descrizione}
              onChange={(e) => setForm({ ...form, descrizione: e.target.value })}
              rows={4}
              className={`${INPUT_CLASS} resize-y`}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className={LABEL_CLASS} htmlFor="pt-responsabile">
                Responsabile
              </label>
              <select
                id="pt-responsabile"
                value={form.responsabile}
                onChange={(e) => setForm({ ...form, responsabile: e.target.value })}
                className={INPUT_CLASS}
              >
                <option value="">Nessuno</option>
                {operatori.map((o) => (
                  <option key={o.id} value={o.nome}>
                    {o.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="pt-inizio">
                Data inizio
              </label>
              <input
                id="pt-inizio"
                type="datetime-local"
                value={form.data_inizio}
                onChange={(e) => setForm({ ...form, data_inizio: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS} htmlFor="pt-fine">
                Data fine
              </label>
              <input
                id="pt-fine"
                type="datetime-local"
                value={form.data_fine}
                onChange={(e) => setForm({ ...form, data_fine: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS} htmlFor="pt-note">
              Note
            </label>
            <textarea
              id="pt-note"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              rows={2}
              className={`${INPUT_CLASS} resize-y`}
            />
          </div>
        </form>
      </Modal>
    </section>
  );
}
