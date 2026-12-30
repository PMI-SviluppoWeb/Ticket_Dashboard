import type { DragEvent } from "react";
import Link from "next/link";
import type { TicketListRow } from "@/lib/types";
import {
  PRIORITY_SURFACE_STYLES,
  PriorityBadge,
  StatusBadge,
} from "@/components/badges";
import {
  GripVerticalIcon,
  TicketIcon,
  TrashIcon,
  UserPlusIcon,
  UserMinusIcon,
  UserIcon,
} from "@/components/icons";

const RE_DATA_ARRIVO_IT = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(\d{1,2}):(\d{2}))?/;

function dataArrivo(t: TicketListRow): { testo: string; titolo: string } {
  const raw = String(t.data_creazione ?? "").trim();
  const it = RE_DATA_ARRIVO_IT.exec(raw);
  if (it) {
    const giorno = it[1].padStart(2, "0");
    const mese = it[2].padStart(2, "0");
    const anno = it[3];
    const ora = (it[4] ?? "00").padStart(2, "0");
    const minuto = (it[5] ?? "00").padStart(2, "0");
    const dataCompleta = `${giorno}/${mese}/${anno} ${ora}:${minuto}`;
    return {
      testo: `${giorno}/${mese} ${ora}:${minuto}`,
      titolo: `Arrivato il ${dataCompleta}`,
    };
  }
  const iso = t.creato_il ?? raw;
  const d = new Date(iso);
  if (iso && !Number.isNaN(d.getTime())) {
    const formato = new Intl.DateTimeFormat("it-IT", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Rome",
    }).format(d);
    const completo = new Intl.DateTimeFormat("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Rome",
    }).format(d);
    return {
      testo: formato.replace(",", ""),
      titolo: `Arrivato il ${completo}`,
    };
  }
  return { testo: raw.slice(0, 5) || "—", titolo: raw || "Data di arrivo non disponibile" };
}

function formatRispostaQuando(valore?: string | null): string {
  if (!valore) return "";
  const data = new Date(valore);
  if (Number.isNaN(data.getTime())) return "";
  return data.toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Rome",
  });
}

function BadgeRispostaCliente({ ticket }: { ticket: TicketListRow }) {
  const quando = formatRispostaQuando(ticket.ultima_risposta_cliente_il);
  const etichetta = quando
    ? `Nuova risposta del cliente · ${quando}`
    : "Nuova risposta del cliente";
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-lime px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-lime-testo shadow-sm ring-1 ring-lime-testo/25"
      title={etichetta}
      aria-label={etichetta}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-lime-testo" />
      Risposta cliente
    </span>
  );
}

interface TicketTableProps {
  tickets: TicketListRow[];
  pagina: number;
  totale: number;
  paginaSize: number;
  onPageChange: (p: number) => void;
  onTakeTicket?: (id: string) => void;
  onReleaseTicket?: (id: string) => void;
  // Eliminazione definitiva dalla card della dashboard. La conferma e il
  // controllo permessi restano al chiamante; qui e' solo l'azione visiva.
  onDeleteTicket?: (id: string) => void;
  onAssignTicket?: (ticket: TicketListRow) => void;
  onCollaborateTicket?: (id: string) => void;
  canDelete?: boolean;
  currentOperator?: string;
  // "tabella" e' la vista larga con colonne a larghezza fissa, per pagine con
  // spazio orizzontale; "compatto" e' la riga a due livelli usata nei pannelli
  // stretti della dashboard; "mini" e' la riga essenziale per la colonna
  // stretta "Ticket in arrivo".
  variante?: "tabella" | "compatto" | "mini";
  // Trascinamento delle righe della coda verso "I miei ticket".
  canDragTicket?: (ticket: TicketListRow) => boolean;
  onDragTicketStart?: (
    ticket: TicketListRow,
    event: DragEvent<HTMLAnchorElement>
  ) => void;
  onDragTicketEnd?: () => void;
}

