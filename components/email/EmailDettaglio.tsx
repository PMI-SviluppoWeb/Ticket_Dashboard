"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  LoaderIcon,
  MailIcon,
  PaperclipIcon,
  RotateCcwIcon,
  SendIcon,
} from "@/components/icons";

export type AzioneEmail =
  | "crea_ticket"
  | "aggancia"
  | "ignora"
  | "recupera"
  | "gestisci"
  | "ripristina";

export interface EmailListRow {
  id: string;
  message_id: string;
  from_email: string;
  from_nome: string | null;
  subject: string;
  body_preview: string | null;
  ticket_id: string | null;
  ticket_suggerito_id: string | null;
  numero_ticket: string | null;
  numero_ticket_suggerito: string | null;
  thread_root_id?: string | null;
  thread_count?: number;
  casella_id: string | null;
  casella_etichetta: string | null;
  casella_indirizzo: string | null;
  stato: string;
  stato_triage: string | null;
  esito_ai: string | null;
  confidenza: number | null;
  motivo: string | null;
  correzione_umana: string | null;
  data_creazione: string;
  gestita_il?: string | null;
  gestito_da?: string | null;
  ha_allegati?: boolean;
  inviata?: boolean;
  destinatario?: string | null;
}

export interface MessaggioThreadEmail {
  id: string;
  message_id: string;
  from_email: string;
  from_nome: string | null;
  subject: string;
  body_text: string;
  body_preview: string | null;
  data_creazione: string;
  e_risposta: boolean;
  inviata?: boolean;
  allegati: Array<{
    id: string;
    nome_originale: string;
    dimensione: number;
    tipo_mime: string;
  }>;
}

export interface TicketSuggeritoEmail {
  id: string;
  numero: string;
  sommario_problema: string;
  stato: string;
  data_aggiornamento: string;
  origine: "email" | "cliente";
}

export interface DettaglioEmail extends EmailListRow {
  body_text: string;
  body_html?: string | null;
  body_html_disponibile?: boolean;
  html_convertito?: boolean;
  in_reply_to?: string | null;
  riferimenti?: string | null;
  corretto_da?: string | null;
  thread?: MessaggioThreadEmail[];
  ticket_suggeriti?: TicketSuggeritoEmail[];
}

interface Props {
  riga: EmailListRow | null;
  email: DettaglioEmail | null;
  caricando: boolean;
  errore: string;
  busy: boolean;
  onAzione: (azione: AzioneEmail, ticketId?: string) => Promise<boolean>;
  onRispondi: (dettaglio: DettaglioEmail) => void;
  onBack?: () => void;
}

const pad = (n: number) => String(n).padStart(2, "0");

