"use client";

import { useEffect, useState } from "react";

import type { Priorita, StatoTicket, Ticket } from "@/lib/types";
import AssegnatariTicket from "./AssegnatariTicket";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  STATUS_LABELS,
  STATUS_STYLES,
} from "@/components/badges";
import {
  AlertCircleIcon,
  BanIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  MailIcon,
  MoreHorizontalIcon,
  PlusIcon,
  TicketIcon,
  TrashIcon,
  UserIcon,
  UserPlusIcon,
} from "@/components/icons";

// Header del ticket: numero, titolo, stato/priorita/SLA e azioni.
// La modifica di stato/priorita/operatore sta qui perche' sono i tre campi che
// servono di continuo: cosi' la vecchia card "Stato & Assegnazione" sparisce
// dalla rail e non ci sono due punti che salvano le stesse cose.
const STATI_DOT: Record<StatoTicket, string> = {
  NUOVO: "bg-stato-info-testo",
  IN_CORSO: "bg-stato-malva-testo",
  RISOLTO: "bg-stato-ok-testo",
  CHIUSO: "bg-stato-neutro-testo",
};

const STATUS_OPTIONS: StatoTicket[] = ["NUOVO", "IN_CORSO", "RISOLTO", "CHIUSO"];
const PRIORITY_OPTIONS: Priorita[] = ["BASSA", "MEDIA", "ALTA"];

const SELECT_CLASS =
  "mt-1 w-full cursor-pointer rounded-full border border-stato-info-bordo bg-stato-info-bg px-3 py-1.5 text-[11px] font-semibold text-stato-info-testo shadow-sm transition-colors duration-200 hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro";