export default function TicketTable({
  tickets,
  pagina,
  totale,
  paginaSize,
  onPageChange,
  onTakeTicket,
  onReleaseTicket,
  onDeleteTicket,
  onAssignTicket,
  onCollaborateTicket,
  canDelete = false,
  currentOperator = "",
  variante = "tabella",
  canDragTicket,
  onDragTicketStart,
  onDragTicketEnd,
}: TicketTableProps) {
  const pagine = Math.max(1, Math.ceil(totale / paginaSize));

  const nomiAssegnatari = (ticket: TicketListRow): string[] => {
    if (ticket.assegnatari && ticket.assegnatari.length > 0) {
      return ticket.assegnatari.map((a) => a.nome);
    }
    return ticket.operatore ? [ticket.operatore] : [];
  };
  const isAssignedToMe = (ticket: TicketListRow) =>
    nomiAssegnatari(ticket).some((nome) => nome === currentOperator);
  const isUnassigned = (ticket: TicketListRow) => nomiAssegnatari(ticket).length === 0;

  const azioniTicket = (t: TicketListRow, mini = false) => {
    const puoPrendere = isUnassigned(t) && t.stato !== "CHIUSO" && Boolean(onTakeTicket);
    const puoRilasciare = isAssignedToMe(t) && t.stato !== "CHIUSO" && Boolean(onReleaseTicket);
    const puoEliminare = canDelete && Boolean(onDeleteTicket);
    // "Assegna" serve solo sui ticket ancora da prendere: se il ticket e' gia'
    // in carico ad altri l'azione utile dalla dashboard e' "Collabora".
    const puoAssegnare =
      isUnassigned(t) && Boolean(onAssignTicket) && t.stato !== "CHIUSO";
    // Collabora = aggiungiti come co-assegnatario a un ticket gia' in carico
    // ad altri (stessa regola del dettaglio: solo ticket in corso).
    const puoCollaborare =
      !isUnassigned(t) &&
      !isAssignedToMe(t) &&
      t.stato === "IN_CORSO" &&
      Boolean(onCollaborateTicket);
    if (
      !puoPrendere &&
      !puoRilasciare &&
      !puoEliminare &&
      !puoAssegnare &&
      !puoCollaborare
    ) {
      return null;
    }
    if (mini) {
      return (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          {puoCollaborare && onCollaborateTicket && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onCollaborateTicket(t.id);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-stato-info-bordo bg-stato-info-bg px-2.5 py-1 text-[10px] font-semibold text-stato-info-testo shadow-sm transition hover:bg-stato-info-bordo focus:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro"
              title="Aggiungiti come co-assegnatario per collaborare"
              aria-label="Collabora a questo ticket"
            >
              <UserPlusIcon className="h-3 w-3" />
              Collabora
            </button>
          )}
          {puoPrendere && onTakeTicket && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onTakeTicket(t.id);
              }}
              className="cursor-pointer rounded-full bg-lime px-2.5 py-1 text-[10px] font-semibold text-lime-testo transition hover:bg-lime-scuro focus:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro"
              title="Prendi in carico"
              aria-label="Prendi in carico questo ticket"
            >
              Prendi in carico
            </button>
          )}
          {puoAssegnare && onAssignTicket && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onAssignTicket(t);
              }}
              className="cursor-pointer rounded-full border border-inchiostro/20 bg-white px-2.5 py-1 text-[10px] font-semibold text-inchiostro shadow-sm transition hover:border-inchiostro/45 hover:bg-crema-scuro focus:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro"
              title="Assegna a un altro operatore"
              aria-label="Assegna questo ticket a un operatore"
            >
              Assegna
            </button>
          )}
          {puoRilasciare && onReleaseTicket && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onReleaseTicket(t.id);
              }}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-control border border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo transition hover:bg-stato-attesa-bordo focus:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro"
              title="Rilascia ticket"
              aria-label="Rilascia questo ticket"
            >
              <UserMinusIcon className="h-3 w-3" />
            </button>
          )}
          {puoEliminare && onDeleteTicket && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onDeleteTicket(t.id);
              }}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-control text-caldo-testo opacity-0 transition hover:bg-stato-urgenza-bg hover:text-stato-urgenza-testo focus:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro group-hover:opacity-100"
              title="Elimina ticket"
              aria-label="Elimina definitivamente questo ticket"
            >
              <TrashIcon className="h-3 w-3" />
            </button>
          )}
        </div>
      );
    }
    const dimBtn = "h-7 w-7";
    const dimIcona = "h-3.5 w-3.5";
    return (
      <div className="flex shrink-0 items-center gap-1">
        {puoCollaborare && onCollaborateTicket && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onCollaborateTicket(t.id);
            }}
            className={`flex ${dimBtn} cursor-pointer items-center justify-center rounded-control border border-stato-info-bordo bg-stato-info-bg text-stato-info-testo transition-colors duration-200 hover:bg-stato-info-bordo focus:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro`}
            title="Collabora (aggiungiti come co-assegnatario)"
            aria-label="Collabora a questo ticket"
          >
            <UserPlusIcon className={dimIcona} />
          </button>
        )}
        {puoPrendere && onTakeTicket && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onTakeTicket(t.id);
            }}
            className={`flex ${dimBtn} cursor-pointer items-center justify-center rounded-control border border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo transition-colors duration-200 hover:bg-stato-ok-bordo focus:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro`}
            title="Prendi in carico"
            aria-label="Prendi in carico questo ticket"
          >
            <UserPlusIcon className={dimIcona} />
          </button>
        )}
        {puoRilasciare && onReleaseTicket && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onReleaseTicket(t.id);
            }}
            className={`flex ${dimBtn} cursor-pointer items-center justify-center rounded-control border border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo transition-colors duration-200 hover:bg-stato-attesa-bordo focus:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro`}
            title="Rilascia ticket"
            aria-label="Rilascia questo ticket"
          >
            <UserMinusIcon className={dimIcona} />
          </button>
        )}
        {puoEliminare && onDeleteTicket && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDeleteTicket(t.id);
            }}
            className={`flex ${dimBtn} cursor-pointer items-center justify-center rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo transition-colors duration-200 hover:bg-stato-urgenza-bordo focus:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro`}
            title="Elimina ticket"
            aria-label="Elimina definitivamente questo ticket"
          >
            <TrashIcon className={dimIcona} />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tickets.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-2xl bg-lime text-lime-testo shadow-[0_12px_30px_-14px_rgba(180,224,60,0.9)]">
              <TicketIcon className="h-6 w-6" />
            </span>
            <div>
              <p className="text-sm font-semibold text-inchiostro">
                Nessun ticket con questi filtri
              </p>
              <p className="mt-1 text-xs text-caldo-testo">
                Allarga la ricerca o cambia modulo per vedere altri ticket.
              </p>
            </div>
          </div>
        )}

        {variante === "mini"
          ? tickets.map((t) => {
              const trascinabile = Boolean(canDragTicket?.(t));
              const arrivo = dataArrivo(t);
              return (
                <Link
                  key={t.id}
                  href={`/tickets/${t.id}`}
                  draggable={trascinabile}
                  onDragStart={
                    trascinabile
                      ? (event) => onDragTicketStart?.(t, event)
                      : undefined
                  }
                  onDragEnd={trascinabile ? onDragTicketEnd : undefined}
                  title={
                    trascinabile
                      ? "Trascina su «I miei ticket» per prenderlo in carico, oppure nel Gestore dei tempi per avviare il timer"
                      : undefined
                  }
                  className={`group mx-1 my-0.5 flex items-center gap-1.5 rounded-xl border px-2 py-1.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro/40 ${
                    PRIORITY_SURFACE_STYLES[t.priorita]
                  } ${
                    t.ha_risposta_cliente ? "ring-1 ring-lime ring-offset-1 ring-offset-white" : ""
                  } ${trascinabile ? "cursor-grab active:cursor-grabbing" : ""}`}
                >
                  {trascinabile && (
                    <GripVerticalIcon className="h-3 w-3 shrink-0 text-caldo-testo/35 transition group-hover:text-caldo-testo" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1">
                      <span className="tabular shrink-0 text-[10px] font-semibold leading-4 text-caldo-testo">
                        {t.numero}
                      </span>
                      <PriorityBadge priorita={t.priorita} />
                      {t.ha_risposta_cliente ? (
                        <BadgeRispostaCliente ticket={t} />
                      ) : (
                        t.ha_aggiornamento && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime ring-1 ring-lime-testo/40"
                            title="Aggiornamento non letto"
                            aria-label="Aggiornamento non letto"
                          />
                        )
                      )}
                      <span
                        className="tabular ml-auto shrink-0 text-[10px] font-medium leading-4 text-caldo-testo/80"
                        title={arrivo.titolo}
                      >
                        {arrivo.testo}
                      </span>
                    </div>
                    <p className="truncate text-[13px] font-semibold leading-4 text-inchiostro">
                      {t.sommario_problema}
                    </p>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] leading-3 text-caldo-testo">
                      <p className="min-w-0 truncate">
                        {t.cliente}
                        {t.contatto && t.contatto !== t.cliente ? ` · ${t.contatto}` : ""}
                      </p>
                      <StatusBadge stato={t.stato} />
                      <OperatoreChip
                        ticket={t}
                        assegnatoAMe={isAssignedToMe(t)}
                        nonAssegnato={isUnassigned(t)}
                        currentOperator={currentOperator}
                      />
                    </div>
                  </div>
                  {azioniTicket(t, true)}
                </Link>
              );
            })
          : variante === "compatto"
          ? tickets.map((t) => {
              const trascinabile = Boolean(canDragTicket?.(t));
              const arrivo = dataArrivo(t);
              return (
                <Link
                  key={t.id}
                  href={`/tickets/${t.id}`}
                  draggable={trascinabile}
                  onDragStart={
                    trascinabile
                      ? (event) => onDragTicketStart?.(t, event)
                      : undefined
                  }
                  onDragEnd={trascinabile ? onDragTicketEnd : undefined}
                  title={
                    trascinabile
                      ? "Trascina nel Gestore dei tempi per avviare il timer su questo ticket"
                      : undefined
                  }
                  className={`group mx-1 my-0.5 flex flex-col gap-1 rounded-xl border px-2.5 py-1.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro/40 ${
                    PRIORITY_SURFACE_STYLES[t.priorita]
                  } ${
                    t.ha_risposta_cliente ? "ring-1 ring-lime ring-offset-1 ring-offset-white" : ""
                  } ${trascinabile ? "cursor-grab active:cursor-grabbing" : ""}`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {trascinabile && (
                      <GripVerticalIcon className="h-3 w-3 shrink-0 text-caldo-testo/35 transition group-hover:text-caldo-testo" />
                    )}
                    <span className="tabular shrink-0 text-[10px] font-semibold leading-4 text-caldo-testo">
                      {t.numero}
                    </span>
                    <PriorityBadge priorita={t.priorita} />
                    {t.ha_risposta_cliente ? (
                      <BadgeRispostaCliente ticket={t} />
                    ) : (
                      t.ha_aggiornamento && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime ring-1 ring-lime-testo/40"
                          title="Aggiornamento non letto"
                          aria-label="Aggiornamento non letto"
                        />
                      )
                    )}
                    <span
                      className="tabular ml-auto shrink-0 text-[10px] font-medium leading-4 text-caldo-testo/80"
                      title={arrivo.titolo}
                    >
                      {arrivo.testo}
                    </span>
                    {azioniTicket(t)}
                  </div>

                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <p className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-4 text-inchiostro">
                      {t.sommario_problema}
                    </p>
                    <span
                      className="max-w-[40%] shrink-0 truncate text-[10px] leading-3 text-caldo-testo"
                      title={`${t.cliente}${t.modulo_software ? ` · ${t.modulo_software}` : ""}`}
                    >
                      {t.cliente}
                      {t.modulo_software ? ` · ${t.modulo_software}` : ""}
                    </span>
                  </div>

                  <div className="flex min-w-0 flex-wrap items-center gap-1 text-[9px] text-caldo-testo">
                    <StatusBadge stato={t.stato} />
                    {t.data_scadenza && (
                      <ScadenzaChip data={t.data_scadenza} chiuso={t.stato === "CHIUSO"} />
                    )}
                    <SlaBadge evidenza={t.sla_evidenza} />
                    <OperatoreChip
                      ticket={t}
                      assegnatoAMe={isAssignedToMe(t)}
                      nonAssegnato={isUnassigned(t)}
                      currentOperator={currentOperator}
                    />
                  </div>
                </Link>
              );
            })
          : tickets.map((t) => (
              <Link
                key={t.id}
                href={`/tickets/${t.id}`}
                className="flex items-center gap-3 border-b border-crema-bordo px-4 py-3 transition-colors duration-200 hover:bg-crema-scuro"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-stato-neutro-bg text-caldo-testo">
                  <TicketIcon className="h-4 w-4" />
                </span>

                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline gap-2 truncate">
                    <span className="tabular shrink-0 text-xs font-bold text-caldo-testo">
                      {t.numero}
                    </span>
                    {t.ha_aggiornamento && (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime ring-1 ring-lime-testo/40"
                        title="Aggiornamento non letto"
                        aria-label="Aggiornamento non letto"
                      />
                    )}
                    <span className="truncate text-sm font-semibold text-inchiostro">
                      {t.cliente}
                    </span>
                  </p>
                  <p className="truncate text-xs text-caldo-testo">{t.sommario_problema}</p>
                  <p className="mt-0.5 truncate text-[11px] text-caldo-testo/80">
                    {t.modulo_software}
                  </p>
                </div>

                {/* Assegnatari */}
                <div className="w-32 shrink-0">
                  {(() => {
                    const nomi = nomiAssegnatari(t);
                    if (nomi.length === 0) {
                      return (
                        // "Disponibile" e' uno stato ATTIVO, non un avviso: usa la
                        // famiglia attesa (peach), non l'ambra generica di prima.
                        <span className="inline-flex items-center gap-1 rounded-control border border-dashed border-stato-attesa-bordo bg-stato-attesa-bg px-2 py-1.5 text-xs font-semibold text-stato-attesa-testo">
                          <span className="h-1.5 w-1.5 rounded-full bg-stato-attesa-testo/50" />
                          Disponibile
                        </span>
                      );
                    }
                    const etichetta = nomi
                      .map((nome) => (nome === currentOperator ? "Tu" : nome))
                      .join(", ");
                    return (
                      <div
                        title={etichetta}
                        className={`flex items-center gap-1.5 rounded-control border px-2 py-1.5 text-xs font-semibold ${
                          isAssignedToMe(t)
                            ? "border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo"
                            : "border-stato-neutro-bordo bg-stato-neutro-bg text-stato-neutro-testo"
                        }`}
                      >
                        <UserIcon className="h-3 w-3 shrink-0" />
                        <span className="truncate">{etichetta}</span>
                      </div>
                    );
                  })()}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {t.data_scadenza && (
                    <ScadenzaChip data={t.data_scadenza} chiuso={t.stato === "CHIUSO"} />
                  )}
                  <SlaBadge evidenza={t.sla_evidenza} />
                  <PriorityBadge priorita={t.priorita} />
                  <StatusBadge stato={t.stato} />
                </div>

                <span
                  className="tabular w-24 shrink-0 text-right text-xs text-caldo-testo"
                  title={dataArrivo(t).titolo}
                >
                  {dataArrivo(t).testo}
                </span>

                {azioniTicket(t)}
              </Link>
            ))}
      </div>

      {totale > 0 && (
        <div className="flex items-center justify-between border-t border-crema-bordo/70 px-4 py-2.5">
          <button
            type="button"
            disabled={pagina <= 1}
            onClick={() => onPageChange(pagina - 1)}
            className="cursor-pointer rounded-full border border-white/70 bg-white/70 px-3 py-1.5 text-xs font-semibold text-caldo-testo shadow-sm transition-colors duration-200 hover:bg-white hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-40"
          >
            ‹ Prec
          </button>
          <span className="tabular text-xs font-medium text-caldo-testo">
            Pagina {pagina} di {pagine}
          </span>
          <button
            type="button"
            disabled={pagina >= pagine}
            onClick={() => onPageChange(pagina + 1)}
            className="cursor-pointer rounded-full border border-white/70 bg-white/70 px-3 py-1.5 text-xs font-semibold text-caldo-testo shadow-sm transition-colors duration-200 hover:bg-white hover:text-inchiostro disabled:cursor-not-allowed disabled:opacity-40"
          >
            Succ ›
          </button>
        </div>
      )}
    </div>
  );
}

