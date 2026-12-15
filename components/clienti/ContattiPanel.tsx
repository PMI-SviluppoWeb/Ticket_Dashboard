"use client";

import { useCallback, useEffect, useState } from "react";
import { LoaderIcon, MailIcon, PlusIcon, TrashIcon } from "@/components/icons";
import type { ContattoCliente } from "@/lib/types";

interface Props {
  clienteId: string;
  clienteArca: boolean;
  emailArca: string | null;
  onCambia?: () => void;
}

// Corrispondenze locali contatto email -> anagrafica Arca del cliente.
// Non scrive su Arca: aggiunge/rimuove solo email riconosciute dall'app.
export default function ContattiPanel({
  clienteId,
  clienteArca,
  emailArca,
  onCambia,
}: Props) {
  const [contatti, setContatti] = useState<ContattoCliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");
  const [esito, setEsito] = useState("");
  const [email, setEmail] = useState("");
  const [nome, setNome] = useState("");
  const [note, setNote] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [conflitto, setConflitto] = useState<{
    email: string;
    ragione_sociale: string;
  } | null>(null);

  const carica = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/clienti/${clienteId}/contatti`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as {
        contatti?: ContattoCliente[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento.");
      setContatti(data.contatti ?? []);
      setErrore("");
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento.");
    } finally {
      setLoading(false);
    }
  }, [clienteId]);

  useEffect(() => {
    void carica();
  }, [carica]);

  async function aggiungi(sovrascrivi = false) {
    if (!email.trim()) return;
    setSalvando(true);
    setErrore("");
    setEsito("");
    try {
      const res = await fetch(`/api/clienti/${clienteId}/contatti`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          nome: nome.trim() || undefined,
          note: note.trim() || undefined,
          sovrascrivi,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        conflitto?: { cliente_id: string; ragione_sociale: string } | null;
        spostato?: boolean;
      };
      if (res.status === 409 && data.conflitto) {
        setConflitto({
          email: email.trim(),
          ragione_sociale: data.conflitto.ragione_sociale,
        });
        setErrore(data.error ?? "Email già collegata a un'altra anagrafica.");
        return;
      }
      if (!res.ok) throw new Error(data.error ?? "Salvataggio non riuscito.");
      setEmail("");
      setNome("");
      setNote("");
      setConflitto(null);
      setEsito(
        data.spostato
          ? "Corrispondenza spostata su questa anagrafica."
          : "Contatto collegato."
      );
      await carica();
      onCambia?.();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Salvataggio non riuscito.");
    } finally {
      setSalvando(false);
    }
  }

  async function rimuovi(contatto: ContattoCliente) {
    if (
      !window.confirm(
        `Rimuovere la corrispondenza ${contatto.email}? I ticket già collegati restano invariati.`
      )
    ) {
      return;
    }
    setErrore("");
    setEsito("");
    try {
      const res = await fetch(
        `/api/clienti/${clienteId}/contatti/${contatto.id}`,
        { method: "DELETE" }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Eliminazione non riuscita.");
      setContatti((prev) => prev.filter((c) => c.id !== contatto.id));
      setEsito("Contatto rimosso.");
      onCambia?.();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Eliminazione non riuscita.");
    }
  }

  const inputClass =
    "w-full rounded-control border border-crema-contorno bg-white px-3 py-2 text-sm text-inchiostro placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro";

  return (
    <div className="space-y-4">
      <section className="rounded-card border border-crema-contorno bg-white p-4">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-caldo-testo">
          <MailIcon className="h-4 w-4" />
          Email anagrafica Arca
        </p>
        {emailArca ? (
          <p className="break-all text-sm font-medium text-inchiostro">{emailArca}</p>
        ) : (
          <p className="text-sm text-caldo-testo">Nessuna email presente nell&apos;anagrafica Arca.</p>
        )}
        <p className="mt-1 text-[11px] text-caldo-testo">
          Questa email arriva dalla sincronizzazione Arca e non si modifica da qui.
        </p>
      </section>

      <section className="rounded-card border border-crema-contorno bg-white p-4">
        <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-caldo-testo">
          <MailIcon className="h-4 w-4" />
          Contatti collegati ({contatti.length})
        </p>
        <p className="mb-3 text-sm text-caldo-testo">
          Email di operatori o referenti che devono essere riconosciute come questo cliente
          nei prossimi ticket. La corrispondenza resta solo nel nostro database.
        </p>

        {!clienteArca && (
          <div className="mb-3 rounded-control border border-stato-attesa-bordo bg-stato-attesa-bg p-3 text-xs font-medium text-stato-attesa-testo">
            Questo cliente non è ancora collegato ad un&apos;anagrafica Arca: invialo ad Arca
            dalla pagina Clienti prima di aggiungere corrispondenze.
          </div>
        )}

        {errore && (
          <p role="alert" className="mb-3 text-xs font-medium text-pericolo">
            {errore}
          </p>
        )}
        {esito && (
          <p role="status" className="mb-3 text-xs font-medium text-stato-ok-testo">
            {esito}
          </p>
        )}

        {loading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-caldo-testo">
            <LoaderIcon className="h-4 w-4 animate-spin" />
            Caricamento contatti...
          </div>
        ) : contatti.length === 0 ? (
          <p className="rounded-control border border-dashed border-crema-contorno p-4 text-center text-sm text-caldo-testo">
            Nessun contatto collegato oltre all&apos;email anagrafica.
          </p>
        ) : (
          <ul className="divide-y divide-crema-bordo rounded-control border border-crema-contorno">
            {contatti.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="break-all text-sm font-semibold text-inchiostro">{c.email}</p>
                  {c.nome && <p className="text-xs text-caldo-testo">{c.nome}</p>}
                  {c.note && <p className="mt-0.5 text-[11px] text-caldo-testo">{c.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => void rimuovi(c)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-crema-contorno px-2.5 py-1 text-[11px] font-medium text-caldo-testo transition hover:border-stato-urgenza-bordo hover:bg-stato-urgenza-bg hover:text-stato-urgenza-testo"
                  aria-label={`Rimuovi ${c.email}`}
                >
                  <TrashIcon className="h-3 w-3" />
                  Rimuovi
                </button>
              </li>
            ))}
          </ul>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void aggiungi(false);
          }}
          className="mt-4 space-y-2 border-t border-crema-bordo pt-4"
        >
          <p className="text-xs font-semibold text-caldo-testo">Aggiungi contatto</p>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setConflitto(null);
              }}
              placeholder="referente@azienda.it"
              disabled={!clienteArca || salvando}
              className={inputClass}
              aria-label="Email del contatto"
            />
            <input
              type="text"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome referente (opzionale)"
              disabled={!clienteArca || salvando}
              className={inputClass}
              aria-label="Nome del contatto"
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (opzionale)"
              disabled={!clienteArca || salvando}
              className={inputClass}
              aria-label="Note del contatto"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!clienteArca || salvando || !email.trim()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-control bg-inchiostro px-3 py-2 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
            >
              {salvando ? (
                <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PlusIcon className="h-3.5 w-3.5" />
              )}
              Collega contatto
            </button>
            {conflitto && (
              <button
                type="button"
                disabled={salvando}
                onClick={() => void aggiungi(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-stato-attesa-bordo bg-stato-attesa-bg px-3 py-2 text-xs font-semibold text-stato-attesa-testo transition hover:bg-stato-attesa-bg/70 disabled:opacity-50"
              >
                Sposta {conflitto.email} da {conflitto.ragione_sociale} a questo cliente
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
