"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useDebounce } from "@/lib/useDebounce";
import { usePolling } from "@/lib/usePolling";
import { caricaApi, datoImmediato } from "@/lib/api-cache";
import { useOperatore } from "@/lib/operatore-client";
import { leggiPreferenza, scriviPreferenza } from "@/lib/preferenze-client";
import { useTempiAzioni } from "@/components/TempiContext";
import type {
  DashboardData,
  ProgettoListRow,
  TaskScadenzaDashboard,
  TicketListRow,
} from "@/lib/types";
import DashboardCockpit from "@/components/dashboard/DashboardCockpit";
import TicketUrgentiBanner from "@/components/dashboard/TicketUrgentiBanner";
import {
  FILTRI_DASHBOARD_DEFAULT,
  type FiltriDashboardState,
} from "@/components/dashboard/FiltriDashboard";
import PannelloListaTicket from "@/components/dashboard/PannelloListaTicket";
import ProgettiLavorazioneCard from "@/components/dashboard/ProgettiLavorazioneCard";
import TaskLavorareCard from "@/components/dashboard/TaskLavorareCard";
import TimerDashboardCard from "@/components/dashboard/TimerDashboardCard";
import EmailDaVerificareCard from "@/components/dashboard/EmailDaVerificareCard";
import RichiesteContattoCard from "@/components/dashboard/RichiesteContattoCard";
import EventiSettimanaCard from "@/components/dashboard/EventiSettimanaCard";
import NuovoTicketModal from "@/components/NuovoTicketModal";
import AssegnaTicketModal from "@/components/ticket/AssegnaTicketModal";
import { TicketIcon, UserIcon } from "@/components/icons";

const PAGE_SIZE = 16;
// La coda "Ticket in arrivo" è il pannello più alto della dashboard: carica
// più righe per pagina così lo scroll iniziale è già pieno di ticket.
const PAGE_SIZE_IN_ARRIVO = 20;

const ORDINE_TICKET_CHIAVE = "ticket-dashboard:ordina";
const ORDINI_TICKET_VALIDI = ["attivita", "data_desc", "data_asc", "priorita"] as const;

