"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CasellaVisibile,
  CollegamentoClienteArca,
  EmailLog,
  Priorita,
  Rapportino,
  StatoTicket,
  TechnicalNote,
  Ticket,
} from "@/lib/types";
import AssistenteTicket from "./AssistenteTicket";
import Sezione from "./ticket/Sezione";
import TicketHeader from "./ticket/TicketHeader";
import TicketConversazione from "./ticket/TicketConversazione";
import TicketChiusura from "./ticket/TicketChiusura";
import TicketCommandBar from "./ticket/TicketCommandBar";
import TicketAttivita from "./ticket/TicketAttivita";
import TicketAllegati from "./ticket/TicketAllegati";
import Modal from "@/components/ui/Modal";
import MenzionePicker from "@/components/MenzionePicker";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  TrashIcon,
  EditIcon,
  BookIcon,
  MailIcon,
  ClockIcon,
  PaperclipIcon,
  XIcon,
  SendIcon,
  SparklesIcon,
  UserIcon,
  HeadsetIcon,
} from "@/components/icons";
import TimerBersaglio from "@/components/TimerBersaglio";
import GestoreTempoTicket from "@/components/ticket/GestoreTempoTicket";
import ProgettoTicketCard from "@/components/ticket/ProgettoTicketCard";
import CollegaAnagraficaModal from "@/components/ticket/CollegaAnagraficaModal";
import AssegnaTicketModal from "@/components/ticket/AssegnaTicketModal";
import EmailInviataModal from "@/components/ticket/EmailInviataModal";
import InfoClienteModal from "@/components/ticket/InfoClienteModal";
import { useOperatore } from "@/lib/operatore-client";
import { useNotifiche } from "@/components/NotificheProvider";
import { caricaApi } from "@/lib/api-cache";
import { EMAIL_PLACEHOLDER } from "@/lib/contatti";

// Il placeholder dei ticket creati senza email (telefono o agente vocale che
// non ha colto il recapito) non e' un recapito: non si puo' scrivere al
// cliente e non va mostrato come se fosse un indirizzo.
function emailInvocabile(email: string | null | undefined): email is string {
  return !!email && email !== EMAIL_PLACEHOLDER;
}

interface Operator {
  id: string;
  nome: string;
  email: string;
  ruolo: string;
}

interface TicketPageProps {
  id: string;
  onBack: () => void;
  onDeleted: () => void;
}

const SUBNAV = [
  { id: "email", label: "Nuovo messaggio" },
  { id: "conversazione", label: "Conversazione" },
  { id: "note", label: "Note tecniche" },
  { id: "allegati", label: "Allegati" },
  { id: "attivita", label: "Cronologia" },
] as const;



