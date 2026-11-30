"use client";

import type { Priorita, StatoTicket, Ticket } from "@/lib/types";
import {
  PRIORITY_LABELS,
  PRIORITY_STYLES,
  STATUS_LABELS,
  STATUS_STYLES,
} from "@/components/badges";
import {
  AlertCircleIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  MailIcon,
  MoreHorizontalIcon,
  TicketIcon,
  UserIcon,
  UserPlusIcon,
} from "@/components/icons";

// Header sticky del ticket: numero, titolo, stato/priorita/SLA e azioni.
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
  selectedOperatore: string;
  emailInviabile: boolean;
  emailLogCount: number;
  confirmChiudi: boolean;
  confirmElimina: boolean;
  onBack: () => void;
  onStato: (v: StatoTicket) => void;
  onPriorita: (v: Priorita) => void;
  onOperatore: (v: string) => void;
  onSalvaLavorazione: () => void;
  onPrendiInCarico: () => void;
  onRilascia: () => void;
  onRispondi: () => void;
  onRichiediChiudi: () => void;
  onConfermaChiudi: () => void;
  onAnnullaChiudi: () => void;
  onRichiediElimina: () => void;
  onConfermaElimina: () => void;
  onAnnullaElimina: () => void;
  onRiapri: () => void;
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
      ? "bg-inchiostro text-white hover:bg-inchiostro-profondo"
      : tono === "pericolo"
        ? "border-transparent bg-pericolo/10 text-pericolo hover:bg-pericolo/20"
        : "border-crema-contorno bg-white text-inchiostro hover:bg-crema-scuro";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-control border px-3 py-2 text-xs font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 ${classi}`}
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
  selectedOperatore,
  emailInviabile,
  emailLogCount,
  confirmChiudi,
  confirmElimina,
  onBack,
  onStato,
  onPriorita,
  onOperatore,
  onSalvaLavorazione,
  onPrendiInCarico,
  onRilascia,
  onRispondi,
  onRichiediChiudi,
  onConfermaChiudi,
  onAnnullaChiudi,
  onRichiediElimina,
  onConfermaElimina,
  onAnnullaElimina,
  onRiapri,
}: TicketHeaderProps) {
  const assegnatoATe =
    !!ticket.operatore && ticket.operatore === currentUser?.nome;

  return (
    <header className="z-30 rounded-panel border border-crema-contorno bg-white/95 shadow-soft backdrop-blur md:sticky md:top-0 print:static print:bg-white print:shadow-none">
      {/* Riga 1: percorso, numero, badge */}
      <div className="flex flex-wrap items-center gap-2 border-b border-crema-bordo px-4 py-2.5 text-xs">
        <button
          type="button"
          onClick={onBack}
          className="cursor-pointer font-medium text-caldo-testo transition-colors hover:text-inchiostro"
        >
          Dashboard
        </button>
        <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-caldo-testo/60" />
        <span className="tabular font-semibold text-inchiostro">{ticket.numero}</span>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLES[ticket.stato]}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${STATI_DOT[ticket.stato]}`} />
            {STATUS_LABELS[ticket.stato]}
          </span>
          <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold ${PRIORITY_STYLES[ticket.priorita]}`}>
            {PRIORITY_LABELS[ticket.priorita]}
          </span>
          {ticket.sla_evidenza && (
            <span
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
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

      {/* Riga 2: titolo + azioni. Su mobile il titolo sta sopra e le azioni
          vanno a capo: tenere le due cose sulla stessa riga schiacciava il
          titolo a poche lettere per colonna. */}
      <div className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-start md:justify-between">
        <h1 className="min-w-0 flex-1 break-words text-lg font-bold leading-snug tracking-tight text-inchiostro sm:text-xl">
          {ticket.sommario_problema}
        </h1>

        <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
          {!isClosed && (ticket.stato !== "IN_CORSO" || !ticket.operatore) && (
            <Bottone tono="primario" onClick={onPrendiInCarico} disabled={saving}>
              <UserPlusIcon className="h-3.5 w-3.5" />
              Prendi in carico
            </Bottone>
          )}
          {emailInviabile && (
            <Bottone onClick={onRispondi}>
              <MailIcon className="h-3.5 w-3.5" />
              Rispondi
            </Bottone>
          )}
          {!isClosed &&
            (confirmChiudi ? (
              <span className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onConfermaChiudi}
                  disabled={saving}
                  className="cursor-pointer rounded-control bg-inchiostro px-3 py-2 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:opacity-50"
                >
                  {saving ? "Chiusuraâ€¦" : "Conferma chiusura"}
                </button>
                <button
                  type="button"
                  onClick={onAnnullaChiudi}
                  className="cursor-pointer rounded-control border border-crema-contorno px-2.5 py-2 text-xs font-medium text-caldo-testo hover:bg-crema-scuro"
                >
                  Annulla
                </button>
              </span>
            ) : (
              <Bottone onClick={onRichiediChiudi}>Chiudi ticket</Bottone>
            ))}
          {isClosed && <Bottone onClick={onRiapri}>Riapri ticket</Bottone>}

          {/* Menu azioni rare / distruttive */}
          <details className="group relative">
            <summary
              aria-label="Altre azioni"
              className="flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-control border border-crema-contorno bg-white text-caldo-testo transition hover:bg-crema-scuro hover:text-inchiostro [&::-webkit-details-marker]:hidden"
            >
              <MoreHorizontalIcon className="h-4 w-4" />
            </summary>
            <div className="absolute right-0 z-40 mt-1 w-60 rounded-control border border-crema-contorno bg-white p-2 text-xs shadow-soft">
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
              <div className="my-1 border-t border-crema-bordo" />
              {confirmElimina ? (
                <div className="flex items-center gap-1.5 p-1">
                  <button
                    type="button"
                    onClick={onConfermaElimina}
                    disabled={saving}
                    className="flex-1 cursor-pointer rounded-control bg-pericolo px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-pericolo-scuro disabled:opacity-50"
                  >
                    {saving ? "Eliminazioneâ€¦" : "Conferma elimina"}
                  </button>
                  <button
                    type="button"
                    onClick={onAnnullaElimina}
                    className="cursor-pointer rounded-control px-2 py-1.5 text-[11px] font-medium text-caldo-testo hover:bg-crema-scuro"
                  >
                    Annulla
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onRichiediElimina}
                  className="w-full cursor-pointer rounded-control px-2 py-1.5 text-left text-[11px] font-semibold text-pericolo hover:bg-pericolo/10"
                >
                  Elimina ticket
                </button>
              )}
            </div>
          </details>
        </div>
      </div>

      {/* Riga 3: metadati essenziali */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-crema-bordo px-4 py-2 text-[11px] text-caldo-testo">
        <span className="inline-flex items-center gap-1">
          <TicketIcon className="h-3 w-3" />
          <span className="rounded bg-crema-scuro px-1.5 py-0.5 font-mono font-semibold text-inchiostro">
            {ticket.modulo_software}
          </span>
        </span>
        <span className="inline-flex items-center gap-1">
          <CalendarIcon className="h-3 w-3" />
          Ricevuto <strong className="tabular font-semibold text-inchiostro">{ticket.data_creazione}</strong>
        </span>
        {ticket.operatore && (
          <span className="inline-flex items-center gap-1">
            <UserIcon className="h-3 w-3" />
            Operatore <strong className="font-semibold text-inchiostro">{ticket.operatore}</strong>
          </span>
        )}
        {isClosed && ticket.data_chiusura && (
          <span className="inline-flex items-center gap-1 font-semibold text-stato-neutro-testo">
            <CheckCircleIcon className="h-3 w-3" />
            Chiuso il {ticket.data_chiusura}
          </span>
        )}
      </div>

      {/* Riga 4: lavorazione (nascosta sui chiusi: si usa la card Chiusura) */}
      {!isClosed && (
        <div className="grid grid-cols-2 gap-2 border-t border-crema-bordo px-4 py-3 lg:grid-cols-[1fr_1fr_1fr_auto]">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
            Stato
            <select
              value={selectedStato}
              onChange={(e) => onStato(e.target.value as StatoTicket)}
              className="mt-1 w-full cursor-pointer rounded-control border border-crema-contorno bg-white px-2.5 py-2 text-xs font-semibold text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
            PrioritÃ 
            <select
              value={selectedPriorita}
              onChange={(e) => onPriorita(e.target.value as Priorita)}
              className="mt-1 w-full cursor-pointer rounded-control border border-crema-contorno bg-white px-2.5 py-2 text-xs font-semibold text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABELS[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="col-span-2 text-[10px] font-semibold uppercase tracking-wider text-caldo-testo lg:col-span-1">
            Operatore
            {currentUser?.ruolo === "admin" ? (
              <select
                value={selectedOperatore}
                onChange={(e) => {
                  const val = e.target.value;
                  onOperatore(val);
                  if (val) onStato("IN_CORSO");
                }}
                className="mt-1 w-full cursor-pointer rounded-control border border-crema-contorno bg-white px-2.5 py-2 text-xs font-semibold text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
              >
                <option value="">Non assegnato</option>
                {operatori.map((op) => (
                  <option key={op.id} value={op.nome}>
                    {op.nome} ({op.ruolo})
                  </option>
                ))}
              </select>
            ) : (
              <span className="mt-1 flex h-[34px] items-center justify-between gap-2 rounded-control border border-crema-contorno bg-crema-scuro px-2.5 text-xs font-semibold text-inchiostro">
                <span className="truncate">
                  {assegnatoATe
                    ? "Assegnato a te"
                    : ticket.operatore || "Non assegnato"}
                </span>
                {assegnatoATe && (
                  <button
                    type="button"
                    onClick={onRilascia}
                    disabled={saving}
                    className="shrink-0 text-[10px] font-semibold text-stato-attesa-testo hover:text-inchiostro disabled:opacity-50"
                  >
                    Rilascia
                  </button>
                )}
              </span>
            )}
          </label>
          <button
            type="button"
            onClick={onSalvaLavorazione}
            disabled={saving}
            className="col-span-2 mt-auto inline-flex h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-control bg-inchiostro px-4 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50 lg:col-span-1"
          >
            {saving ? "Salvoâ€¦" : saved ? "Salvato" : "Salva"}
          </button>
        </div>
      )}

      {!isClosed && currentUser?.ruolo !== "admin" && ticket.operatore && !assegnatoATe && (
        <div className="flex flex-wrap items-center gap-2 border-t border-stato-attesa-bordo bg-stato-attesa-bg px-4 py-2 text-[11px] text-stato-attesa-testo">
          <AlertCircleIcon className="h-3.5 w-3.5 shrink-0" />
          <span>
            Assegnato a <strong>{ticket.operatore}</strong>: puoi visualizzare e collaborare.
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