export default function Dashboard() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [erroreDashboard, setErroreDashboard] = useState("");
  const [moduli, setModuli] = useState<string[]>([]);
  const [showNuovoTicket, setShowNuovoTicket] = useState(false);
  const [ticketDaAssegnare, setTicketDaAssegnare] = useState<TicketListRow | null>(null);
  const [erroreAzioni, setErroreAzioni] = useState("");
  const [ticketTrascinato, setTicketTrascinato] = useState<{
    ticket: TicketListRow;
    origine: "arrivo" | "miei";
  } | null>(null);
  const [dropAttivo, setDropAttivo] = useState(false);
  const [taskTrascinata, setTaskTrascinata] = useState<TaskScadenzaDashboard | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [progettiLavorazione, setProgettiLavorazione] = useState<ProgettoListRow[]>([]);
  const [loadingProgetti, setLoadingProgetti] = useState(true);
  const [erroreProgetti, setErroreProgetti] = useState("");
  const seqProgetti = useRef(0);
  const { avvia: avviaTimer } = useTempiAzioni();

  // Filtri condivisi dalle due liste. L'operatore non è un filtro: è lo scope
  // del pannello (sinistra = non assegnati, destra = miei).
  const [filtri, setFiltri] = useState<FiltriDashboardState>(FILTRI_DASHBOARD_DEFAULT);
  const [preferenzeCaricate, setPreferenzeCaricate] = useState(false);
  const qDebounce = useDebounce(filtri.q, 250);

  const [vistaInArrivo, setVistaInArrivo] = useState<"arrivo" | "team">("arrivo");
  const [soloRisposteCliente, setSoloRisposteCliente] = useState(false);
  const [risposteInArrivo, setRisposteInArrivo] = useState(0);
  const [inArrivo, setInArrivo] = useState<TicketListRow[]>([]);
  const [totaleInArrivo, setTotaleInArrivo] = useState(0);
  const [paginaInArrivo, setPaginaInArrivo] = useState(1);
  const [loadingInArrivo, setLoadingInArrivo] = useState(true);
  const [erroreInArrivo, setErroreInArrivo] = useState("");
  const seqInArrivo = useRef(0);

  const [miei, setMiei] = useState<TicketListRow[]>([]);
  const [totaleMiei, setTotaleMiei] = useState(0);
  const [paginaMiei, setPaginaMiei] = useState(1);
  const [risposteMiei, setRisposteMiei] = useState(0);
  const [loadingMiei, setLoadingMiei] = useState(true);
  const [erroreMiei, setErroreMiei] = useState("");
  const [vistaMiei, setVistaMiei] = useState<"aperti" | "chiusi" | "tutti">("aperti");
  const seqMiei = useRef(0);

  const { operatore } = useOperatore();
  const currentOperator = operatore?.nome ?? dashboard?.operatore.nome ?? "";
  const caricamentoSintesi = dashboard === null && erroreDashboard === "";
  const caricamentoListe = loadingInArrivo || loadingMiei;

  const seqDashboard = useRef(0);

  const loadDashboard = useCallback(async (forza = false) => {
    const seq = ++seqDashboard.current;

    const subito = datoImmediato<{ dashboard: DashboardData; moduli: string[] }>(
      "/api/dashboard"
    );
    if (subito) {
      setDashboard(subito.dashboard);
      setModuli(subito.moduli);
    }

    try {
      const data = await caricaApi<{ dashboard: DashboardData; moduli: string[] }>(
        "/api/dashboard",
        { forza }
      );
      if (seq !== seqDashboard.current) return;
      setDashboard(data.dashboard);
      setModuli(data.moduli);
      setErroreDashboard("");
    } catch (err) {
      if (seq !== seqDashboard.current) return;
      setErroreDashboard(
        err instanceof Error ? err.message : "Errore di caricamento della sintesi."
      );
    }
  }, []);

  const loadInArrivo = useCallback(
    async (forza = false) => {
      if (vistaInArrivo === "team" && !currentOperator) return;
      const seq = ++seqInArrivo.current;
      const params = new URLSearchParams({
        stato: filtri.stato,
        priorita: filtri.priorita,
        q: qDebounce,
        ordina: filtri.ordina,
        operatore:
          vistaInArrivo === "team"
            ? `__ASSEGNATI_ALTRI__:${currentOperator}`
            : "__UNASSIGNED__",
        pagina: String(paginaInArrivo),
        paginaSize: String(PAGE_SIZE_IN_ARRIVO),
      });
      if (soloRisposteCliente) params.set("risposta_cliente", "1");
      const url = `/api/tickets?${params.toString()}`;

      const subito = datoImmediato<{
        tickets: TicketListRow[];
        totale: number;
        risposte_cliente_non_lette?: number;
      }>(url);
      if (subito) {
        setInArrivo(subito.tickets);
        setTotaleInArrivo(subito.totale);
        setRisposteInArrivo(subito.risposte_cliente_non_lette ?? 0);
        setLoadingInArrivo(false);
      } else {
        setLoadingInArrivo(true);
      }
      setErroreInArrivo("");
      try {
        const data = await caricaApi<{
          tickets: TicketListRow[];
          totale: number;
          risposte_cliente_non_lette?: number;
        }>(url, { forza });
        if (seq !== seqInArrivo.current) return;
        setInArrivo(data.tickets);
        setTotaleInArrivo(data.totale);
        setRisposteInArrivo(data.risposte_cliente_non_lette ?? 0);
      } catch (err) {
        if (seq === seqInArrivo.current) {
          setErroreInArrivo(
            err instanceof Error ? err.message : "Errore di caricamento."
          );
        }
      } finally {
        if (seq === seqInArrivo.current) setLoadingInArrivo(false);
      }
    },
    [
      filtri.stato,
      filtri.priorita,
      filtri.ordina,
      qDebounce,
      paginaInArrivo,
      soloRisposteCliente,
      vistaInArrivo,
      currentOperator,
    ]
  );

  const loadMiei = useCallback(
    async (forza = false) => {
      if (!currentOperator) return;
      const seq = ++seqMiei.current;
      const statoMiei =
        vistaMiei === "chiusi"
          ? "CHIUSO"
          : filtri.stato === "CHIUSO"
            ? "TUTTI"
            : filtri.stato;
      const params = new URLSearchParams({
        stato: statoMiei,
        priorita: filtri.priorita,
        q: qDebounce,
        ordina: filtri.ordina,
        operatore: currentOperator,
        pagina: String(paginaMiei),
        paginaSize: String(PAGE_SIZE),
      });
      if (vistaMiei === "tutti" && statoMiei === "TUTTI") {
        params.set("includi_chiusi", "1");
      }
      if (soloRisposteCliente) params.set("risposta_cliente", "1");
      const url = `/api/tickets?${params.toString()}`;

      const subito = datoImmediato<{
        tickets: TicketListRow[];
        totale: number;
        risposte_cliente_non_lette?: number;
      }>(url);
      if (subito) {
        setMiei(subito.tickets);
        setTotaleMiei(subito.totale);
        setRisposteMiei(subito.risposte_cliente_non_lette ?? 0);
        setLoadingMiei(false);
      } else {
        setLoadingMiei(true);
      }
      setErroreMiei("");
      try {
        const data = await caricaApi<{
          tickets: TicketListRow[];
          totale: number;
          risposte_cliente_non_lette?: number;
        }>(url, { forza });
        if (seq !== seqMiei.current) return;
        setMiei(data.tickets);
        setTotaleMiei(data.totale);
        setRisposteMiei(data.risposte_cliente_non_lette ?? 0);
      } catch (err) {
        if (seq === seqMiei.current) {
          setErroreMiei(
            err instanceof Error ? err.message : "Errore di caricamento."
          );
        }
      } finally {
        if (seq === seqMiei.current) setLoadingMiei(false);
      }
    },
    [
      filtri.stato,
      filtri.priorita,
      filtri.ordina,
      qDebounce,
      paginaMiei,
      soloRisposteCliente,
      currentOperator,
      vistaMiei,
    ]
  );

  const loadProgetti = useCallback(async (forza = false) => {
    const seq = ++seqProgetti.current;
    setErroreProgetti("");
    try {
      const data = await caricaApi<{ progetti?: ProgettoListRow[] }>(
        "/api/progetti?stato=IN_CORSO&paginaSize=6",
        { forza }
      );
      if (seq !== seqProgetti.current) return;
      setProgettiLavorazione(data.progetti ?? []);
    } catch (err) {
      if (seq !== seqProgetti.current) return;
      setErroreProgetti(
        err instanceof Error ? err.message : "Errore nel caricamento dei progetti."
      );
    } finally {
      if (seq === seqProgetti.current) setLoadingProgetti(false);
    }
  }, []);

  useEffect(() => {
    void loadProgetti();
  }, [loadProgetti]);

  const progettiMedia = useMemo(() => {
    const valori = progettiLavorazione
      .map((p) => {
        const totale = Number(p.num_attivita ?? 0);
        if (totale <= 0) return null;
        return Math.round((Number(p.num_attivita_completate ?? 0) / totale) * 100);
      })
      .filter((v): v is number => v !== null);
    if (valori.length === 0) return null;
    return Math.round(valori.reduce((acc, v) => acc + v, 0) / valori.length);
  }, [progettiLavorazione]);

  const taskAperte = useMemo(
    () => (dashboard?.mie_task ?? []).filter((t) => t.stato !== "COMPLETATA"),
    [dashboard?.mie_task]
  );

  const assegnatariInizialiModal = useMemo(
    () => (ticketDaAssegnare?.assegnatari ?? []).map((a) => a.id),
    [ticketDaAssegnare]
  );

  useEffect(() => {
    const salvato = leggiPreferenza(ORDINE_TICKET_CHIAVE);
    if (
      salvato &&
      (ORDINI_TICKET_VALIDI as readonly string[]).includes(salvato)
    ) {
      setFiltri((prev) => ({ ...prev, ordina: salvato }));
    }
    setPreferenzeCaricate(true);
  }, []);

  useEffect(() => {
    if (!preferenzeCaricate) return;
    scriviPreferenza(ORDINE_TICKET_CHIAVE, filtri.ordina);
  }, [filtri.ordina, preferenzeCaricate]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!preferenzeCaricate) return;
    void loadInArrivo();
  }, [loadInArrivo, preferenzeCaricate]);

  useEffect(() => {
    if (!preferenzeCaricate) return;
    void loadMiei();
  }, [loadMiei, preferenzeCaricate]);

  // Un solo poll per dashboard e liste: la scheda nascosta lo ferma.
  usePolling(
    useCallback(() => {
      void loadDashboard(true);
      void loadInArrivo(true);
      void loadMiei(true);
      void loadProgetti(true);
    }, [loadDashboard, loadInArrivo, loadMiei, loadProgetti]),
    30000
  );

  // Da /direzione "Nuovo ticket" arriva come /?nuovo=1.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("nuovo") !== "1") return;
    setShowNuovoTicket(true);
    params.delete("nuovo");
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}`
    );
  }, []);

  const handleFiltersChange = useCallback((patch: Partial<FiltriDashboardState>) => {
    setFiltri((prev) => ({ ...prev, ...patch }));
    if (patch.ordina) scriviPreferenza(ORDINE_TICKET_CHIAVE, patch.ordina);
    setPaginaInArrivo(1);
    setPaginaMiei(1);
  }, []);

  const azzeraFiltri = useCallback(() => {
    setFiltri(FILTRI_DASHBOARD_DEFAULT);
    scriviPreferenza(ORDINE_TICKET_CHIAVE, FILTRI_DASHBOARD_DEFAULT.ordina);
    setVistaMiei("aperti");
    setSoloRisposteCliente(false);
    setPaginaInArrivo(1);
    setPaginaMiei(1);
  }, []);

  const toggleRisposteCliente = useCallback(() => {
    setSoloRisposteCliente((attivo) => !attivo);
    setPaginaInArrivo(1);
    setPaginaMiei(1);
  }, []);

  const refresh = useCallback(() => {
    void loadDashboard(true);
    void loadInArrivo(true);
    void loadMiei(true);
    void loadProgetti(true);
    setRefreshNonce((n) => n + 1);
  }, [loadDashboard, loadInArrivo, loadMiei, loadProgetti]);

  const aggiornaTask = useCallback(() => {
    void loadDashboard(true);
    void loadProgetti(true);
  }, [loadDashboard, loadProgetti]);

  // Prendi/rilascia: aggiornamento ottimistico su entrambe le liste, poi
  // riallineamento dal server (una riga può passare da una lista all'altra).
  const aggiornaStatoTicket = useCallback(
    async (id: string, stato: "IN_CORSO" | "NUOVO") => {
      const mioId = operatore?.id ?? null;
      const applica = (prev: TicketListRow[]) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          const attuali =
            t.assegnatari && t.assegnatari.length > 0
              ? t.assegnatari
              : t.operatore
                ? [{ id: "__legacy__", nome: t.operatore }]
                : [];
          const nuovi =
            stato === "IN_CORSO"
              ? mioId && !attuali.some((a) => a.id === mioId)
                ? [...attuali, { id: mioId, nome: currentOperator }]
                : attuali
              : attuali.filter((a) => a.id !== mioId);
          return {
            ...t,
            stato,
            operatore: nuovi[0]?.nome ?? null,
            assegnatari: nuovi.filter((a) => a.id !== "__legacy__"),
          };
        });
      setInArrivo(applica);
      setMiei(applica);
      setErroreAzioni("");
      try {
        const res = await fetch(`/api/tickets/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stato }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as { error?: string }).error ?? "Errore di aggiornamento.");
        }
        void loadDashboard(true);
        void loadInArrivo(true);
        void loadMiei(true);
      } catch (err) {
        setErroreAzioni(err instanceof Error ? err.message : "Errore di aggiornamento.");
        void loadInArrivo(true);
        void loadMiei(true);
      }
    },
    [currentOperator, loadDashboard, loadInArrivo, loadMiei, operatore?.id]
  );

  const handleDragTaskStart = useCallback(
    (task: TaskScadenzaDashboard, event: DragEvent<HTMLDivElement>) => {
      if (task.stato === "COMPLETATA") {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-dashboard-task-id", task.id);
      event.dataTransfer.setData("text/plain", task.id);
      setTaskTrascinata(task);
    },
    []
  );

  const handleDragTaskEnd = useCallback(() => setTaskTrascinata(null), []);

  const avviaTimerTask = useCallback(
    (taskId: string) => {
      const task = (dashboard?.mie_task ?? []).find((t) => t.id === taskId);
      setTaskTrascinata(null);
      if (!task || task.stato === "COMPLETATA") return;
      void avviaTimer({ attivita_id: task.id });
    },
    [avviaTimer, dashboard?.mie_task]
  );

  const ticketNonAssegnato = useCallback(
    (ticket: TicketListRow): boolean =>
      !(ticket.assegnatari && ticket.assegnatari.length > 0) && !ticket.operatore,
    []
  );

  const handleDragTicketStart = useCallback(
    (ticket: TicketListRow, event: DragEvent<HTMLAnchorElement>) => {
      if (ticket.stato === "CHIUSO") {
        event.preventDefault();
        return;
      }
      // Trascinabile sia verso «I miei ticket» (presa in carico) sia verso il
      // Gestore dei tempi (avvio timer sul ticket).
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-ticket-dashboard-id", ticket.id);
      event.dataTransfer.setData("application/x-dashboard-ticket-id", ticket.id);
      event.dataTransfer.setData("text/plain", ticket.id);
      setTicketTrascinato({ ticket, origine: "arrivo" });
    },
    []
  );

  const handleDragTicketTimerStart = useCallback(
    (ticket: TicketListRow, event: DragEvent<HTMLAnchorElement>) => {
      if (ticket.stato === "CHIUSO") {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-dashboard-ticket-id", ticket.id);
      event.dataTransfer.setData("text/plain", ticket.id);
      setTicketTrascinato({ ticket, origine: "miei" });
    },
    []
  );

  const handleDragTicketEnd = useCallback(() => {
    setTicketTrascinato(null);
    setDropAttivo(false);
  }, []);

  const handleDragOverMiei = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      const tipi = Array.from(event.dataTransfer.types);
      const daArrivo =
        ticketTrascinato?.origine === "arrivo" ||
        tipi.includes("application/x-ticket-dashboard-id");
      if (!daArrivo) return;
      if (ticketTrascinato && !ticketNonAssegnato(ticketTrascinato.ticket)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setDropAttivo(true);
    },
    [ticketNonAssegnato, ticketTrascinato]
  );

  const handleDragLeaveMiei = useCallback((event: DragEvent<HTMLDivElement>) => {
    const prossimo = event.relatedTarget as Node | null;
    if (!prossimo || !event.currentTarget.contains(prossimo)) setDropAttivo(false);
  }, []);

  const handleDropMiei = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      if (ticketTrascinato && ticketTrascinato.origine !== "arrivo") return;
      const id =
        event.dataTransfer.getData("application/x-ticket-dashboard-id") ||
        (ticketTrascinato?.origine === "arrivo"
          ? event.dataTransfer.getData("text/plain")
          : "");
      if (!id) return;
      event.preventDefault();
      setDropAttivo(false);
      setTicketTrascinato(null);
      const ticket = inArrivo.find((t) => t.id === id);
      if (!ticket || !ticketNonAssegnato(ticket)) return;
      void aggiornaStatoTicket(ticket.id, "IN_CORSO");
    },
    [aggiornaStatoTicket, inArrivo, ticketNonAssegnato, ticketTrascinato]
  );

  const avviaTimerTicket = useCallback(
    (ticketId: string) => {
      const ticket =
        ticketTrascinato?.ticket.id === ticketId
          ? ticketTrascinato.ticket
          : [...inArrivo, ...miei].find((t) => t.id === ticketId);
      setTicketTrascinato(null);
      if (!ticket || ticket.stato === "CHIUSO") return;
      void avviaTimer({ ticket_id: ticket.id });
    },
    [avviaTimer, inArrivo, miei, ticketTrascinato]
  );

  const eliminaTicket = useCallback(
    async (id: string) => {
      const conferma = window.confirm(
        "Eliminare definitivamente questo ticket? L'operazione non può essere annullata."
      );
      if (!conferma) return;
      setErroreAzioni("");
      try {
        const res = await fetch(`/api/tickets/${id}`, { method: "DELETE" });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as { error?: string }).error ?? "Errore di eliminazione.");
        }
        const senza = (prev: TicketListRow[]) => prev.filter((t) => t.id !== id);
        setInArrivo(senza);
        setMiei(senza);
        void loadDashboard(true);
        void loadInArrivo(true);
        void loadMiei(true);
      } catch (err) {
        setErroreAzioni(
          err instanceof Error ? err.message : "Errore di eliminazione."
        );
      }
    },
    [loadDashboard, loadInArrivo, loadMiei]
  );

  return (
    <div className="flex h-full flex-col">
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-6 pt-4 sm:px-6">
        <DashboardCockpit
          filtri={filtri}
          onChange={handleFiltersChange}
          onAzzera={azzeraFiltri}
          onRefresh={refresh}
          refreshing={caricamentoListe}
          sintesi={dashboard?.sintesi ?? null}
          ticketUrgenti={dashboard?.ticket_urgenti.length ?? 0}
          ticketCritici={dashboard?.ticket_critici.length ?? 0}
          taskInLavorazione={taskAperte.length}
          taskInScadenza={dashboard?.sintesi.task_miei.in_scadenza ?? 0}
          progettiAttivi={dashboard?.sintesi.progetti_attivi ?? progettiLavorazione.length}
          progettiMedia={progettiMedia}
          inboxDaVerificare={dashboard?.inbox_da_verificare ?? 0}
          generatoIl={dashboard?.generato_il ?? null}
        />

        {erroreDashboard && (
          <p
            role="alert"
            className="mt-3 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
          >
            Sintesi non disponibile: {erroreDashboard}
          </p>
        )}

        {erroreAzioni && (
          <p
            role="alert"
            className="mt-3 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
          >
            {erroreAzioni}
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          {/* Colonna sinistra: ticket in arrivo + progetti */}
          <div className="flex min-w-0 flex-col gap-4 xl:col-span-4">
            <TicketUrgentiBanner urgenti={dashboard?.ticket_urgenti ?? []} />
            <PannelloListaTicket
              id="ticket-in-arrivo"
              titolo={
                vistaInArrivo === "team"
                  ? "Ticket assegnati ad altri"
                  : "Ticket in arrivo"
              }
              icona={TicketIcon}
              tickets={inArrivo}
              totale={totaleInArrivo}
              pagina={paginaInArrivo}
              paginaSize={PAGE_SIZE_IN_ARRIVO}
              onPageChange={setPaginaInArrivo}
              loading={loadingInArrivo}
              error={erroreInArrivo}
              variante="mini"
              risposteCliente={risposteInArrivo}
              filtroRisposteCliente={soloRisposteCliente}
              onToggleFiltroRisposteCliente={toggleRisposteCliente}
              vuotoTitolo={
                vistaInArrivo === "team"
                  ? "Nessun ticket assegnato ad altri"
                  : "Nessun ticket in arrivo"
              }
              vuotoTesto={
                vistaInArrivo === "team"
                  ? "Nessun ticket preso in carico da altri operatori con questi filtri. I tuoi ticket sono nella colonna «I miei ticket»."
                  : "La coda dei ticket non assegnati è vuota."
              }
              currentOperator={currentOperator}
              onTakeTicket={(ticketId) => void aggiornaStatoTicket(ticketId, "IN_CORSO")}
              onCollaborateTicket={(ticketId) =>
                void aggiornaStatoTicket(ticketId, "IN_CORSO")
              }
              onAssignTicket={(ticket) => setTicketDaAssegnare(ticket)}
              onDeleteTicket={eliminaTicket}
              canDelete
              vistaTicket={vistaInArrivo}
              onCambiaVistaTicket={(vista) => {
                setVistaInArrivo(vista);
                setPaginaInArrivo(1);
              }}
              onRefresh={() => void loadInArrivo(true)}
              onNuovoTicket={() => setShowNuovoTicket(true)}
              canDragTicket={(ticket) => ticket.stato !== "CHIUSO"}
              onDragTicketStart={handleDragTicketStart}
              onDragTicketEnd={handleDragTicketEnd}
               className="min-h-[50dvh] max-h-[75dvh] xl:max-h-[58dvh]"
            />
            <ProgettiLavorazioneCard
              progetti={progettiLavorazione}
              loading={loadingProgetti}
              errore={erroreProgetti}
            />
          </div>

          {/* Colonna centrale: i miei ticket + task da lavorare */}
          <div className="flex min-w-0 flex-col gap-4 xl:col-span-4">
            <div
              className="relative"
              onDragOver={handleDragOverMiei}
              onDragLeave={handleDragLeaveMiei}
              onDrop={handleDropMiei}
            >
              <PannelloListaTicket
                id="miei-ticket"
                titolo="I miei ticket"
                icona={UserIcon}
                tickets={miei}
                totale={totaleMiei}
                pagina={paginaMiei}
                paginaSize={PAGE_SIZE}
                onPageChange={setPaginaMiei}
                loading={loadingMiei}
                error={erroreMiei}
                variante="compatto"
                risposteCliente={risposteMiei}
                filtroRisposteCliente={soloRisposteCliente}
                onToggleFiltroRisposteCliente={toggleRisposteCliente}
                vuotoTitolo={
                  vistaMiei === "chiusi"
                    ? "Nessun ticket chiuso"
                    : "Nessun ticket assegnato a te"
                }
                vuotoTesto={
                  vistaMiei === "chiusi"
                    ? "Qui trovi i ticket chiusi a cui sei assegnato."
                    : "Prendi in carico un ticket dalla colonna di sinistra."
                }
                currentOperator={currentOperator}
                onReleaseTicket={(ticketId) => void aggiornaStatoTicket(ticketId, "NUOVO")}
                onDeleteTicket={eliminaTicket}
                canDelete
                onRefresh={() => void loadMiei(true)}
                vistaMiei={vistaMiei}
                onCambiaVistaMiei={(vista) => {
                  setVistaMiei(vista);
                  setPaginaMiei(1);
                }}
                canDragTicket={(ticket) => ticket.stato !== "CHIUSO"}
                onDragTicketStart={handleDragTicketTimerStart}
                onDragTicketEnd={handleDragTicketEnd}
                className="min-h-[50dvh] max-h-[75dvh] xl:max-h-[60dvh]"
              />
              {ticketTrascinato?.origine === "arrivo" &&
                ticketNonAssegnato(ticketTrascinato.ticket) && (
                <div
                  className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-card border-2 border-dashed transition-colors duration-200 ${
                    dropAttivo
                      ? "border-lime bg-lime/25"
                      : "border-lime/60 bg-lime/10"
                  }`}
                >
                  <span className="rounded-full bg-inchiostro px-4 py-2 text-xs font-semibold text-white shadow-glass">
                    {dropAttivo
                      ? "Rilascia per prenderlo in carico"
                      : "Trascina qui per prenderlo in carico"}
                  </span>
                </div>
              )}
            </div>

            <TaskLavorareCard
              task={taskAperte}
              caricamento={caricamentoSintesi}
              onModificata={aggiornaTask}
              onDragTaskStart={handleDragTaskStart}
              onDragTaskEnd={handleDragTaskEnd}
              taskTrascinataId={taskTrascinata?.id ?? null}
              className="max-h-[52dvh] xl:max-h-[36dvh]"
            />
          </div>

          {/* Colonna destra: timer, email da verificare, eventi della settimana */}
          <div className="flex min-w-0 flex-col gap-4 xl:col-span-4">
            <TimerDashboardCard
              taskTrascinata={taskTrascinata}
              ticketTrascinato={ticketTrascinato?.ticket ?? null}
              onDropTask={avviaTimerTask}
              onDropTicket={avviaTimerTicket}
            />
            <RichiesteContattoCard
              refreshKey={refreshNonce}
              className="max-h-[32dvh]"
            />
            <EmailDaVerificareCard
              refreshKey={refreshNonce}
              className="max-h-[36dvh]"
            />
            <EventiSettimanaCard refreshKey={refreshNonce} className="max-h-[40dvh]" />
          </div>
        </div>
      </main>

      <AssegnaTicketModal
        aperto={Boolean(ticketDaAssegnare)}
        ticketId={ticketDaAssegnare?.id ?? ""}
        numeroTicket={ticketDaAssegnare?.numero ?? null}
        assegnatariIniziali={assegnatariInizialiModal}
        statoIniziale={ticketDaAssegnare?.stato ?? "NUOVO"}
        onChiudi={() => setTicketDaAssegnare(null)}
        onAssegnato={() => {
          setTicketDaAssegnare(null);
          void loadDashboard(true);
          void loadInArrivo(true);
          void loadMiei(true);
        }}
      />

      <NuovoTicketModal
        aperto={showNuovoTicket}
        onChiudi={() => setShowNuovoTicket(false)}
        onCreato={refresh}
        moduli={moduli}
      />
    </div>
  );
}