function quando(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function badgeDi(r: EmailListRow): { label: string; classe: string } {
  if (r.inviata) {
    return {
      label: "Inviata",
      classe: "bg-stato-info-bg border-stato-info-bordo text-stato-info-testo",
    };
  }
  const esito =
    r.stato_triage ??
    (r.stato === "processata" ? "ticket" : r.stato === "ignorata" ? "ignora" : null);
  if (esito === "ticket") {
    return {
      label: "Ticket",
      classe: "bg-stato-ok-bg border-stato-ok-bordo text-stato-ok-testo",
    };
  }
  if (esito === "ignora") {
    return {
      label: "Ignorata",
      classe: "bg-stato-neutro-bg border-stato-neutro-bordo text-stato-neutro-testo",
    };
  }
  return {
    label: "Da verificare",
    classe: "bg-stato-urgenza-bg border-stato-urgenza-bordo text-stato-urgenza-testo",
  };
}

export default function EmailDettaglio({
  riga,
  email,
  caricando,
  errore,
  busy,
  onAzione,
  onRispondi,
  onBack,
}: Props) {
  const [mostraAggancia, setMostraAggancia] = useState(false);
  const [ticketInput, setTicketInput] = useState("");
  const [mostraHtml, setMostraHtml] = useState(false);
  const idCorrente = riga?.id ?? email?.id ?? "";

  useEffect(() => {
    setMostraAggancia(false);
    setTicketInput("");
    setMostraHtml(false);
  }, [idCorrente]);

  if (!riga && !email) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-crema-scuro text-caldo-testo">
          <MailIcon className="h-6 w-6" />
        </span>
        <p className="text-sm font-medium text-inchiostro">Seleziona un&apos;email</p>
        <p className="max-w-xs text-xs text-caldo-testo">
          Scegli un messaggio dalla lista per leggere il corpo completo, gestirlo o rispondere.
        </p>
      </div>
    );
  }

  const corrente = email ?? riga!;
  const badge = badgeDi(corrente);
  const inviata = Boolean(corrente.inviata);
  const stato =
    corrente.stato_triage ??
    (corrente.stato === "processata"
      ? "ticket"
      : corrente.stato === "ignorata"
        ? "ignora"
        : "da_verificare");
  const puoCreare = !inviata && stato === "da_verificare";
  const puoRecuperare = !inviata && stato === "ignora";
  const gestita = Boolean(corrente.gestita_il);
  const thread = email?.thread && email.thread.length > 0 ? email.thread : [];
  const bodyCompleto = email?.body_text ?? riga?.body_preview ?? "";

  async function esegui(azione: AzioneEmail, ticketId?: string) {
    if (inviata) return;
    await onAzione(azione, ticketId);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="border-b border-crema-bordo px-4 py-3 sm:px-5">
        <div className="flex items-start gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Torna alla lista"
              className="mt-0.5 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-crema-contorno text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro md:hidden"
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${badge.classe}`}
              >
                {badge.label}
              </span>
              {gestita && !inviata && (
                <span className="rounded border border-stato-info-bordo bg-stato-info-bg px-2 py-0.5 text-[10px] font-semibold uppercase text-stato-info-testo">
                  Gestita
                </span>
              )}
              <span className="tabular text-[11px] text-caldo-testo">
                {quando(corrente.data_creazione)}
              </span>
              {corrente.casella_etichetta && (
                <span
                  className="max-w-[180px] truncate rounded border border-crema-contorno bg-crema-scuro px-1.5 py-0.5 text-[10px] font-medium text-caldo-testo"
                  title={corrente.casella_indirizzo ?? undefined}
                >
                  {corrente.casella_etichetta}
                </span>
              )}
            </div>
            <h2 className="mt-2 break-words text-lg font-semibold leading-snug text-inchiostro">
              {corrente.subject || "(senza oggetto)"}
            </h2>
            <div className="mt-1 space-y-0.5 text-xs text-caldo-testo">
              <p className="break-words">
                Da{" "}
                <span className="font-medium text-inchiostro">
                  {corrente.from_nome || corrente.from_email}
                </span>
                {corrente.from_nome && corrente.from_nome !== corrente.from_email && (
                  <span> &lt;{corrente.from_email}&gt;</span>
                )}
              </p>
              {inviata && corrente.destinatario && (
                <p className="break-words">
                  A <span className="font-medium text-inchiostro">{corrente.destinatario}</span>
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {corrente.ticket_id && (
            <Link
              href={`/tickets/${corrente.ticket_id}`}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-stato-ok-bordo bg-stato-ok-bg px-2.5 py-1 text-xs font-semibold text-stato-ok-testo transition hover:bg-white"
            >
              Ticket {corrente.numero_ticket ?? ""}
              <ArrowRightIcon className="h-3 w-3" />
            </Link>
          )}
          {!inviata && corrente.ticket_suggerito_id && puoCreare && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void esegui("aggancia", corrente.ticket_suggerito_id!)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-stato-attesa-bordo bg-stato-attesa-bg px-2.5 py-1 text-xs font-semibold text-stato-attesa-testo transition hover:bg-white disabled:opacity-50"
              title="Risposta a un thread esistente: aggancia al ticket suggerito"
            >
              Aggancia a {corrente.numero_ticket_suggerito ?? "ticket suggerito"}
            </button>
          )}
          {!inviata && !gestita && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void esegui("gestisci")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-stato-info-bordo bg-stato-info-bg px-2.5 py-1 text-xs font-semibold text-stato-info-testo transition hover:bg-white disabled:opacity-50"
              title="Archivia l'email: sparisce da In arrivo e va in Gestite"
            >
              <CheckCircleIcon className="h-3.5 w-3.5" />
              Segna gestita
            </button>
          )}
          {!inviata && gestita && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void esegui("ripristina")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-crema-contorno bg-white px-2.5 py-1 text-xs font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-50"
            >
              <RotateCcwIcon className="h-3.5 w-3.5" />
              Ripristina
            </button>
          )}
          {puoCreare && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void esegui("crea_ticket")}
              className="cursor-pointer rounded-control bg-inchiostro px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
            >
              Crea ticket
            </button>
          )}
          {puoCreare && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setMostraAggancia((v) => !v)}
              className="cursor-pointer rounded-control border border-crema-contorno bg-white px-2.5 py-1 text-xs font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-50"
            >
              Aggancia a ticket
            </button>
          )}
          {puoCreare && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void esegui("ignora")}
              className="cursor-pointer rounded-control border border-crema-contorno bg-white px-2.5 py-1 text-xs font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-50"
            >
              Ignora
            </button>
          )}
          {puoRecuperare && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void esegui("recupera")}
              className="cursor-pointer rounded-control border border-crema-contorno bg-white px-2.5 py-1 text-xs font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro disabled:opacity-50"
            >
              Recupera
            </button>
          )}
          {!inviata && email && email.from_email && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRispondi(email)}
              className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-control bg-inchiostro px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
            >
              <SendIcon className="h-3.5 w-3.5" />
              Rispondi
            </button>
          )}
          {busy && <LoaderIcon className="h-4 w-4 animate-spin text-caldo-testo" />}
        </div>

        {puoCreare && mostraAggancia && (
          <form
            className="mt-3 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (ticketInput.trim()) {
                void esegui("aggancia", ticketInput.trim());
              }
            }}
          >
            <input
              type="text"
              value={ticketInput}
              onChange={(e) => setTicketInput(e.target.value)}
              placeholder="Numero (TICK-000123) o id del ticket"
              className="min-w-0 flex-1 basis-full rounded-control border border-crema-contorno px-3 py-1.5 text-xs text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro sm:min-w-[240px] sm:basis-auto"
            />
            <button
              type="submit"
              disabled={busy || !ticketInput.trim()}
              className="cursor-pointer rounded-control bg-inchiostro px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
            >
              Conferma
            </button>
          </form>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
        {errore && (
          <p
            role="alert"
            className="mb-3 flex items-center gap-2 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
          >
            <AlertCircleIcon className="h-4 w-4 shrink-0" />
            {errore}
          </p>
        )}

        {caricando && !email ? (
          <div className="flex items-center gap-2 py-6 text-xs text-caldo-testo">
            <LoaderIcon className="h-4 w-4 animate-spin" />
            Caricamento del messaggio completo…
          </div>
        ) : (
          <>
            {!inviata && email && (
              <div className="mb-4 grid grid-cols-2 gap-3 rounded-control border border-crema-contorno bg-crema-scuro/35 p-3 text-xs sm:grid-cols-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-caldo-testo">
                    Esito AI
                  </p>
                  <p className="mt-0.5 text-inchiostro">{email.esito_ai ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-caldo-testo">
                    Confidenza
                  </p>
                  <p className="mt-0.5 text-inchiostro">
                    {email.confidenza != null
                      ? `${Math.round(email.confidenza * 100)}%`
                      : "—"}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-caldo-testo">
                    Motivo
                  </p>
                  <p className="mt-0.5 text-inchiostro">{email.motivo ?? "—"}</p>
                </div>
              </div>
            )}

            {thread.length > 1 ? (
              <div className="space-y-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-caldo-testo">
                  Conversazione ({thread.length} messaggi)
                </p>
                {thread.map((m) => {
                  const selezionato = m.id === corrente.id;
                  return (
                    <article
                      key={m.id}
                      className={`rounded-control border p-3 ${
                        m.inviata
                          ? "border-stato-info-bordo bg-stato-info-bg/35"
                          : selezionato
                            ? "border-stato-info-bordo bg-white"
                            : "border-crema-contorno bg-white/65"
                      }`}
                    >
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <p className="text-xs font-semibold text-inchiostro">
                          {m.from_nome || m.from_email}
                        </p>
                        {m.from_nome && m.from_nome !== m.from_email && (
                          <span className="text-[11px] text-caldo-testo">
                            &lt;{m.from_email}&gt;
                          </span>
                        )}
                        {m.inviata && (
                          <span className="rounded-full border border-stato-info-bordo bg-white px-1.5 py-0.5 text-[9px] font-semibold uppercase text-stato-info-testo">
                            Inviata
                          </span>
                        )}
                        {!m.inviata && m.e_risposta && (
                          <span className="rounded-full border border-crema-contorno bg-crema-scuro px-1.5 py-0.5 text-[9px] font-semibold uppercase text-caldo-testo">
                            Risposta
                          </span>
                        )}
                        <span className="tabular ml-auto text-[10px] text-caldo-testo">
                          {quando(m.data_creazione)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-medium text-caldo-testo">
                        {m.subject}
                      </p>
                      <div className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-inchiostro">
                        {m.body_text || "(nessun corpo testuale)"}
                      </div>
                      {m.allegati.length > 0 && (
                        <ul className="mt-2 space-y-1 border-t border-crema-bordo pt-2">
                          {m.allegati.map((a) => (
                            <li key={a.id}>
                              <a
                                href={`/api/inbox/allegati/${a.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-stato-info-testo underline-offset-2 hover:underline"
                              >
                                <PaperclipIcon className="h-3 w-3" />
                                {a.nome_originale}
                                <span className="text-caldo-testo">
                                  {Math.max(1, Math.round(a.dimensione / 1024))} KB
                                </span>
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-control border border-crema-contorno bg-crema-scuro/35 p-4">
                {(email?.body_html_disponibile || email?.body_html) && (
                  <div className="mb-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setMostraHtml((v) => !v)}
                      className="cursor-pointer rounded-full border border-crema-contorno bg-white px-2.5 py-1 text-[11px] font-medium text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro"
                    >
                      {mostraHtml ? "Mostra testo" : "Mostra HTML originale"}
                    </button>
                  </div>
                )}
                {mostraHtml && email?.body_html ? (
                  <iframe
                    title="Contenuto HTML dell'email"
                    srcDoc={email.body_html}
                    sandbox=""
                    referrerPolicy="no-referrer"
                    className="h-[55dvh] min-h-[320px] w-full rounded-control border border-crema-contorno bg-white"
                  />
                ) : (
                  <div className="whitespace-pre-wrap break-words text-sm leading-relaxed text-inchiostro">
                    {bodyCompleto || "(nessun corpo testuale)"}
                  </div>
                )}
                {thread[0]?.allegati && thread[0].allegati.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-crema-bordo pt-2">
                    {thread[0].allegati.map((a) => (
                      <li key={a.id}>
                        <a
                          href={`/api/inbox/allegati/${a.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-stato-info-testo underline-offset-2 hover:underline"
                        >
                          <PaperclipIcon className="h-3 w-3" />
                          {a.nome_originale}
                          <span className="text-caldo-testo">
                            {Math.max(1, Math.round(a.dimensione / 1024))} KB
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {email?.ticket_suggeriti && email.ticket_suggeriti.length > 0 && !inviata && (
              <div className="mt-4 rounded-control border border-stato-attesa-bordo bg-stato-attesa-bg/50 p-3">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-stato-attesa-testo">
                  Ticket recenti di questo mittente / cliente
                </p>
                <ul className="space-y-2">
                  {email.ticket_suggeriti.map((t) => (
                    <li
                      key={t.id}
                      className="flex flex-wrap items-center gap-2 rounded-control border border-white/70 bg-white/80 px-2.5 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-inchiostro">
                          {t.numero}{" "}
                          <span className="font-normal text-caldo-testo">· {t.stato}</span>
                        </p>
                        <p className="truncate text-[11px] text-caldo-testo">
                          {t.sommario_problema}
                        </p>
                      </div>
                      {puoCreare && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void esegui("aggancia", t.id)}
                          className="cursor-pointer rounded-control bg-inchiostro px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
                        >
                          Aggancia qui
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {email && !inviata && (
              <details className="mt-4 rounded-control border border-crema-contorno p-3 text-xs text-caldo-testo">
                <summary className="cursor-pointer font-semibold text-caldo-testo">
                  Dettagli tecnici
                </summary>
                <dl className="mt-2 space-y-1">
                  <div>
                    <dt className="inline font-semibold">Message-ID: </dt>
                    <dd className="inline break-all">{email.message_id}</dd>
                  </div>
                  {email.in_reply_to && (
                    <div>
                      <dt className="inline font-semibold">In-Reply-To: </dt>
                      <dd className="inline break-all">{email.in_reply_to}</dd>
                    </div>
                  )}
                  {email.riferimenti && (
                    <div>
                      <dt className="inline font-semibold">Riferimenti: </dt>
                      <dd className="inline break-all">{email.riferimenti}</dd>
                    </div>
                  )}
                  {email.corretto_da && (
                    <div>
                      <dt className="inline font-semibold">Corretto da: </dt>
                      <dd className="inline break-all">{email.corretto_da}</dd>
                    </div>
                  )}
                </dl>
              </details>
            )}
          </>
        )}
      </div>
    </div>
  );
}