function SlaBadge({ evidenza }: { evidenza: TicketListRow["sla_evidenza"] }) {
  if (evidenza === "scaduto") {
    return (
      <span
        className="rounded border border-stato-urgenza-bordo bg-stato-urgenza-bg px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stato-urgenza-testo"
        title="SLA superato"
      >
        SLA
      </span>
    );
  }
  if (evidenza === "in_scadenza") {
    return (
      <span
        className="rounded border border-stato-attesa-bordo bg-stato-attesa-bg px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stato-attesa-testo"
        title="SLA in scadenza"
      >
        SLA
      </span>
    );
  }
  return null;
}

function dataBreveIt(iso: string): string {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}/${m}` : iso;
}

function ScadenzaChip({ data, chiuso }: { data: string; chiuso: boolean }) {
  const oggi = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const scaduta = !chiuso && data < oggi;
  return (
    <span
      title={`Scadenza ${data}`}
      className={`hidden shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold sm:inline-flex ${
        scaduta
          ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
          : "border-crema-contorno bg-white text-caldo-testo"
      }`}
    >
      {dataBreveIt(data)}
    </span>
  );
}

function OperatoreChip({
  ticket,
  assegnatoAMe,
  nonAssegnato,
  currentOperator = "",
}: {
  ticket: TicketListRow;
  assegnatoAMe: boolean;
  nonAssegnato: boolean;
  currentOperator?: string;
}) {
  if (nonAssegnato) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-stato-attesa-bordo bg-stato-attesa-bg px-1.5 py-0.5 text-[10px] font-semibold text-stato-attesa-testo">
        <span className="h-1 w-1 rounded-full bg-stato-attesa-testo/60" />
        Non assegnato
      </span>
    );
  }

  const nomi = ticket.assegnatari?.length
    ? ticket.assegnatari.map((a) => a.nome)
    : ticket.operatore
      ? [ticket.operatore]
      : [];
  const nomiMostrati = nomi.map((nome) =>
    currentOperator && nome === currentOperator ? "Tu" : nome
  );
  const ordinati = assegnatoAMe
    ? [...nomiMostrati.filter((n) => n === "Tu"), ...nomiMostrati.filter((n) => n !== "Tu")]
    : nomiMostrati;
  const etichetta =
    ordinati.length <= 2
      ? ordinati.join(", ")
      : `${ordinati[0]} +${ordinati.length - 1}`;

  return (
    <span
      title={ordinati.join(", ")}
      className={`inline-flex max-w-[200px] shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${
        assegnatoAMe
          ? "border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo"
          : "border-stato-neutro-bordo bg-stato-neutro-bg text-stato-neutro-testo"
      }`}
    >
      <UserIcon className="h-2.5 w-2.5 shrink-0" />
      <span className="truncate">{etichetta}</span>
    </span>
  );
}