export default function TicketPage({ id, onBack, onDeleted }: TicketPageProps) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const headerWrapRef = useRef<HTMLDivElement>(null);
  const [barraVisibile, setBarraVisibile] = useState(false);

  useEffect(() => {
    const el = headerWrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setBarraVisibile(!entry.isIntersecting),
      { threshold: 0 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ticket]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [numeroChiamanteCopiato, setNumeroChiamanteCopiato] = useState(false);

  const [note, setNote] = useState("");
  const [selectedAssegnatari, setSelectedAssegnatari] = useState<string[]>([]);
  const [selectedScadenza, setSelectedScadenza] = useState("");
  const [contatto, setContatto] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [selectedStato, setSelectedStato] = useState<StatoTicket>("NUOVO");
  const [selectedPriorita, setSelectedPriorita] = useState<Priorita>("BASSA");

  const [operatori, setOperatori] = useState<Operator[]>([]);
  const [noteForm, setNoteForm] = useState({ titolo: "", problema: "", soluzione: "" });
  const [menzioniNota, setMenzioniNota] = useState<string[]>([]);
  const [editingNote, setEditingNote] = useState<TechnicalNote | null>(null);
  const [expandedNote, setExpandedNote] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState<File | null>(null);
  const [uploadingNoteId, setUploadingNoteId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);

  const [emailLog, setEmailLog] = useState<EmailLog[]>([]);
  const [emailSelezionata, setEmailSelezionata] = useState<EmailLog | null>(null);
  const [caselleInvio, setCaselleInvio] = useState<CasellaVisibile[]>([]);
  const [casellaInvioId, setCasellaInvioId] = useState("");
  const [casellaNotaId, setCasellaNotaId] = useState("");

  // Collegamento del ticket a un'anagrafica Arca (via cliente_id o
  // corrispondenza del mittente). `schedaCliente` e' derivato dal collegamento.
  const [collegamentoCliente, setCollegamentoCliente] =
    useState<CollegamentoClienteArca | null>(null);
  const [schedaStato, setSchedaStato] = useState<"carica" | "ok" | "assente">("carica");
  const schedaCliente = collegamentoCliente?.cliente ?? null;
  const [mostraCollegaCliente, setMostraCollegaCliente] = useState(false);
  const [collegamentoMsg, setCollegamentoMsg] = useState("");

  // Conferma invio nota al cliente: dopo il salvataggio di una NOTA NUOVA non
  // si parte piu' con l'email automatica — si chiede con testo editabile.
  const [invioNota, setInvioNota] = useState<{ noteId: string; titolo: string } | null>(null);
  const [notaClienteTesto, setNotaClienteTesto] = useState("");
  const [sendingNota, setSendingNota] = useState(false);
  const [ignorandoMittente, setIgnorandoMittente] = useState(false);
  const [mittenteIgnoratoMsg, setMittenteIgnoratoMsg] = useState("");

  const [tempoEffettivo, setTempoEffettivo] = useState("");
  const [totaleCronometro, setTotaleCronometro] = useState<number | null>(null);

  // Rapportino di chiusura: letto dal server (nasce alla chiusura del ticket).
  const [rapportino, setRapportino] = useState<Rapportino | null>(null);
  const [rapportinoLoading, setRapportinoLoading] = useState(false);
  const [generandoRapportino, setGenerandoRapportino] = useState(false);

  // Nuovo layout: sezioni richiudibili e segmento delle note.
  const [aiAperta, setAiAperta] = useState(false);
  const [tempoAperto, setTempoAperto] = useState(false);
  const [mostraInfoCliente, setMostraInfoCliente] = useState(false);
  const [mostraAssegna, setMostraAssegna] = useState(false);
  const [attivitaAperto, setAttivitaAperto] = useState(false);
  const [allegatiAperto, setAllegatiAperto] = useState(true);
  const [noteSegmento, setNoteSegmento] = useState<"interne" | "tecniche">("tecniche");
  const [formNotaAperto, setFormNotaAperto] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/tickets/${id}`);
      if (!res.ok) throw new Error(`Errore ${res.status}`);
      const data = (await res.json()) as Ticket;
      setTicket(data);
      setError("");
      if (data.tempo_effettivo_minuti !== null && data.tempo_effettivo_minuti !== undefined) {
        const ore = Math.floor(data.tempo_effettivo_minuti / 60);
        const minuti = data.tempo_effettivo_minuti % 60;
        setTempoEffettivo(`${ore}:${String(minuti).padStart(2, "0")}`);
      } else if (data.tempo_stimato_minuti !== null && data.tempo_stimato_minuti !== undefined) {
        const ore = Math.floor(data.tempo_stimato_minuti / 60);
        const minuti = data.tempo_stimato_minuti % 60;
        setTempoEffettivo(`${ore}:${String(minuti).padStart(2, "0")}`);
      } else {
        setTempoEffettivo("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore di caricamento del ticket.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadOperatori = useCallback(async () => {
    try {
      const data = await caricaApi<{ operatori: Operator[] }>("/api/operatori");
      setOperatori(data.operatori ?? []);
    } catch { /* */ }
  }, []);

  const loadRapportino = useCallback(async () => {
    setRapportinoLoading(true);
    try {
      const res = await fetch(
        `/api/rapportini?ticket_id=${encodeURIComponent(id)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as { rapportini?: Rapportino[] };
        setRapportino(data.rapportini?.[0] ?? null);
      }
    } catch {
      /* il rapportino e' secondario rispetto al ticket */
    } finally {
      setRapportinoLoading(false);
    }
  }, [id]);

  // L'operatore della sessione arriva dalla cache condivisa: niente seconda
  // richiesta a /api/auth/me per la stessa pagina.
  const { operatore: sessione } = useOperatore();
  const { refresh: refreshNotifiche } = useNotifiche();

  // Caselle utilizzabili come mittente dall'operatore corrente. La casella
  // personale (stesso indirizzo dell'account) e' la scelta iniziale; se non
  // c'e' si parte dalla prima casella abilitata assegnata.
  useEffect(() => {
    if (!sessione) return;
    let annullato = false;
    (async () => {
      try {
        const res = await fetch("/api/caselle/visibili", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { caselle?: CasellaVisibile[] };
        if (annullato) return;
        const abilitate = (data.caselle ?? []).filter((c) => c.abilitata);
        setCaselleInvio(abilitate);
        const propria = abilitate.find(
          (c) => c.indirizzo.toLowerCase() === sessione.email.toLowerCase()
        );
        const predefinita = propria?.id ?? abilitate[0]?.id ?? "";
        setCasellaInvioId(predefinita);
        setCasellaNotaId(predefinita);
      } catch {
        /* senza elenco caselle resta l'invio automatico del backend */
      }
    })();
    return () => {
      annullato = true;
    };
  }, [sessione]);

  // Aprire il ticket segna lette le notifiche collegate: il badge "Aggiornato"
  // sparisce e il conteggio in sidebar/campanella si riallinea.
  useEffect(() => {
    let vivo = true;
    fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket_id: id }),
    })
      .then(() => {
        if (vivo) void refreshNotifiche();
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [id, refreshNotifiche]);
  // Stabile: entra nelle dipendenze di handlePrendiInCarico e un oggetto nuovo
  // a ogni render farebbe ricreare la callback.
  const currentUser = useMemo(
    () => (sessione ? { nome: sessione.nome, ruolo: sessione.ruolo } : null),
    [sessione]
  );

  useEffect(() => {
    load();
    loadOperatori();
  }, [load, loadOperatori]);

  useEffect(() => {
    if (ticket?.stato === "CHIUSO") {
      void loadRapportino();
    } else {
      setRapportino(null);
    }
  }, [ticket?.stato, loadRapportino]);

  const loadEmailLog = useCallback(async () => {
    try {
      const res = await fetch(`/api/tickets/${id}/email`);
      if (res.ok) {
        const data = await res.json();
        setEmailLog(data.log ?? []);
      }
    } catch { /* */ }
  }, [id]);

  useEffect(() => {
    if (ticket) loadEmailLog();
  }, [ticket, loadEmailLog]);

  useEffect(() => {
    if (!ticket) {
      setCollegamentoCliente(null);
      setSchedaStato("assente");
      return;
    }
    const params = new URLSearchParams();
    if (ticket.cliente_id) params.set("cliente_id", ticket.cliente_id);
    if (ticket.email) params.set("email", ticket.email);
    if (Array.from(params.keys()).length === 0) {
      setCollegamentoCliente(null);
      setSchedaStato("assente");
      return;
    }
    let vivo = true;
    setSchedaStato("carica");
    (async () => {
      try {
        const res = await fetch(
          `/api/clienti/collegamento?${params.toString()}`,
          { cache: "no-store" }
        );
        if (!res.ok) throw new Error();
        const data = (await res.json()) as {
          collegamento?: CollegamentoClienteArca | null;
        };
        if (!vivo) return;
        setCollegamentoCliente(data.collegamento ?? null);
        setSchedaStato(data.collegamento ? "ok" : "assente");
      } catch {
        if (vivo) {
          setCollegamentoCliente(null);
          setSchedaStato("assente");
        }
      }
    })();
    return () => {
      vivo = false;
    };
  }, [ticket?.id, ticket?.cliente_id, ticket?.email]);

  // Invio email al cliente: usato dal composer della conversazione (default)
  // e dalla card "Email". Torna true solo se l'invio e' riuscito, cosi' il
  // chiamante puo' svuotare il campo senza perdere testo in caso di errore.
  const inviaEmailCliente = useCallback(
    async (
      oggetto: string,
      messaggio: string,
      casellaId?: string,
      allegatiIds?: string[]
    ): Promise<boolean> => {
      const o = oggetto.trim() || "Aggiornamento ticket";
      const m = messaggio.trim();
      if (!m && (!allegatiIds || allegatiIds.length === 0)) return false;
      setError("");
      try {
        const res = await fetch(`/api/tickets/${id}/email`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            oggetto: o,
            messaggio: m,
            casellaId: casellaId || undefined,
            allegati: allegatiIds && allegatiIds.length > 0 ? allegatiIds : undefined,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as { error?: string }).error || "Errore invio email.");
        }
        await loadEmailLog();
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Errore invio email.");
        return false;
      }
    },
    [id, loadEmailLog]
  );

  useEffect(() => {
    if (!ticket) return;
    setNote(ticket.note ?? "");
    setSelectedAssegnatari((ticket.assegnatari ?? []).map((a) => a.id));
    setSelectedScadenza(ticket.data_scadenza ?? "");
    setContatto(ticket.contatto ?? "");
    setTelefono(ticket.telefono ?? "");
    setEmail(emailInvocabile(ticket.email) ? ticket.email : "");
    setSelectedStato(ticket.stato);
    setSelectedPriorita(ticket.priorita);
    setError("");
    setConfirmDelete(false);
    setConfirmClose(false);
    setSaved(false);
    setEditingNote(null);
    setNoteForm({ titolo: "", problema: "", soluzione: "" });
    setMenzioniNota([]);
    setFormNotaAperto(false);
    setNoteSegmento("tecniche");
    setAllegatiAperto(true);
    setAiAperta(false);
    setTempoAperto(false);
    setMostraInfoCliente(false);
    setIgnorandoMittente(false);
    setMittenteIgnoratoMsg("");
    setMostraCollegaCliente(false);
    setCollegamentoMsg("");
    setEmailSelezionata(null);
  }, [ticket?.id]);

  // Fallback per ticket non ancora migrati: se manca la riga in
  // ticket_assegnatari ma c'e' il nome legacy, risolve l'id appena gli
  // operatori sono disponibili.
  useEffect(() => {
    if (!ticket) return;
    if ((ticket.assegnatari?.length ?? 0) > 0) return;
    if (!ticket.operatore || operatori.length === 0) return;
    const trovato = operatori.find((o) => o.nome === ticket.operatore);
    if (trovato) setSelectedAssegnatari([trovato.id]);
  }, [ticket, operatori]);

  const mutate = useCallback(
    async (url: string, method: string, body?: unknown) => {
      const res = await fetch(url, {
        method,
        headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Errore di aggiornamento.");
      }
      return (await res.json()) as Ticket;
    },
    []
  );

  const updateTicket = useCallback(
    async (patch: Partial<Ticket>) => {
      const updated = await mutate(`/api/tickets/${id}`, "PATCH", patch);
      setTicket(updated);
    },
    [id, mutate]
  );

  const run = useCallback(
    async (fn: () => Promise<void>) => {
      setSaving(true);
      setError("");
      try {
        await fn();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Errore di salvataggio.");
      } finally {
        setSaving(false);
      }
    },
    []
  );

  // Lavorazione: stato, priorita' e operatore. Non salva piu' anche note e
  // contatti: ognuno ha il suo bottone, cosi' non si scrive di nascosto in
  // sezioni che l'utente non sta guardando.
  const handleSalvaLavorazione = useCallback(() => {
    void run(async () => {
      await updateTicket({
        stato: selectedStato,
        priorita: selectedPriorita,
        assegnatari_ids: selectedAssegnatari,
        data_scadenza: selectedScadenza || null,
      } as Partial<Ticket>);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    });
  }, [run, updateTicket, selectedStato, selectedPriorita, selectedAssegnatari, selectedScadenza]);

  const salvaNotaInterna = useCallback(() => {
    void run(async () => {
      await updateTicket({ note: note.trim() || null });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    });
  }, [run, updateTicket, note]);

  const handleRiapri = useCallback(() => {
    void run(async () => {
      await updateTicket({ stato: "IN_CORSO" });
      setSelectedStato("IN_CORSO");
    });
  }, [run, updateTicket]);

  const handleRilascia = useCallback(() => {
    void run(async () => {
      const mioId = sessione?.id;
      const rimasti = mioId
        ? selectedAssegnatari.filter((id) => id !== mioId)
        : [];
      await updateTicket({
        assegnatari_ids: rimasti,
        stato: rimasti.length === 0 ? "NUOVO" : selectedStato,
      } as Partial<Ticket>);
      setSelectedAssegnatari(rimasti);
      if (rimasti.length === 0) setSelectedStato("NUOVO");
    });
  }, [run, updateTicket, sessione?.id, selectedAssegnatari, selectedStato]);

  const handleAssegnato = useCallback((aggiornato: Ticket) => {
    setTicket(aggiornato);
    setSelectedAssegnatari((aggiornato.assegnatari ?? []).map((a) => a.id));
    setSelectedStato(aggiornato.stato);
    setSelectedPriorita(aggiornato.priorita);
    setSelectedScadenza(aggiornato.data_scadenza ?? "");
  }, []);

  const handlePrendiInCarico = useCallback(() => {
    void run(async () => {
      const mioId = sessione?.id;
      const nuovi = mioId
        ? selectedAssegnatari.includes(mioId)
          ? selectedAssegnatari
          : [...selectedAssegnatari, mioId]
        : selectedAssegnatari;
      await updateTicket({
        assegnatari_ids: nuovi,
        stato: "IN_CORSO",
      } as Partial<Ticket>);
      setSelectedAssegnatari(nuovi);
      setSelectedStato("IN_CORSO");
    });
  }, [run, updateTicket, sessione?.id, selectedAssegnatari]);

  const apriEmail = useCallback(() => {
    window.setTimeout(() => {
      const composer = document.getElementById("email");
      composer?.scrollIntoView({ behavior: "smooth", block: "center" });
      composer?.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
    }, 60);
  }, []);

  const ignoraMittenteTicket = useCallback(async () => {
    if (!ticket || !emailInvocabile(ticket.email)) return;
    setIgnorandoMittente(true);
    setError("");
    setMittenteIgnoratoMsg("");
    try {
      const res = await fetch(`/api/tickets/${ticket.id}/ignora-mittente`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        indirizzo?: string;
        giaPresente?: boolean;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Operazione non riuscita.");
      }
      const indirizzo = data.indirizzo ?? ticket.email ?? "";
      setMittenteIgnoratoMsg(
        data.giaPresente
          ? `Il mittente ${indirizzo} era già nell'elenco da ignorare.`
          : `Mittente ${indirizzo} aggiunto agli ignorati: non verranno più creati nuovi ticket dalle sue email.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operazione non riuscita.");
    } finally {
      setIgnorandoMittente(false);
    }
  }, [ticket]);

  // Solo i recapiti: si salva anche su un ticket chiuso, perche' un'email
  // mancante va corretta anche a lavoro finito.
  const handleSalvaContatti = useCallback(() => {
    void run(async () => {
      await updateTicket({
        contatto: contatto.trim(),
        telefono: telefono.trim() || null,
        email: email.trim() || null,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    });
  }, [run, updateTicket, contatto, telefono, email]);

  const saveTempoEffettivo = useCallback(() => {
    if (!tempoEffettivo.trim()) return;
    void run(async () => {
      const parts = tempoEffettivo.split(":");
      let minutiTotali: number;
      if (parts.length === 2) {
        const ore = parseInt(parts[0], 10) || 0;
        const minuti = parseInt(parts[1], 10) || 0;
        minutiTotali = ore * 60 + minuti;
      } else {
        const ore = parseFloat(tempoEffettivo) || 0;
        minutiTotali = Math.round(ore * 60);
      }
      if (minutiTotali <= 0) return;
      await updateTicket({ tempo_effettivo_minuti: minutiTotali } as Partial<Ticket>);
      // Il PATCH rigenera il rapportino (se in bozza) con le nuove ore.
      await loadRapportino();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    });
  }, [tempoEffettivo, run, updateTicket, loadRapportino]);

  const applicaTotaleTempo = useCallback(
    async (minuti: number) => {
      if (minuti <= 0) return;
      await updateTicket({ tempo_effettivo_minuti: minuti } as Partial<Ticket>);
      const ore = Math.floor(minuti / 60);
      const resto = minuti % 60;
      setTempoEffettivo(`${ore}:${String(resto).padStart(2, "0")}`);
      await loadRapportino();
    },
    [updateTicket, loadRapportino]
  );

  // Somma delle voci chiuse del ticket, per la card Chiusura.
  useEffect(() => {
    if (!ticket || ticket.stato !== "CHIUSO") {
      setTotaleCronometro(null);
      return;
    }
    let vivo = true;
    fetch(`/api/tempi/bersaglio?ticket_id=${encodeURIComponent(ticket.id)}`, {
      cache: "no-store",
    })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { voci?: Array<{ inizio: string; fine: string | null }> } | null) => {
        if (!vivo || !data?.voci) return;
        const secondi = data.voci
          .filter((v) => v.fine)
          .reduce((acc, v) => {
            const a = new Date(v.inizio).getTime();
            const b = new Date(v.fine as string).getTime();
            if (!Number.isFinite(a) || !Number.isFinite(b)) return acc;
            return acc + Math.max(0, b - a) / 1000;
          }, 0);
        setTotaleCronometro(Math.round(secondi / 60));
      })
      .catch(() => {
        if (vivo) setTotaleCronometro(null);
      });
    return () => {
      vivo = false;
    };
  }, [ticket?.id, ticket?.stato]);

  const handleCloseTicket = useCallback(() => {
    void run(async () => {
      await updateTicket({ stato: "CHIUSO" });
      setSelectedStato("CHIUSO");
      setConfirmClose(false);
    });
  }, [run, updateTicket]);

  const generaRapportino = useCallback(() => {
    void run(async () => {
      setGenerandoRapportino(true);
      try {
        const res = await fetch("/api/rapportini", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ticketId: id }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          rapportino?: Rapportino;
          error?: string;
        };
        if (!res.ok || !data.rapportino) {
          throw new Error(data.error ?? "Errore nella generazione del rapportino.");
        }
        setRapportino(data.rapportino);
      } finally {
        setGenerandoRapportino(false);
      }
    });
  }, [run, id]);

  const elimina = useCallback(() => {
    void run(async () => {
      const res = await fetch(`/api/tickets/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Errore di eliminazione.");
      }
      onDeleted();
    });
  }, [run, id, onDeleted]);

  const saveNoteTecnica = useCallback(() => {
    const titolo = noteForm.titolo.trim();
    const soluzione = noteForm.soluzione.trim();
    if (!titolo || !soluzione) return;
    void run(async () => {
      const payload = {
        titolo,
        problema: noteForm.problema.trim(),
        soluzione,
        operatore: sessione?.nome ?? null,
        // Le menzioni valgono solo alla creazione: la modifica non notifica.
        ...(editingNote ? {} : { menzioni: menzioniNota }),
      };
      let noteId = editingNote?.id;
      if (editingNote) {
        await mutate(`/api/tickets/${id}/notes/${editingNote.id}`, "PATCH", payload);
      } else {
        // La rotta restituisce solo la nota creata: l'id e' li', non serve
        // ricavarlo dalla coda dell'elenco completo.
        const creata = (await mutate(`/api/tickets/${id}/notes`, "POST", payload)) as {
          nota?: TechnicalNote;
        } | null;
        noteId = creata?.nota?.id;
      }
      let filesUploaded = 0;
      if (pendingFiles.length > 0 && noteId) {
        for (const file of pendingFiles) {
          const formData = new FormData();
          formData.append("file", file);
          formData.append("noteId", noteId);
          formData.append("ticketId", id);
          const res = await fetch("/api/uploads", { method: "POST", body: formData });
          if (res.ok) filesUploaded++;
        }
        setPendingFiles([]);
      }
      if (noteId && !editingNote && emailInvocabile(ticket?.email)) {
        // Nessun invio automatica: si apre la dialog di conferma con un testo
        // cliente-friendly (mai problema/soluzione interni). Senza email sul
        // ticket non c'e' nessuno a cui scrivere, quindi si salta.
        setInvioNota({ noteId, titolo });
        setNotaClienteTesto(
          "Abbiamo aggiornato il ticket e stiamo lavorando alla soluzione. Ti aggiorneremo appena ci saranno novità."
        );
      }
      setEditingNote(null);
      setNoteForm({ titolo: "", problema: "", soluzione: "" });
      setMenzioniNota([]);
      setFormNotaAperto(false);
      await load();
    });
  }, [run, mutate, id, noteForm, editingNote, sessione?.nome, pendingFiles, load, ticket, menzioniNota]);

  const inviaNotaAlCliente = useCallback(async () => {
    if (!invioNota || !notaClienteTesto.trim()) return;
    setSendingNota(true);
    try {
      const res = await fetch(`/api/tickets/${id}/notes/${invioNota.noteId}/send-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titolo: invioNota.titolo,
          messaggio: notaClienteTesto,
          casellaId: casellaNotaId || undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Errore invio email.");
      }
      await loadEmailLog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore invio email.");
    } finally {
      setSendingNota(false);
      setInvioNota(null);
    }
  }, [id, invioNota, notaClienteTesto, casellaNotaId, loadEmailLog]);

  // Nota interna nel thread: l'endpoint restituisce il ticket completo,
  // quindi basta rimpiazzare lo stato senza un secondo caricamento.
  const inviaMessaggioInterno = useCallback(
    async (
      contenuto: string,
      menzioni?: string[],
      allegatiIds?: string[]
    ): Promise<boolean> => {
      const testo = contenuto.trim();
      if (!testo && (!allegatiIds || allegatiIds.length === 0)) return false;
      setError("");
      try {
        const res = await fetch(`/api/tickets/${id}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ruolo: "assistant",
            contenuto: testo,
            menzioni,
            allegati: allegatiIds && allegatiIds.length > 0 ? allegatiIds : undefined,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as { error?: string }).error ?? "Errore invio messaggio.");
        }
        const aggiornato = (await res.json()) as Ticket;
        setTicket(aggiornato);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Errore invio messaggio.");
        return false;
      }
    },
    [id]
  );

  const startEditNote = useCallback((n: TechnicalNote) => {
    setEditingNote(n);
    setNoteForm({ titolo: n.titolo, problema: n.problema, soluzione: n.soluzione });
    setMenzioniNota([]);
    setNoteSegmento("tecniche");
    setFormNotaAperto(true);
  }, []);

  const removeNote = useCallback(
    (noteId: string) => {
      void run(async () => {
        await mutate(`/api/tickets/${id}/notes/${noteId}`, "DELETE");
        await load();
      });
    },
    [run, mutate, id, load]
  );

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>, noteId: string) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadingFile(file);
      setUploadingNoteId(noteId);
      setUploadProgress(0);
    }
  }, []);

  const uploadFile = useCallback(async () => {
    if (!uploadingFile || !uploadingNoteId || !ticket) return;
    const formData = new FormData();
    formData.append("file", uploadingFile);
    formData.append("noteId", uploadingNoteId);
    formData.append("ticketId", ticket.id);
    setUploadProgress(10);
    try {
      const res = await fetch("/api/uploads", { method: "POST", body: formData });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Errore di caricamento.");
      }
      setUploadProgress(100);
      setUploadingFile(null);
      setUploadingNoteId(null);
      setUploadProgress(0);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore di caricamento file.");
      setUploadingFile(null);
      setUploadingNoteId(null);
      setUploadProgress(0);
    }
  }, [uploadingFile, uploadingNoteId, ticket, load]);

  const cancelUpload = useCallback(() => {
    setUploadingFile(null);
    setUploadingNoteId(null);
    setUploadProgress(0);
  }, []);

  const deleteAttachment = useCallback(
    (attachmentId: string) => {
      void run(async () => {
        const res = await fetch(`/api/uploads/${attachmentId}`, { method: "DELETE" });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as { error?: string }).error ?? "Errore di eliminazione.");
        }
        await load();
      });
    },
    [run, load]
  );

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const isImageFile = (mimeType: string) => mimeType.startsWith("image/");

  if (loading && !ticket) {
    return (
      <main className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 lg:px-8 lg:py-5">
        <div className="w-full space-y-4">
          <div className="skeleton h-40 rounded-card border border-white/70" />
          <div className="skeleton h-14 rounded-card border border-white/70" />
          <div className="grid gap-4 xl:grid-cols-12">
            <div className="space-y-4 xl:col-span-8">
              <div className="skeleton h-72 rounded-card border border-white/70" />
              <div className="skeleton h-40 rounded-card border border-white/70" />
            </div>
            <div className="space-y-4 xl:col-span-4">
              <div className="skeleton h-32 rounded-card border border-white/70" />
              <div className="skeleton h-56 rounded-card border border-white/70" />
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!ticket) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8">
        <p className="text-sm text-caldo-testo">Ticket non trovato.</p>
        <button
          type="button"
          onClick={onBack}
          className="cursor-pointer rounded-control border border-crema-contorno bg-white px-5 py-2.5 text-sm font-medium text-inchiostro transition-colors duration-200 hover:bg-crema-scuro"
        >
          Torna alla dashboard
        </button>
      </div>
    );
  }

  const isClosed = ticket.stato === "CHIUSO";
  const emailInviabile = emailInvocabile(ticket.email);
  // Il numero del centralino ha una colonna propria; per i ticket creati
  // prima della colonna si usa il telefono solo se il canale e' "telefono".
  const telefonoChiamante =
    ticket.telefono_chiamante ??
    (ticket.canale === "telefono" ? ticket.telefono : null);
  const statoArcaCliente: "carica" | "collegato" | "locale" | "non_collegato" =
    schedaStato === "carica"
      ? "carica"
      : collegamentoCliente?.arca
        ? "collegato"
        : schedaCliente
          ? "locale"
          : "non_collegato";

  return (
    <div className="flex h-full min-w-0 flex-col">
      <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 print:h-auto print:overflow-visible sm:px-6 lg:px-8 lg:py-5">
        <div className="w-full min-w-0 space-y-4">
          <TicketCommandBar
            ticket={ticket}
            isClosed={isClosed}
            saving={saving}
            emailInviabile={emailInviabile}
            visible={barraVisibile}
            items={SUBNAV}
            onPrendiInCarico={handlePrendiInCarico}
            onAssegna={() => setMostraAssegna(true)}
            onRispondi={apriEmail}
            onRichiediChiudi={() => setConfirmClose(true)}
            onRiapri={handleRiapri}
          />

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-panel border border-stato-urgenza-bordo bg-stato-urgenza-bg px-4 py-3 text-sm font-medium text-stato-urgenza-testo"
            >
              <AlertCircleIcon className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {mittenteIgnoratoMsg && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-panel border border-stato-ok-bordo bg-stato-ok-bg px-4 py-3 text-sm font-medium text-stato-ok-testo"
            >
              <CheckCircleIcon className="h-4 w-4 shrink-0" />
              {mittenteIgnoratoMsg}
            </div>
          )}

          {collegamentoMsg && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-panel border border-stato-ok-bordo bg-stato-ok-bg px-4 py-3 text-sm font-medium text-stato-ok-testo"
            >
              <CheckCircleIcon className="h-4 w-4 shrink-0" />
              {collegamentoMsg}
            </div>
          )}

          <div ref={headerWrapRef}>
          <TicketHeader
            ticket={ticket}
            isClosed={isClosed}
            saving={saving}
            saved={saved}
            currentUser={currentUser}
            operatori={operatori}
            selectedStato={selectedStato}
            selectedPriorita={selectedPriorita}
            selectedAssegnatari={selectedAssegnatari}
            selectedScadenza={selectedScadenza}
            emailInviabile={emailInviabile}
            emailLogCount={emailLog.length}
            statoArca={statoArcaCliente}
            codiceArca={schedaCliente?.arca_cd_cf ?? null}
            confirmChiudi={confirmClose}
            confirmElimina={confirmDelete}
            onBack={onBack}
            onApriCliente={() => setMostraInfoCliente(true)}
            onStato={setSelectedStato}
            onPriorita={setSelectedPriorita}
            onAssegnatari={setSelectedAssegnatari}
            onScadenza={setSelectedScadenza}
            onSalvaLavorazione={handleSalvaLavorazione}
            onPrendiInCarico={handlePrendiInCarico}
            onAssegna={() => setMostraAssegna(true)}
            onRilascia={handleRilascia}
            onRispondi={apriEmail}
            onRichiediChiudi={() => setConfirmClose(true)}
            onConfermaChiudi={handleCloseTicket}
            onAnnullaChiudi={() => setConfirmClose(false)}
            onRichiediElimina={() => setConfirmDelete(true)}
            onConfermaElimina={elimina}
            onAnnullaElimina={() => setConfirmDelete(false)}
            onRiapri={handleRiapri}
            onIgnoraMittente={() => void ignoraMittenteTicket()}
            ignorandoMittente={ignorandoMittente}
            mittenteIgnorato={Boolean(mittenteIgnoratoMsg)}
          />
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-12 xl:items-start">
            {/* Layout scelto: due colonne su desktop (thread 8/12 + rail 4/12).
                Scelta confermata dall'utente, modificabile in futuro. */}
            <div id="conversazione" className="w-full min-w-0 scroll-mt-28 xl:col-span-8">
              <TicketConversazione
                ticket={ticket}
                isClosed={isClosed}
                emailInviabile={emailInviabile}
                emailLog={emailLog}
                operatori={operatori.map((o) => ({ id: o.id, nome: o.nome }))}
                operatoreCorrenteId={sessione?.id ?? null}
                caselleInvio={caselleInvio}
                casellaInvioId={casellaInvioId}
                onCambiaCasellaInvio={setCasellaInvioId}
                onInviaEmail={inviaEmailCliente}
                onInviaInterno={inviaMessaggioInterno}
                onApriEmail={setEmailSelezionata}
              />
            </div>

            <aside className="w-full min-w-0 space-y-4 xl:col-span-4">
              <section className="rounded-card border border-white/70 bg-white/80 p-4 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
                      <UserIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-semibold tracking-tight text-inchiostro">
                        Cliente
                      </h2>
                      <p className="text-xs text-caldo-testo">Contatti e scheda anagrafica</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMostraInfoCliente(true)}
                    className="shrink-0 cursor-pointer rounded-full border border-inchiostro/20 bg-white px-3 py-1.5 text-[11px] font-semibold text-inchiostro shadow-sm transition hover:border-inchiostro/45 hover:bg-crema-scuro"
                  >
                    Dettagli
                  </button>
                </div>
                <dl className="mt-3 space-y-1.5 text-xs">
                  {telefonoChiamante && (
                    <div className="flex items-center justify-between gap-2 rounded-control border border-stato-info-bordo bg-stato-info-bg/60 px-3 py-2">
                      <div className="min-w-0">
                        <dt className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-stato-info-testo">
                          <HeadsetIcon className="h-3 w-3" />
                          Chiamata dal centralino
                        </dt>
                        <dd className="mt-0.5">
                          <a
                            href={`tel:${telefonoChiamante}`}
                            className="tabular break-all font-mono text-sm font-semibold text-inchiostro underline-offset-2 hover:underline"
                            title="Chiama questo numero"
                          >
                            {telefonoChiamante}
                          </a>
                        </dd>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(telefonoChiamante).then(() => {
                            setNumeroChiamanteCopiato(true);
                            window.setTimeout(() => setNumeroChiamanteCopiato(false), 1600);
                          });
                        }}
                        className="shrink-0 cursor-pointer rounded-full border border-stato-info-bordo bg-white/80 px-2.5 py-1 text-[10px] font-semibold text-stato-info-testo transition-colors duration-200 hover:bg-white"
                      >
                        {numeroChiamanteCopiato ? "Copiato" : "Copia"}
                      </button>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <dt className="w-20 shrink-0 text-caldo-testo">Cliente</dt>
                    <dd className="min-w-0 break-words font-semibold text-inchiostro">
                      {ticket.cliente}
                    </dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="w-20 shrink-0 text-caldo-testo">Referente</dt>
                    <dd className="min-w-0 break-words text-inchiostro">
                      {ticket.contatto || "Non specificato"}
                    </dd>
                  </div>
                  {emailInviabile && (
                    <div className="flex gap-2">
                      <dt className="w-20 shrink-0 text-caldo-testo">Email</dt>
                      <dd className="min-w-0 break-all font-mono text-[11px] text-inchiostro">
                        {ticket.email}
                      </dd>
                    </div>
                  )}
                  {ticket.telefono && (
                    <div className="flex gap-2">
                      <dt className="w-20 shrink-0 text-caldo-testo">Telefono</dt>
                      <dd className="min-w-0 break-words text-inchiostro">{ticket.telefono}</dd>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <dt className="w-20 shrink-0 text-caldo-testo">Arca</dt>
                    <dd className="min-w-0">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          statoArcaCliente === "collegato"
                            ? "border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo"
                            : statoArcaCliente === "locale"
                              ? "border-stato-attesa-bordo bg-stato-attesa-bg text-stato-attesa-testo"
                              : statoArcaCliente === "non_collegato"
                                ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
                                : "border-crema-contorno bg-white text-caldo-testo"
                        }`}
                      >
                        {statoArcaCliente === "collegato"
                          ? `Collegato${schedaCliente?.arca_cd_cf ? ` · ${schedaCliente.arca_cd_cf}` : ""}`
                          : statoArcaCliente === "locale"
                            ? "Cliente locale"
                            : statoArcaCliente === "non_collegato"
                              ? "Non collegato"
                              : "Verifica…"}
                      </span>
                    </dd>
                  </div>
                </dl>
              </section>

              <ProgettoTicketCard
                ticket={ticket}
                operatori={operatori.map((o) => ({ id: o.id, nome: o.nome, ruolo: o.ruolo }))}
              />

          <div className="w-full">
            {isClosed ? (
              <TicketChiusura
                ticket={ticket}
                rapportino={rapportino}
                rapportinoLoading={rapportinoLoading}
                generando={generandoRapportino}
                onGenera={generaRapportino}
                tempoEffettivo={tempoEffettivo}
                onTempo={setTempoEffettivo}
                savingTempo={saving}
                onSalvaTempo={saveTempoEffettivo}
                totaleCronometro={totaleCronometro}
                onUsaTotaleCronometro={() => {
                  if (totaleCronometro && totaleCronometro > 0) {
                    const ore = Math.floor(totaleCronometro / 60);
                    const minuti = totaleCronometro % 60;
                    setTempoEffettivo(`${ore}:${String(minuti).padStart(2, "0")}`);
                  }
                }}
              />
            ) : (
              <Sezione
                id="tempo"
                titolo="Gestore Tempo"
                sottotitolo="Cronometro, voci e date di lavorazione"
                icona={<ClockIcon className="h-4 w-4" />}
                aperta={tempoAperto}
                onToggle={() => setTempoAperto((v) => !v)}
                azioni={
                  !tempoAperto ? (
                    <TimerBersaglio
                      ticket_id={ticket.id}
                      etichetta={`ticket ${ticket.numero}`}
                      compatto
                      conTesto
                      minutiRegistrati={0}
                    />
                  ) : undefined
                }
              >
                <div className="space-y-3">
                  <GestoreTempoTicket
                    ticketId={ticket.id}
                    operatoreCorrenteId={sessione?.id ?? null}
                    tempoEffettivoMinuti={ticket.tempo_effettivo_minuti}
                    onApplicaTotale={applicaTotaleTempo}
                  />
                  <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-xs">
                    {ticket.data_inizio_lavoro && (
                      <div className="flex items-center gap-2">
                        <span className="text-caldo-testo">Inizio lavoro</span>
                        <span className="tabular font-semibold text-inchiostro">
                          {ticket.data_inizio_lavoro}
                        </span>
                      </div>
                    )}
                    {ticket.tempo_stimato_minuti !== null &&
                      ticket.tempo_stimato_minuti !== undefined && (
                        <div className="flex items-center gap-2">
                          <span className="text-caldo-testo">Durata apertura</span>
                          <span className="tabular font-semibold text-inchiostro">
                            {Math.floor(ticket.tempo_stimato_minuti / 60)}h{" "}
                            {ticket.tempo_stimato_minuti % 60}m
                          </span>
                        </div>
                      )}
                    {!ticket.data_inizio_lavoro && !isClosed && (
                      <p className="text-[11px] italic text-caldo-testo">
                        Il timer parte quando il ticket viene preso in carico.
                      </p>
                    )}
                  </div>
                </div>
              </Sezione>
            )}
          </div>

          {/* Note interne + note tecniche in un'unica card */}
          <section
            id="note"
            className="w-full scroll-mt-28 rounded-panel border border-crema-contorno bg-white"
          >
                <div className="flex flex-wrap items-center gap-2 border-b border-crema-bordo px-5 py-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
                    <BookIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-base font-semibold tracking-tight text-inchiostro">
                      Note Tecniche / Lavoro Svolto
                    </h2>
                    <p className="text-xs text-caldo-testo">
                      {ticket.note_tecniche.length}{" "}
                      {ticket.note_tecniche.length === 1 ? "nota tecnica" : "note tecniche"}
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label="Tipo di note"
                    className="flex rounded-full bg-white/70 p-1 shadow-sm"
                  >
                    <button
                      type="button"
                      aria-pressed={noteSegmento === "interne"}
                      onClick={() => setNoteSegmento("interne")}
                      className={`cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                        noteSegmento === "interne"
                          ? "bg-white text-inchiostro shadow-soft"
                          : "text-caldo-testo hover:text-inchiostro"
                      }`}
                    >
                      Interne
                    </button>
                    <button
                      type="button"
                      aria-pressed={noteSegmento === "tecniche"}
                      onClick={() => setNoteSegmento("tecniche")}
                      className={`cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                        noteSegmento === "tecniche"
                          ? "bg-white text-inchiostro shadow-soft"
                          : "text-caldo-testo hover:text-inchiostro"
                      }`}
                    >
                      Tecniche
                    </button>
                  </div>
                </div>

                <div className="px-5 py-4">
                  {noteSegmento === "interne" ? (
                    <div className="space-y-2">
                      {isClosed ? (
                        <div className="whitespace-pre-wrap break-words rounded-control border border-crema-contorno bg-crema-scuro p-3 text-sm text-inchiostro [overflow-wrap:anywhere]">
                          {ticket.note?.trim() || "Nessuna nota interna."}
                        </div>
                      ) : (
                        <>
                          <textarea
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            rows={4}
                            placeholder="Note interne non visibili al cliente..."
                            className="w-full resize-y rounded-control border border-crema-contorno bg-white px-3 py-2 text-sm text-inchiostro placeholder-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                          />
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={salvaNotaInterna}
                              disabled={saving}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-control bg-inchiostro px-4 py-2 text-xs font-semibold text-white transition hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {saving ? "Salvo…" : saved ? "Salvato" : "Salva nota"}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {!isClosed && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNote(null);
                              setNoteForm({ titolo: "", problema: "", soluzione: "" });
                              setMenzioniNota([]);
                              setPendingFiles([]);
                              setFormNotaAperto((v) => !v);
                            }}
                            aria-expanded={formNotaAperto}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-inchiostro/20 bg-white px-3 py-1.5 text-[11px] font-semibold text-inchiostro shadow-sm transition hover:border-inchiostro/45 hover:bg-crema-scuro"
                          >
                            {formNotaAperto ? "Chiudi" : "Nuova nota"}
                          </button>
                        </div>
                      )}

                      {!isClosed && formNotaAperto && (
                        <div className="space-y-3 rounded-2xl border border-white/70 bg-white/70 p-4">
                          <h3 className="text-xs font-semibold text-inchiostro">
                            {editingNote ? "Modifica nota" : "Nuova nota tecnica"}
                          </h3>
                          <input
                            value={noteForm.titolo}
                            onChange={(e) =>
                              setNoteForm((f) => ({ ...f, titolo: e.target.value }))
                            }
                            placeholder="Titolo nota *"
                            className="w-full rounded-2xl border border-white/70 bg-white/80 px-3 py-2 text-sm text-inchiostro placeholder-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                          />
                          <textarea
                            value={noteForm.problema}
                            onChange={(e) =>
                              setNoteForm((f) => ({ ...f, problema: e.target.value }))
                            }
                            rows={2}
                            placeholder="Problema riscontrato..."
                            className="w-full resize-none rounded-2xl border border-white/70 bg-white/80 px-3 py-2 text-sm text-inchiostro placeholder-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                          />
                          <textarea
                            value={noteForm.soluzione}
                            onChange={(e) =>
                              setNoteForm((f) => ({ ...f, soluzione: e.target.value }))
                            }
                            rows={3}
                            placeholder="Soluzione applicata *"
                            className="w-full resize-none rounded-2xl border border-white/70 bg-white/80 px-3 py-2 text-sm text-inchiostro placeholder-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                          />

                          {!editingNote && (
                            <MenzionePicker
                              operatori={operatori.map((o) => ({ id: o.id, nome: o.nome }))}
                              selezionati={menzioniNota}
                              onChange={setMenzioniNota}
                              onInserisci={(nome) =>
                                setNoteForm((f) => ({
                                  ...f,
                                  soluzione: `${f.soluzione}${
                                    f.soluzione && !f.soluzione.endsWith(" ") ? " " : ""
                                  }@${nome} `,
                                }))
                              }
                              escludiId={sessione?.id ?? null}
                              disabled={saving}
                            />
                          )}

                          <div className="rounded-control border-2 border-dashed border-stato-malva-bordo bg-white p-3 text-center transition-colors duration-200 hover:border-stato-malva-testo">
                            <input
                              type="file"
                              id="note-file-input-new"
                              className="hidden"
                              multiple
                              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip,.rar,.7z,.dwg,.dxf,.sql,.json,.xml,.csv"
                              onChange={(e) => {
                                const files = Array.from(e.target.files || []);
                                if (files.length > 0)
                                  setPendingFiles((prev) => [...prev, ...files]);
                                e.target.value = "";
                              }}
                            />
                            <label
                              htmlFor="note-file-input-new"
                              className="cursor-pointer text-stato-malva-testo transition-colors duration-200 hover:text-inchiostro"
                            >
                              <p className="text-xs font-medium text-caldo-testo">Allega file</p>
                              <p className="text-[10px] text-caldo-testo">
                                Immagini, PDF, documenti...
                              </p>
                            </label>
                          </div>

                          {pendingFiles.length > 0 && (
                            <div className="space-y-1.5">
                              {pendingFiles.map((file, idx) => (
                                <div
                                  key={`${file.name}-${idx}`}
                                  className="flex items-center gap-2 rounded-2xl border border-white/70 bg-white/70 p-2.5"
                                >
                                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-stato-malva-bg text-[9px] font-bold text-stato-malva-testo">
                                    {file.name.split(".").pop()?.toUpperCase() || "?"}
                                  </div>
                                  <span className="flex-1 truncate text-xs text-inchiostro">
                                    {file.name}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingFiles((prev) =>
                                        prev.filter((_, i) => i !== idx)
                                      )
                                    }
                                    aria-label={`Rimuovi ${file.name}`}
                                    className="cursor-pointer p-0.5 text-caldo-testo transition-colors duration-200 hover:text-pericolo"
                                  >
                                    <TrashIcon className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={saveNoteTecnica}
                              disabled={
                                saving || !noteForm.titolo.trim() || !noteForm.soluzione.trim()
                              }
                              className="cursor-pointer rounded-full bg-inchiostro px-4 py-2 text-sm font-medium text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {saving
                                ? "Salvataggio..."
                                : editingNote
                                  ? "Aggiorna"
                                  : "Aggiungi nota"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNote(null);
                                setNoteForm({ titolo: "", problema: "", soluzione: "" });
                                setMenzioniNota([]);
                                setPendingFiles([]);
                                setFormNotaAperto(false);
                              }}
                              className="cursor-pointer rounded-full border border-white/70 bg-white/70 px-4 py-2 text-sm font-medium text-caldo-testo transition-colors duration-200 hover:bg-white"
                            >
                              Annulla
                            </button>
                          </div>
                        </div>
                      )}

                      {ticket.note_tecniche.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-crema-contorno bg-white/40 p-5 text-center">
                          <span className="grid h-10 w-10 place-items-center rounded-xl bg-lime/25 text-lime-testo">
                            <BookIcon className="h-5 w-5" />
                          </span>
                          <p className="text-sm text-caldo-testo">Nessuna nota tecnica presente.</p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {ticket.note_tecniche.map((n) => (
                            <div
                              key={n.id}
                              className="rounded-2xl border border-white/70 bg-white/70 p-4"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <h4 className="text-sm font-semibold text-inchiostro">
                                    {n.titolo}
                                  </h4>
                                  <p className="tabular mt-0.5 text-[11px] text-caldo-testo">
                                    {n.data_creazione}
                                    {n.operatore ? ` - ${n.operatore}` : ""}
                                  </p>
                                  {n.allegati && n.allegati.length > 0 && (
                                    <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-stato-malva-bordo bg-stato-malva-bg px-2 py-0.5 text-[10px] font-semibold text-stato-malva-testo">
                                      {n.allegati.length}{" "}
                                      {n.allegati.length === 1 ? "allegato" : "allegati"}
                                    </span>
                                  )}
                                </div>
                                <div className="flex shrink-0 gap-1.5">
                                  {/* Espandi resta anche sui ticket chiusi: e'
                                      l'unico modo per leggere la soluzione. */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedNote(expandedNote === n.id ? null : n.id)
                                    }
                                    aria-expanded={expandedNote === n.id}
                                    aria-label={
                                      expandedNote === n.id
                                        ? "Comprimi dettagli nota"
                                        : "Espandi dettagli nota"
                                    }
                                    className="cursor-pointer rounded-control border border-crema-contorno px-2 py-1 text-caldo-testo transition-colors duration-200 hover:text-inchiostro"
                                  >
                                    <ChevronDownIcon
                                      className={`h-3 w-3 transition-transform duration-200 ${
                                        expandedNote === n.id ? "rotate-180" : ""
                                      }`}
                                    />
                                  </button>
                                  {!isClosed && (
                                    <>
                                      <label className="cursor-pointer rounded-control border border-stato-malva-bordo bg-stato-malva-bg px-2 py-1 text-[11px] font-medium text-stato-malva-testo transition-colors duration-200 hover:border-stato-malva-testo">
                                        Allega
                                        <input
                                          type="file"
                                          className="hidden"
                                          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip,.rar,.7z"
                                          onChange={(e) => handleFileSelect(e, n.id)}
                                        />
                                      </label>
                                      <button
                                        type="button"
                                        onClick={() => startEditNote(n)}
                                        aria-label="Modifica nota"
                                        className="cursor-pointer rounded-control border border-crema-contorno px-2 py-1 text-caldo-testo transition-colors duration-200 hover:text-inchiostro"
                                      >
                                        <EditIcon className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => removeNote(n.id)}
                                        aria-label="Elimina nota"
                                        className="cursor-pointer rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-2 py-1 text-stato-urgenza-testo transition-colors duration-200 hover:bg-stato-urgenza-bordo"
                                      >
                                        <TrashIcon className="h-3 w-3" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              {uploadingNoteId === n.id && uploadingFile && (
                                <div className="mt-3 rounded-panel border border-stato-malva-bordo bg-stato-malva-bg p-3">
                                  <div className="mb-2 flex items-center justify-between">
                                    <span className="max-w-[200px] truncate text-xs font-medium text-stato-malva-testo">
                                      {uploadingFile.name}
                                    </span>
                                    <span className="tabular text-[10px] text-stato-malva-testo">
                                      {formatFileSize(uploadingFile.size)}
                                    </span>
                                  </div>
                                  <div className="h-1.5 overflow-hidden rounded-full bg-white/70">
                                    <div
                                      className="h-full bg-stato-malva-testo transition-colors duration-300"
                                      style={{ width: `${uploadProgress}%` }}
                                    />
                                  </div>
                                  <div className="mt-2 flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={uploadFile}
                                      disabled={saving}
                                      className="cursor-pointer rounded-control bg-inchiostro px-3 py-1 text-[11px] font-medium text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {saving ? "Caricamento..." : "Carica"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={cancelUpload}
                                      className="cursor-pointer rounded-control border border-crema-contorno bg-white px-3 py-1 text-[11px] font-medium text-caldo-testo transition-colors duration-200 hover:text-inchiostro"
                                    >
                                      Annulla
                                    </button>
                                  </div>
                                </div>
                              )}

                              {n.allegati && n.allegati.length > 0 && (
                                <div className="mt-3 space-y-2">
                                  {n.allegati.map((allegato) => (
                                    <div
                                      key={allegato.id}
                                      className="flex items-center gap-2 rounded-2xl border border-white/70 bg-white/70 p-2.5"
                                    >
                                      {isImageFile(allegato.tipo_mime) ? (
                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-crema-scuro">
                                          <img
                                            src={`/api/uploads/${allegato.id}`}
                                            alt={allegato.nome_originale}
                                            className="h-full w-full object-cover"
                                          />
                                        </div>
                                      ) : (
                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-stato-info-bg text-[10px] font-bold text-stato-info-testo">
                                          {allegato.nome_originale
                                            .split(".")
                                            .pop()
                                            ?.toUpperCase() || "?"}
                                        </div>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <a
                                          href={`/api/uploads/${allegato.id}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="block truncate text-xs font-medium text-inchiostro underline-offset-2 transition-colors duration-200 hover:underline"
                                        >
                                          {allegato.nome_originale}
                                        </a>
                                        <p className="tabular text-[10px] text-caldo-testo">
                                          {formatFileSize(allegato.dimensione)}
                                        </p>
                                      </div>
                                      {!isClosed && (
                                        <button
                                          type="button"
                                          onClick={() => deleteAttachment(allegato.id)}
                                          title="Elimina"
                                          aria-label={`Elimina allegato ${allegato.nome_originale}`}
                                          className="shrink-0 cursor-pointer rounded p-1 text-caldo-testo transition-colors duration-200 hover:bg-stato-urgenza-bg hover:text-pericolo"
                                        >
                                          <TrashIcon className="h-3 w-3" />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {expandedNote === n.id && (
                                <div className="mt-3 space-y-2 border-t border-crema-contorno pt-3">
                                  {n.problema && (
                                    <div>
                                      <h5 className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-caldo-testo">
                                        Problema
                                      </h5>
                                      <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-caldo-testo [overflow-wrap:anywhere]">
                                        {n.problema}
                                      </p>
                                    </div>
                                  )}
                                  <div>
                                    <h5 className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-stato-ok-testo">
                                      Soluzione
                                    </h5>
                                    <p className="whitespace-pre-wrap break-words rounded-panel border border-stato-ok-bordo bg-stato-ok-bg p-2.5 text-xs leading-relaxed text-stato-ok-testo [overflow-wrap:anywhere]">
                                      {n.soluzione}
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
          </section>

          <Sezione
            id="allegati"
            titolo="Allegati"
            sottotitolo="Email ricevute e inviate, note interne/tecniche e file caricati nel ticket"
            icona={<PaperclipIcon className="h-4 w-4" />}
            aperta={allegatiAperto}
            onToggle={() => setAllegatiAperto((v) => !v)}
            className="w-full scroll-mt-28"
          >
            <TicketAllegati
              ticketId={ticket.id}
              isClosed={isClosed}
              puoEliminare={sessione?.ruolo === "admin"}
              refreshKey={`${emailLog.length}:${ticket.messaggi.length}:${ticket.note_tecniche.length}:${ticket.messaggi.reduce(
                (n, m) => n + (m.allegati_email?.length ?? 0),
                0
              )}:${ticket.note_tecniche.reduce((n, x) => n + (x.allegati?.length ?? 0), 0)}`}
            />
          </Sezione>

          <Sezione
            id="attivita"
            titolo="Cronologia del Ticket"
            sottotitolo="Storico completo delle attività e dei cambi di stato"
            icona={<ClockIcon className="h-4 w-4" />}
            aperta={attivitaAperto}
            onToggle={() => setAttivitaAperto((v) => !v)}
            className="w-full scroll-mt-28"
          >
            <TicketAttivita ticket={ticket} emailLog={emailLog} />
          </Sezione>

          <Sezione
            id="ai"
            titolo="Assistente AI"
            sottotitolo="Riassunto, bozza risposta, ticket simili e proposta di nota"
            icona={<SparklesIcon className="h-4 w-4" />}
            aperta={aiAperta}
            onToggle={() => setAiAperta((v) => !v)}
          >
            <AssistenteTicket ticketId={ticket.id} embedded />
          </Sezione>
            </aside>
          </div>
        </div>
      </main>

      <Modal
        open={Boolean(invioNota && ticket)}
        onClose={() => setInvioNota(null)}
        title="Invia aggiornamento al cliente"
        eyebrow="Email al cliente"
        icon={<MailIcon className="h-5 w-5" />}
        size="md"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setInvioNota(null)}
              className="cursor-pointer rounded-full border border-crema-contorno px-4 py-2 text-sm font-medium text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro"
            >
              Non inviare
            </button>
            <button
              type="button"
              onClick={inviaNotaAlCliente}
              disabled={sendingNota || !notaClienteTesto.trim()}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-inchiostro px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-60"
            >
              <SendIcon className="h-4 w-4" />
              {sendingNota ? "Invio..." : "Invia al cliente"}
            </button>
          </div>
        }
      >
        {invioNota && ticket && (
          <div className="space-y-3">
            {caselleInvio.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-caldo-testo">
                <span className="shrink-0">Da:</span>
                <select
                  value={casellaNotaId}
                  onChange={(e) => setCasellaNotaId(e.target.value)}
                  disabled={sendingNota}
                  aria-label="Casella mittente"
                  className="min-w-0 flex-1 cursor-pointer rounded-2xl border border-white/70 bg-white/80 px-3 py-2 text-xs text-inchiostro focus:border-inchiostro focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {caselleInvio.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.indirizzo}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p className="text-xs text-caldo-testo">
              A: <span className="font-medium text-inchiostro">{ticket.email}</span> · Ticket{" "}
              {ticket.numero}
            </p>
            <p className="text-xs text-caldo-testo">
              Titolo mostrato al cliente:{" "}
              <span className="font-semibold text-inchiostro">{invioNota.titolo}</span>
            </p>
            <textarea
              value={notaClienteTesto}
              onChange={(e) => setNotaClienteTesto(e.target.value)}
              rows={5}
              className="w-full resize-y rounded-2xl border border-white/70 bg-white/80 px-3 py-2 text-sm text-inchiostro transition-colors duration-200 placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
              placeholder="Messaggio per il cliente..."
            />
          </div>
        )}
      </Modal>

      <EmailInviataModal
        email={emailSelezionata}
        onClose={() => setEmailSelezionata(null)}
      />

      <AssegnaTicketModal
        aperto={mostraAssegna && Boolean(ticket)}
        ticketId={ticket.id}
        numeroTicket={ticket.numero}
        assegnatariIniziali={selectedAssegnatari}
        statoIniziale={ticket.stato}
        onChiudi={() => setMostraAssegna(false)}
        onAssegnato={handleAssegnato}
      />

      <InfoClienteModal
        open={mostraInfoCliente && Boolean(ticket)}
        onClose={() => setMostraInfoCliente(false)}
        ticket={ticket}
        contatto={contatto}
        telefono={telefono}
        email={email}
        onContatto={setContatto}
        onTelefono={setTelefono}
        onEmail={setEmail}
        saving={saving}
        saved={saved}
        emailInviabile={emailInviabile}
        statoArcaCliente={statoArcaCliente}
        schedaCliente={schedaCliente}
        schedaStato={schedaStato}
        onSalvaContatti={handleSalvaContatti}
        onCollegaAnagrafica={() => {
    setMostraInfoCliente(false);
    setMostraAssegna(false);
          setMostraCollegaCliente(true);
        }}
      />

      <CollegaAnagraficaModal
        open={mostraCollegaCliente && Boolean(ticket)}
        onClose={() => setMostraCollegaCliente(false)}
        ticketId={id}
        email={emailInviabile ? ticket?.email ?? null : null}
        onCollegato={(aggiornato, collegamento, avviso) => {
          setTicket(aggiornato);
          setCollegamentoCliente(collegamento);
          setSchedaStato(collegamento ? "ok" : "assente");
          const messaggio = avviso
            ? avviso
            : collegamento?.contatto
              ? `Ticket collegato a ${collegamento.cliente.ragione_sociale}. Il mittente ${collegamento.contatto.email} sarà riconosciuto per i prossimi ticket.`
              : `Ticket collegato a ${collegamento?.cliente.ragione_sociale ?? "anagrafica Arca"}.`;
          setCollegamentoMsg(messaggio);
          setMostraCollegaCliente(false);
        }}
      />
    </div>
  );
}