function iniziali(nome: string): string {
  const parti = nome.trim().split(/\s+/).slice(0, 2);
  return parti.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

function dataIt(iso: string): string {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function oggiRoma(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export interface OperatoreVoce {
  id: string;
  nome: string;
  ruolo: string;
}

interface TicketHeaderProps {
  ticket: Ticket;
  isClosed: boolean;
  saving: boolean;
  saved: boolean;
  currentUser: { nome: string; ruolo: string } | null;
  operatori: OperatoreVoce[];
  selectedStato: StatoTicket;
  selectedPriorita: Priorita;
  selectedAssegnatari: string[];
  selectedScadenza: string;
  emailInviabile: boolean;
  emailLogCount: number;
  statoArca?: "carica" | "collegato" | "locale" | "non_collegato";
  codiceArca?: string | null;
  confirmChiudi: boolean;
  confirmElimina: boolean;
  onBack: () => void;
  onApriCliente: () => void;
  onStato: (v: StatoTicket) => void;
  onPriorita: (v: Priorita) => void;
  onAssegnatari: (v: string[]) => void;
  onScadenza: (v: string) => void;
  onSalvaLavorazione: () => void;
  onPrendiInCarico: () => void;
  onAssegna: () => void;
  onRilascia: () => void;
  onRispondi: () => void;
  onRichiediChiudi: () => void;
  onConfermaChiudi: () => void;
  onAnnullaChiudi: () => void;
  onRichiediElimina: () => void;
  onConfermaElimina: () => void;
  onAnnullaElimina: () => void;
  onRiapri: () => void;
  onIgnoraMittente: () => void;
  ignorandoMittente?: boolean;
  mittenteIgnorato?: boolean;
}

function Bottone({
  children,
  onClick,
  tono = "neutro",
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  tono?: "primario" | "neutro" | "pericolo";
  disabled?: boolean;
}) {
  const classi =
    tono === "primario"
      ? "border-transparent bg-inchiostro text-white shadow-[0_10px_24px_-12px_rgba(21,21,21,0.9)] hover:bg-inchiostro-profondo"
      : tono === "pericolo"
        ? "border-pericolo/30 bg-pericolo/10 text-pericolo shadow-[0_4px_14px_-8px_rgba(190,40,40,0.45)] hover:border-pericolo/50 hover:bg-pericolo/20"
        : "border-stato-info-bordo bg-stato-info-bg text-stato-info-testo shadow-[0_4px_14px_-8px_rgba(28,74,102,0.45)] hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50 ${classi}`}
    >
      {children}
    </button>
  );
}

export default function TicketHeader({
  ticket,
  isClosed,
  saving,
  saved,
  currentUser,
  operatori,
  selectedStato,
  selectedPriorita,
  selectedAssegnatari,
  selectedScadenza,
  emailInviabile,
  emailLogCount,
  statoArca = "carica",
  codiceArca = null,
  confirmChiudi,
  confirmElimina,
  onBack,
  onApriCliente,
  onStato,
  onPriorita,
  onAssegnatari,
  onScadenza,
  onSalvaLavorazione,
  onPrendiInCarico,
  onAssegna,
  onRilascia,
  onRispondi,
  onRichiediChiudi,
  onConfermaChiudi,
  onAnnullaChiudi,
  onRichiediElimina,
  onConfermaElimina,
  onAnnullaElimina,
  onRiapri,
  onIgnoraMittente,
  ignorandoMittente = false,
  mittenteIgnorato = false,
}: TicketHeaderProps) {
  const assegnatariNomi =
    ticket.assegnatari && ticket.assegnatari.length > 0
      ? ticket.assegnatari.map((a) => a.nome)
      : ticket.operatore
        ? [ticket.operatore]
        : [];
  const assegnatoATe = assegnatariNomi.includes(currentUser?.nome ?? "");
  const scadenzaSuperata =
    !!ticket.data_scadenza && ticket.data_scadenza < oggiRoma() && !isClosed;
  const [copiato, setCopiato] = useState(false);
  const [confirmIgnora, setConfirmIgnora] = useState(false);
  const [menuAzioni, setMenuAzioni] = useState(false);

  useEffect(() => {
    setConfirmIgnora(false);
    setMenuAzioni(false);
  }, [ticket.id]);

  const copiaNumero = () => {
    try {
      void navigator.clipboard?.writeText(ticket.numero).then(() => {
        setCopiato(true);
        window.setTimeout(() => setCopiato(false), 1600);
      });
    } catch {
      /* clipboard non disponibile */
    }
  };

  return (
    <header className="relative z-30 rounded-card border border-white/70 bg-white/85 shadow-glass ring-1 ring-white/60 backdrop-blur-xl print:static print:bg-white print:shadow-none">
      {/* I decori restano ritagliati dalla card, ma l'header NON ha
          overflow-hidden: il menu "⋯" deve poter uscire verso il basso. */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-card"
        aria-hidden="true"
      >
        <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-lime-scuro via-lime to-transparent" />
        {/* Alone d'accento: dà profondità alla card senza colorare il testo. */}
        <div className="absolute -right-24 -top-28 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(200,242,90,0.45),transparent_66%)] blur-2xl" />
        <div className="absolute -bottom-32 -left-20 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(150,190,240,0.32),transparent_68%)] blur-2xl" />
      </div>

      {/* Riga 1: percorso + badge */}
      <div className="relative flex flex-wrap items-center gap-2 px-4 py-2.5 text-xs sm:px-5">
        <button
          type="button"
          onClick={onBack}
          className="cursor-pointer font-medium text-caldo-testo transition-colors hover:text-inchiostro"
        >
          Dashboard
        </button>
        <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-caldo-testo/60" />
        <span className="tabular font-semibold text-inchiostro">{ticket.numero}</span>
        <button
          type="button"
          onClick={copiaNumero}
          aria-label="Copia numero ticket"
          className="cursor-pointer rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-caldo-testo transition-colors duration-200 hover:bg-white hover:text-inchiostro"
        >
          {copiato ? "Copiato" : "Copia"}
        </button>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[ticket.stato]}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${STATI_DOT[ticket.stato]}`} />
            {STATUS_LABELS[ticket.stato]}
          </span>
          <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${PRIORITY_STYLES[ticket.priorita]}`}>
            {PRIORITY_LABELS[ticket.priorita]}
          </span>
          {ticket.sla_evidenza && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                ticket.sla_evidenza === "scaduto"
                  ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
                  : "border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo"
              }`}
            >
              {ticket.sla_evidenza === "scaduto" ? "SLA scaduto" : "SLA in scadenza"}
            </span>
          )}
        </div>
      </div>

      {/* Riga 2: titolo + cliente (clic per popup) + meta e azioni rapide */}
      <div className="relative flex flex-col gap-3 px-4 pb-3 sm:px-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-inchiostro font-display text-sm font-semibold text-lime shadow-[0_10px_24px_-12px_rgba(21,21,21,0.9)]">
            {iniziali(ticket.cliente)}
          </span>
          <div className="min-w-0">
            <h1 className="break-words font-display text-xl font-semibold leading-tight tracking-tight text-inchiostro sm:text-2xl xl:text-[26px]">
              {ticket.sommario_problema}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] text-caldo-testo">
              <button
                type="button"
                onClick={onApriCliente}
                aria-haspopup="dialog"
                title="Clicca per aprire i dati del cliente"
                className="group inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full bg-lime/30 px-2.5 py-1 text-left font-semibold text-lime-testo ring-1 ring-lime/40 transition-colors duration-200 hover:bg-lime/45 hover:ring-lime-scuro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro"
              >
                <UserIcon className="h-3 w-3 shrink-0" />
                <span className="min-w-0 break-words">{ticket.cliente}</span>
                <ChevronDownIcon className="h-3 w-3 opacity-60 transition-transform duration-200 group-hover:translate-y-0.5" />
              </button>
              {statoArca === "collegato" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-stato-ok-bordo bg-stato-ok-bg px-2.5 py-1 font-semibold text-stato-ok-testo">
                  Arca{codiceArca ? ` ${codiceArca}` : ""}
                </span>
              )}
              {statoArca === "locale" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-stato-attesa-bordo bg-stato-attesa-bg px-2.5 py-1 font-semibold text-stato-attesa-testo">
                  Cliente locale · non in Arca
                </span>
              )}
              {statoArca === "non_collegato" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-stato-urgenza-bordo bg-stato-urgenza-bg px-2.5 py-1 font-semibold text-stato-urgenza-testo">
                  Non collegato ad Arca
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-1 font-semibold text-inchiostro ring-1 ring-white/70">
                <TicketIcon className="h-3 w-3" />
                {ticket.modulo_software}
              </span>
              <span className="inline-flex items-center gap-1">
                <CalendarIcon className="h-3 w-3" />
                Ricevuto{" "}
                <strong className="tabular font-semibold text-inchiostro">{ticket.data_creazione}</strong>
              </span>
              {ticket.data_scadenza && (
                <span
                  className={`inline-flex items-center gap-1 ${
                    scadenzaSuperata ? "font-semibold text-stato-urgenza-testo" : ""
                  }`}
                >
                  <CalendarIcon className="h-3 w-3" />
                  Scadenza{" "}
                  <strong className="tabular font-semibold">
                    {dataIt(ticket.data_scadenza)}
                  </strong>
                </span>
              )}
              {assegnatariNomi.length > 0 && (
                <span className="inline-flex items-center gap-1">
                  <UserIcon className="h-3 w-3" />
                  <strong className="font-semibold text-inchiostro">
                    {assegnatariNomi.join(", ")}
                  </strong>
                </span>
              )}
              {isClosed && ticket.data_chiusura && (
                <span className="inline-flex items-center gap-1 font-semibold text-stato-neutro-testo">
                  <CheckCircleIcon className="h-3 w-3" />
                  Chiuso il {ticket.data_chiusura}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {!isClosed && (ticket.stato !== "IN_CORSO" || !ticket.operatore) && (
            <Bottone tono="primario" onClick={onPrendiInCarico} disabled={saving}>
              <UserPlusIcon className="h-3.5 w-3.5" />
              Prendi in carico
            </Bottone>
          )}
          {!isClosed && (
            <span className="hidden sm:contents">
              <Bottone onClick={onAssegna} disabled={saving}>
                <UserIcon className="h-3.5 w-3.5" />
                Assegna
              </Bottone>
            </span>
          )}
          {!isClosed && emailInviabile && (
            <Bottone onClick={onRispondi}>
              <MailIcon className="h-3.5 w-3.5" />
              Rispondi
            </Bottone>
          )}
          {emailInviabile &&
            (mittenteIgnorato ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-stato-neutro-bordo bg-stato-neutro-bg px-3 py-1.5 text-[11px] font-semibold text-stato-neutro-testo">
                <CheckCircleIcon className="h-3.5 w-3.5" />
                Mittente ignorato
              </span>
            ) : confirmIgnora ? (
              <span className="flex flex-wrap items-center gap-1.5">
                <Bottone
                  tono="pericolo"
                  onClick={() => {
                    setConfirmIgnora(false);
                    onIgnoraMittente();
                  }}
                  disabled={ignorandoMittente}
                >
                  {ignorandoMittente ? "Ignoro…" : "Conferma ignora"}
                </Bottone>
                <Bottone onClick={() => setConfirmIgnora(false)}>Annulla</Bottone>
              </span>
            ) : (
              <span className="hidden sm:contents">
                <Bottone
                  onClick={() => setConfirmIgnora(true)}
                  disabled={ignorandoMittente}
                >
                  <BanIcon className="h-3.5 w-3.5" />
                  Ignora mittente
                </Bottone>
              </span>
            ))}
          {!isClosed &&
            (confirmChiudi ? (
              <span className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onConfermaChiudi}
                  disabled={saving}
                  className="cursor-pointer rounded-full bg-inchiostro px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
                >
                  {saving ? "Chiusura…" : "Conferma chiusura"}
                </button>
                <Bottone onClick={onAnnullaChiudi}>Annulla</Bottone>
              </span>
            ) : (
              <span className="hidden sm:contents">
                <Bottone onClick={onRichiediChiudi}>Chiudi ticket</Bottone>
              </span>
            ))}
          {isClosed && (
            <span className="hidden sm:contents">
              <Bottone tono="primario" onClick={onRiapri}>
                <PlusIcon className="h-3.5 w-3.5" />
                Riapri ticket
              </Bottone>
            </span>
          )}

          {/* Eliminazione definitiva: azione distruttiva con conferma in due
              passi. Su mobile sta nel menu "⋯" per non affollare l'header. */}
          {confirmElimina ? (
            <span className="flex flex-wrap items-center gap-1.5">
              <Bottone tono="pericolo" onClick={onConfermaElimina} disabled={saving}>
                {saving ? "Eliminazione…" : "Conferma elimina"}
              </Bottone>
              <Bottone onClick={onAnnullaElimina}>Annulla</Bottone>
            </span>
          ) : (
            <span className="hidden sm:contents">
              <Bottone tono="pericolo" onClick={onRichiediElimina} disabled={saving}>
                <TrashIcon className="h-3.5 w-3.5" />
                Elimina
              </Bottone>
            </span>
          )}

          {/* Menu azioni: dettagli sistema sempre, azioni secondarie su mobile */}
          <div className="relative">
            <button
              type="button"
              aria-label="Altre azioni"
              aria-haspopup="menu"
              aria-expanded={menuAzioni}
              onClick={() => setMenuAzioni((v) => !v)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-inchiostro/20 bg-white text-inchiostro shadow-sm transition hover:border-inchiostro/45 hover:bg-crema-scuro"
            >
              <MoreHorizontalIcon className="h-4 w-4" />
            </button>
            {menuAzioni && (
              <>
                <button
                  type="button"
                  aria-label="Chiudi menu azioni"
                  className="fixed inset-0 z-30 cursor-default"
                  onClick={() => setMenuAzioni(false)}
                />
                <div className="absolute right-0 z-40 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/70 bg-white/95 p-2 text-xs shadow-glass backdrop-blur-xl">
                  <div className="space-y-0.5 border-b border-crema-bordo/70 pb-2 sm:hidden">
                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuAzioni(false);
                          onAssegna();
                        }}
                        className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-xs font-medium text-inchiostro hover:bg-crema-scuro"
                      >
                        <UserIcon className="h-3.5 w-3.5 text-caldo-testo" />
                        Assegna
                      </button>
                    )}
                    {!isClosed && emailInviabile && !mittenteIgnorato && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuAzioni(false);
                          setConfirmIgnora(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-xs font-medium text-inchiostro hover:bg-crema-scuro"
                      >
                        <BanIcon className="h-3.5 w-3.5 text-caldo-testo" />
                        Ignora mittente
                      </button>
                    )}
                    {!isClosed ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuAzioni(false);
                          onRichiediChiudi();
                        }}
                        className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-xs font-medium text-inchiostro hover:bg-crema-scuro"
                      >
                        <CheckCircleIcon className="h-3.5 w-3.5 text-caldo-testo" />
                        Chiudi ticket
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuAzioni(false);
                          onRiapri();
                        }}
                        className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-xs font-medium text-inchiostro hover:bg-crema-scuro"
                      >
                        <PlusIcon className="h-3.5 w-3.5 text-caldo-testo" />
                        Riapri ticket
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMenuAzioni(false);
                        onRichiediElimina();
                      }}
                      className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-xs font-medium text-pericolo hover:bg-pericolo/10"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      Elimina
                    </button>
                  </div>
                  <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-caldo-testo">
                    Dettagli sistema
                  </p>
                  <dl className="space-y-1 px-2 py-1 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-caldo-testo">ID</dt>
                      <dd className="tabular font-mono font-semibold text-inchiostro">
                        {ticket.numero}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-caldo-testo">Modulo</dt>
                      <dd className="font-semibold text-inchiostro">{ticket.modulo_software}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-caldo-testo">Ricevuto</dt>
                      <dd className="tabular font-semibold text-inchiostro">{ticket.data_creazione}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-caldo-testo">Email inviate</dt>
                      <dd className="tabular font-semibold text-inchiostro">{emailLogCount}</dd>
                    </div>
                  </dl>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Riga 3: lavorazione (nascosta sui chiusi: si usa la card Chiusura) */}
      {!isClosed && (
        <div className="relative grid grid-cols-2 items-end gap-2.5 rounded-b-card border-t border-white/60 bg-white/45 px-4 py-2.5 sm:px-5 lg:grid-cols-[minmax(110px,1fr)_minmax(110px,1fr)_minmax(200px,1.6fr)_minmax(140px,1fr)_auto]">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
            Stato
            <select
              value={selectedStato}
              onChange={(e) => onStato(e.target.value as StatoTicket)}
              className={SELECT_CLASS}
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
            Priorità
            <select
              value={selectedPriorita}
              onChange={(e) => onPriorita(e.target.value as Priorita)}
              className={SELECT_CLASS}
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>
          </label>
          <div className="col-span-2 text-[10px] font-semibold uppercase tracking-wider text-caldo-testo lg:col-span-1">
            <div className="flex items-center justify-between gap-2">
              <span>Assegnatari</span>
              {assegnatoATe && (
                <button
                  type="button"
                  onClick={onRilascia}
                  disabled={saving}
                  className="cursor-pointer text-[10px] font-semibold normal-case tracking-normal text-stato-attesa-testo hover:text-inchiostro disabled:opacity-50"
                >
                  Rilascia
                </button>
              )}
            </div>
            <AssegnatariTicket
              operatori={operatori}
              selezionati={selectedAssegnatari}
              onChange={onAssegnatari}
              disabled={saving}
            />
          </div>
          <label className="text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
            Scadenza
            <input
              type="date"
              value={selectedScadenza}
              onChange={(e) => onScadenza(e.target.value)}
              className={SELECT_CLASS}
            />
          </label>
          <button
            type="button"
            onClick={onSalvaLavorazione}
            disabled={saving}
            className="col-span-2 inline-flex h-[30px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-inchiostro px-5 text-[11px] font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50 lg:col-span-1"
          >
            {saving ? "Salvo…" : saved ? "Salvato" : "Salva"}
          </button>
        </div>
      )}

      {!isClosed && currentUser?.ruolo !== "admin" && !assegnatoATe && assegnatariNomi.length > 0 && (
        <div className="relative flex flex-wrap items-center gap-2 border-t border-stato-attesa-bordo bg-stato-attesa-bg px-4 py-2 text-[11px] sm:px-5 text-stato-attesa-testo">
          <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
          <span>
            Assegnato a <strong>{assegnatariNomi.join(", ")}</strong>: puoi visualizzare e collaborare.
          </span>
          {ticket.stato === "IN_CORSO" && (
            <button
              type="button"
              onClick={onPrendiInCarico}
              disabled={saving}
              className="ml-auto cursor-pointer rounded-full border border-stato-attesa-bordo bg-white px-3 py-1 text-[11px] font-semibold text-stato-attesa-testo transition hover:bg-crema-scuro disabled:cursor-not-allowed disabled:opacity-50"
            >
              Prendi in carico
            </button>
          )}
        </div>
      )}
    </header>
  );
}
