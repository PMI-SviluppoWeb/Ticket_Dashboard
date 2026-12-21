"use client";

import { useCallback, useEffect, useState } from "react";
import type { CalendarioSorgente } from "@/lib/types";
import { PlusIcon, TrashIcon, XIcon } from "@/components/icons";
import { INPUT_CLASS, LABEL_CLASS } from "@/components/calendario/stili";

// ===========================================================================
// Pannello admin dei calendari esterni collegati (Fase 1: feed ICS read-only).
//
// La configurazione e' riservata agli admin: l'URL del feed e' una credenziale
// e il server non lo restituisce mai (la UI vede solo `ha_feed`). Qui si
// aggiungono/rimuovono sorgenti, si abilitano e si lancia l'import manuale.
// ===========================================================================

interface Props {
  operatori: { id: string; nome: string }[];
  onChiudi: () => void;
  // Chiamata dopo un import riuscito: il calendario deve rifare la fetch per
  // mostrare subito gli eventi appena importati.
  onImportato?: () => void;
  dentroModale?: boolean;
}

type TipoNuova = "ics" | "google_service_account" | "google_oauth";

interface FormNuova {
  nome: string;
  tipo: TipoNuova;
  feed_url: string;
  calendar_id: string;
  subject_email: string;
  owner: string;
  colore: string;
}

const FORM_VUOTO: FormNuova = {
  nome: "",
  tipo: "ics",
  feed_url: "",
  calendar_id: "",
  subject_email: "",
  owner: "",
  colore: "#2563EB",
};

function dataOra(iso: string | null): string {
  if (!iso) return "mai";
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

export default function PannelloSorgenti({ operatori, onChiudi, onImportato, dentroModale = false }: Props) {
  const [sorgenti, setSorgenti] = useState<CalendarioSorgente[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");
  const [esito, setEsito] = useState("");

  const [form, setForm] = useState<FormNuova>(FORM_VUOTO);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState<Record<string, boolean>>({});
  const [confermaDelete, setConfermaDelete] = useState<string | null>(null);

  const carica = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/calendari-sorgente", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);
      setSorgenti((data.sorgenti ?? []) as CalendarioSorgente[]);
      setErrore("");
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di caricamento.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carica();
  }, [carica]);

  const aggiungi = async () => {
    if (!form.nome.trim()) {
      setErrore("Il nome del calendario è obbligatorio.");
      return;
    }
    if (form.tipo === "ics" && !form.feed_url.trim()) {
      setErrore("Per un feed ICS serve l'URL segreto.");
      return;
    }
    if (form.tipo !== "ics" && !form.calendar_id.trim()) {
      setErrore("Per un calendario Google serve l'ID del calendario.");
      return;
    }
    setSaving(true);
    setErrore("");
    setEsito("");
    try {
      const res = await fetch("/api/calendari-sorgente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: form.nome.trim(),
          tipo: form.tipo,
          feed_url: form.tipo === "ics" ? form.feed_url.trim() : null,
          calendar_id: form.tipo !== "ics" ? form.calendar_id.trim() || "primary" : null,
          subject_email:
            form.tipo === "google_service_account" ? form.subject_email.trim() || null : null,
          owner_operatore_id: form.owner || null,
          colore: form.colore,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);
      setForm(FORM_VUOTO);
      setEsito("Calendario aggiunto. Premi «Sincronizza» per importare gli eventi.");
      await carica();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di salvataggio.");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (s: CalendarioSorgente) => {
    setErrore("");
    try {
      const res = await fetch(`/api/calendari-sorgente/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ abilitato: !s.abilitato }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);
      await carica();
      onImportato?.();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di aggiornamento.");
    }
  };

  const cambiaDirezione = async (
    s: CalendarioSorgente,
    direzione: "import" | "bidirezionale"
  ) => {
    setErrore("");
    try {
      const res = await fetch(`/api/calendari-sorgente/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direzione }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);
      await carica();
      onImportato?.();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di aggiornamento.");
    }
  };

  const sincronizza = async (s: CalendarioSorgente) => {
    setSyncing((m) => ({ ...m, [s.id]: true }));
    setErrore("");
    setEsito("");
    try {
      const res = await fetch(`/api/calendari-sorgente/${s.id}/sync`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);
      const e = data.esito as { eventi?: number; rimossi?: number; errore?: string | null };
      if (e?.errore) {
        setErrore(`«${s.nome}»: ${e.errore}`);
      } else {
        setEsito(
          `«${s.nome}»: ${e?.eventi ?? 0} eventi importati` +
            (e?.rimossi ? `, ${e.rimossi} rimossi.` : ".")
        );
      }
      await carica();
      onImportato?.();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di import.");
    } finally {
      setSyncing((m) => ({ ...m, [s.id]: false }));
    }
  };

  const elimina = async (id: string) => {
    setErrore("");
    try {
      const res = await fetch(`/api/calendari-sorgente/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Errore ${res.status}`);
      setConfermaDelete(null);
      setEsito("Calendario rimosso.");
      await carica();
      onImportato?.();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore di eliminazione.");
    }
  };

  return (
    <div className={dentroModale ? "space-y-4" : "mb-4 rounded-panel border border-crema-contorno bg-white p-4"}>
      {dentroModale ? (
        <p className="text-xs leading-relaxed text-caldo-testo">
          Collega feed ICS o calendari Google. Gli eventi esterni compaiono nel
          calendario in <strong>sola lettura</strong>; per i Google bidirezionali
          puoi modificarli dall&apos;app.
        </p>
      ) : (
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-inchiostro">Calendari collegati</h3>
            <p className="text-xs text-caldo-testo">
              Fase 1: import in <strong>sola lettura</strong> da feed ICS/iCal. Gli
              eventi esterni compaiono nel calendario ma non sono modificabili
              (in futuro arriverà il two-way).
            </p>
          </div>
          <button
            type="button"
            onClick={onChiudi}
            className="flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-crema-contorno bg-white px-3 py-1.5 text-xs font-semibold text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro"
          >
            <XIcon className="h-3.5 w-3.5" />
            Chiudi
          </button>
        </div>
      )}

      {(errore || esito) && (
        <p
          className={`mb-3 rounded-control border px-3 py-2 text-xs font-medium ${
            errore
              ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
              : "border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo"
          }`}
        >
          {errore || esito}
        </p>
      )}

      {/* Nuova sorgente */}
      <div className="mb-4 rounded-control border border-crema-bordo bg-crema-scuro p-3">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
          Aggiungi calendario
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLASS}>Nome</label>
            <input
              value={form.nome}
              onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
              placeholder="Es. Calendario commerciale"
              maxLength={120}
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label className={LABEL_CLASS}>Tipo</label>
            <select
              value={form.tipo}
              onChange={(e) => {
                const tipo = e.target.value as TipoNuova;
                setForm((f) => ({
                  ...f,
                  tipo,
                  // Per Google il default del calendario personale e' "primary".
                  calendar_id:
                    tipo !== "ics" && !f.calendar_id.trim() ? "primary" : f.calendar_id,
                }));
              }}
              className={INPUT_CLASS}
            >
              <option value="ics">Feed ICS/iCal (qualsiasi provider)</option>
              <option value="google_service_account">
                Google Calendar (service account)
              </option>
              <option value="google_oauth">
                Google Calendar (collega account dell&apos;operatore)
              </option>
            </select>
          </div>
          <div>
            <label className={LABEL_CLASS}>Proprietario (opzionale)</label>
            <select
              value={form.owner}
              onChange={(e) => setForm((f) => ({ ...f, owner: e.target.value }))}
              className={INPUT_CLASS}
            >
              <option value="">Condiviso / non assegnato</option>
              {operatori.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <div>
              <label className={LABEL_CLASS}>Colore</label>
              <input
                type="color"
                value={form.colore}
                onChange={(e) => setForm((f) => ({ ...f, colore: e.target.value }))}
                aria-label="Colore del calendario"
                className="h-9 w-14 cursor-pointer rounded-control border border-crema-contorno bg-white p-1"
              />
            </div>
            <button
              type="button"
              onClick={aggiungi}
              disabled={saving}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-inchiostro px-3.5 text-xs font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              {saving ? "Salvataggio…" : "Aggiungi"}
            </button>
          </div>

          {form.tipo === "ics" ? (
            <div className="sm:col-span-2">
              <label className={LABEL_CLASS}>URL segreto del feed iCal</label>
              <input
                value={form.feed_url}
                onChange={(e) => setForm((f) => ({ ...f, feed_url: e.target.value }))}
                placeholder="https://calendar.google.com/calendar/ical/.../basic.ics"
                className={INPUT_CLASS}
              />
              <p className="mt-1 text-[10px] text-caldo-testo">
                Google Calendar → Impostazioni calendario → «Indirizzo segreto in
                formato iCal». L&apos;URL è salvato cifrato e non viene mai mostrato.
              </p>
            </div>
          ) : (
            <>
              <div>
                <label className={LABEL_CLASS}>ID calendario Google</label>
                <input
                  value={form.calendar_id}
                  onChange={(e) => setForm((f) => ({ ...f, calendar_id: e.target.value }))}
                  placeholder="primary oppure id del calendario"
                  className={INPUT_CLASS}
                />
              </div>
              {form.tipo === "google_service_account" && (
                <div>
                  <label className={LABEL_CLASS}>Impersona utente (opzionale)</label>
                  <input
                    value={form.subject_email}
                    onChange={(e) => setForm((f) => ({ ...f, subject_email: e.target.value }))}
                    placeholder="nome@azienda.it (solo Workspace con delega)"
                    className={INPUT_CLASS}
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <p className="text-[10px] text-caldo-testo">
                  {form.tipo === "google_service_account"
                    ? "Usa il service account già configurato per l'export. Se il calendario è condiviso con l'email del service account, lascia vuoto «Impersona utente». Su Workspace, con la domain-wide delegation attiva, indica l'email dell'operatore."
                    : "Dopo aver aggiunto la sorgente, premi «Collega Google» nella riga qui sotto e autorizza l'account: il calendario personale verrà letto in sola lettura."}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Elenco */}
      {loading ? (
        <p className="py-4 text-xs text-caldo-testo">Caricamento…</p>
      ) : sorgenti.length === 0 ? (
        <p className="py-4 text-center text-xs text-caldo-testo">
          Nessun calendario collegato. Aggiungine uno qui sopra.
        </p>
      ) : (
        <ul className="divide-y divide-crema-bordo">
          {sorgenti.map((s) => (
            <li key={s.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className="mt-1 h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: s.colore }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-semibold text-inchiostro">
                      <span className="truncate">{s.nome}</span>
                      <span className="rounded-full bg-crema-scuro px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-caldo-testo">
                        {s.tipo === "ics"
                          ? "ICS"
                          : s.tipo === "google_service_account"
                            ? "Google"
                            : s.tipo === "google_oauth"
                              ? "Google OAuth"
                              : s.tipo}
                      </span>
                      {!s.abilitato && (
                        <span className="rounded-full bg-stato-attesa-bg px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-stato-attesa-testo">
                          disattivato
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11px] text-caldo-testo">
                      {s.owner_nome ?? "Condiviso"}
                      {s.tipo !== "ics" && s.calendar_id ? ` · ${s.calendar_id}` : ""}
                      {s.tipo === "google_service_account" && s.subject_email
                        ? ` · come ${s.subject_email}`
                        : ""}
                      {s.tipo === "google_oauth" && !s.ha_oauth ? " · non collegato" : ""}
                      {" · ultimo import: "}
                      {dataOra(s.ultimo_sync)}
                    </p>
                    {s.ultimo_errore && (
                      <p className="mt-0.5 break-words text-[11px] text-stato-urgenza-testo">
                        {s.ultimo_errore}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <label className="flex cursor-pointer items-center gap-1 text-[11px] font-medium text-caldo-testo">
                    <input
                      type="checkbox"
                      checked={s.abilitato}
                      onChange={() => void toggle(s)}
                      className="h-3.5 w-3.5 cursor-pointer rounded border-crema-contorno accent-inchiostro"
                    />
                    attivo
                  </label>
                  {s.tipo !== "ics" && (
                    <select
                      value={s.direzione === "bidirezionale" ? "bidirezionale" : "import"}
                      onChange={(e) =>
                        void cambiaDirezione(
                          s,
                          e.target.value as "import" | "bidirezionale"
                        )
                      }
                      aria-label="Direzione della sincronizzazione"
                      title="Solo import = lettura; Bidirezionale = modifica dall'app"
                      className="cursor-pointer rounded-full border border-crema-contorno bg-white px-2 py-1 text-[11px] font-semibold text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                    >
                      <option value="import">Solo import</option>
                      <option value="bidirezionale">Bidirezionale</option>
                    </select>
                  )}
                  {s.tipo === "google_oauth" &&
                    (s.ha_oauth ? (
                      <span className="rounded-full border border-stato-ok-bordo bg-stato-ok-bg px-2.5 py-1 text-[11px] font-semibold text-stato-ok-testo">
                        Collegato
                      </span>
                    ) : (
                      <a
                        href={`/api/calendari-sorgente/${s.id}/oauth/start`}
                        className="cursor-pointer rounded-full bg-inchiostro px-2.5 py-1 text-[11px] font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo"
                      >
                        Collega Google
                      </a>
                    ))}
                  <button
                    type="button"
                    onClick={() => void sincronizza(s)}
                    disabled={syncing[s.id]}
                    className="cursor-pointer rounded-full border border-crema-contorno bg-white px-2.5 py-1 text-[11px] font-semibold text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {syncing[s.id] ? "Import…" : "Sincronizza"}
                  </button>
                  {confermaDelete === s.id ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void elimina(s.id)}
                        className="cursor-pointer rounded-full bg-pericolo px-2.5 py-1 text-[11px] font-semibold text-white transition-colors duration-200 hover:bg-pericolo-scuro"
                      >
                        Sì, elimina
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfermaDelete(null)}
                        className="cursor-pointer rounded-full border border-crema-contorno px-2.5 py-1 text-[11px] font-medium text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro"
                      >
                        No
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfermaDelete(s.id)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-pericolo/10 px-2.5 py-1 text-[11px] font-semibold text-pericolo transition-colors duration-200 hover:bg-pericolo/20"
                    >
                      <TrashIcon className="h-3 w-3" />
                      Elimina
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
