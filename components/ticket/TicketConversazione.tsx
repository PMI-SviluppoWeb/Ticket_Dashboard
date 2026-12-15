"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AllegatoEmail, CasellaVisibile, EmailLog, Ticket } from "@/lib/types";
import {
  ChevronDownIcon,
  DownloadIcon,
  EyeIcon,
  LoaderIcon,
  MailIcon,
  MessageIcon,
  SendIcon,
} from "@/components/icons";
import MenzionePicker, { type OperatoreMenzionabile } from "@/components/MenzionePicker";
import AllegatiPicker from "@/components/allegati/AllegatiPicker";
import { useAllegatiBozza } from "@/lib/useAllegatiBozza";

// Conversazione del ticket: richiesta originale, thread (email in ingresso e
// in uscita, note interne) e composer. E' la sezione che resta sempre aperta:
// e' il lavoro principale.
interface TicketConversazioneProps {
  ticket: Ticket;
  isClosed: boolean;
  emailInviabile: boolean;
  // Email inviate dal sistema e dall'operatore (email_log): chiudono il thread
  // dal lato cliente, quindi vanno mostrate qui e non solo nella card Email.
  emailLog: EmailLog[];
  operatori: OperatoreMenzionabile[];
  operatoreCorrenteId?: string | null;
  caselleInvio: CasellaVisibile[];
  casellaInvioId: string;
  onCambiaCasellaInvio: (casellaId: string) => void;
  onInviaEmail: (
    oggetto: string,
    messaggio: string,
    casellaId?: string,
    allegati?: string[]
  ) => Promise<boolean>;
  onInviaInterno: (
    contenuto: string,
    menzioni?: string[],
    allegati?: string[]
  ) => Promise<boolean>;
  onApriEmail?: (log: EmailLog) => void;
  // Nella nuova pagina ticket il composer vive in una card separata a destra:
  // la timeline può nascondere il composer inline.
  mostraComposer?: boolean;
}

type ModalitaInvio = "email" | "interno";

interface EmailInArrivo {
  da: string;
  oggetto: string;
  corpo: string;
}

type VoceTimeline =
  | {
      tipo: "messaggio";
      key: string;
      ms: number;
      data: string;
      ruolo: "user" | "assistant";
      contenuto: string;
      email: EmailInArrivo | null;
      interna: boolean;
      allegati: AllegatoEmail[];
    }
  | {
      tipo: "email-uscita";
      key: string;
      ms: number;
      data: string;
      log: EmailLog;
    };

function iniziali(nome: string): string {
  return nome
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

// Le date del dominio convivono in due formati: ISO (colonne nuove) e
// "gg/mm/aaaa, hh:mm" (colonne storiche). Il formato italiano va riconosciuto
// PRIMA di Date.parse: "01/12/2026" verrebbe letto come 12 gennaio (US).
const RE_DATA_IT = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(\d{1,2}):(\d{2}))?/;

function aMs(valore: string): number {
  const it = RE_DATA_IT.exec(valore);
  if (it) {
    const [, giorno, mese, anno, ora = "0", minuto = "0"] = it;
    return new Date(
      Number(anno),
      Number(mese) - 1,
      Number(giorno),
      Number(ora),
      Number(minuto)
    ).getTime();
  }
  const iso = Date.parse(valore);
  return Number.isFinite(iso) ? iso : 0;
}

function mostraData(valore: string): string {
  if (RE_DATA_IT.test(valore)) return valore;
  const iso = Date.parse(valore);
  if (!Number.isFinite(iso)) return valore;
  return new Date(iso).toLocaleString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Le email in ingresso vengono salvate nel thread come testo con un'intestazione
// fissa. Qui si separano mittente/oggetto/corpo per una lettura decente; se il
// formato non torna, il messaggio viene mostrato cosi' com'e'.
function parseEmailInArrivo(contenuto: string): EmailInArrivo | null {
  const testo = contenuto.replace(/\r\n/g, "\n");
  const m =
    /^Email ricevuta da (.+?):\n\nOggetto: ([\s\S]*?)\n\n([\s\S]*)$/.exec(testo) ??
    /^Risposta inviata da (.+?):\n\nOggetto: ([\s\S]*?)\n\n([\s\S]*)$/.exec(testo);
  if (!m) return null;
  return { da: m[1], oggetto: m[2], corpo: m[3] };
}

// Il corpo delle email inviate è HTML: nella timeline se ne mostra una
// anteprima testuale, senza iniettare HTML non fidato nella pagina.
function testoSemplice(html: string): string {
  return String(html ?? "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function dimensioneLeggibile(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const ETICHETTA_TIPO: Record<string, string> = {
  nuovo_ticket: "Autorisposta",
  assegnazione: "Presa in carico",
  riapertura: "Riapertura",
  risoluzione: "Risoluzione",
  chiusura: "Chiusura",
  manuale: "Email",
  nota: "Aggiornamento",
};

export default function TicketConversazione({
  ticket,
  isClosed,
  emailInviabile,
  emailLog,
  operatori,
  operatoreCorrenteId,
  caselleInvio,
  casellaInvioId,
  onCambiaCasellaInvio,
  onInviaEmail,
  onInviaInterno,
  onApriEmail,
  mostraComposer = true,
}: TicketConversazioneProps) {
  const [modalita, setModalita] = useState<ModalitaInvio>(
    emailInviabile ? "email" : "interno"
  );
  const [oggetto, setOggetto] = useState("");
  const [testo, setTesto] = useState("");
  const [menzioni, setMenzioni] = useState<string[]>([]);
  const [invio, setInvio] = useState(false);
  const [erroreInvio, setErroreInvio] = useState("");
  const [scaricandoId, setScaricandoId] = useState<string | null>(null);
  const [originaleAperta, setOriginaleAperta] = useState(
    () => ticket.messaggi.length + emailLog.length <= 1
  );
  const [paginaConversazione, setPaginaConversazione] = useState(1);
  const [perPagina, setPerPagina] = useState(3);
  const {
    allegati: allegatiBozza,
    caricando: caricandoAllegati,
    errore: erroreAllegati,
    aggiungiFile: aggiungiAllegati,
    rimuovi: rimuoviAllegato,
    svuota: svuotaAllegati,
    incolla: incollaAllegati,
  } = useAllegatiBozza();
  // Si azzera il composer solo quando cambia ticket: gli aggiornamenti dello
  // stesso ticket (nuova email, nota, stato) non devono cancellare una bozza.
  const ticketIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (ticketIdRef.current === ticket.id) return;
    ticketIdRef.current = ticket.id;
    setModalita(emailInviabile ? "email" : "interno");
    setOggetto(ticket.sommario_problema?.trim() || "Aggiornamento ticket");
    setTesto("");
    setMenzioni([]);
    setErroreInvio("");
    setInvio(false);
    svuotaAllegati();
    setOriginaleAperta(ticket.messaggi.length + emailLog.length <= 1);
    setPaginaConversazione(1);
    setPerPagina(3);
  }, [
    ticket.id,
    ticket.sommario_problema,
    ticket.messaggi.length,
    emailInviabile,
    emailLog.length,
    svuotaAllegati,
  ]);

  const voci = useMemo<VoceTimeline[]>(() => {
    const out: VoceTimeline[] = [];

    for (const m of ticket.messaggi) {
      const parsed = parseEmailInArrivo(m.contenuto);
      // Metadata dal join su email_inbox (email nuove); il parse del testo
      // resta come fallback per i messaggi storici.
      const da = m.email_da
        ? m.email_da_nome
          ? `${m.email_da_nome} <${m.email_da}>`
          : m.email_da
        : parsed?.da;
      const oggetto = m.email_oggetto ?? parsed?.oggetto;
      const email =
        da && oggetto
          ? { da, oggetto, corpo: parsed?.corpo ?? m.contenuto }
          : parsed;

      out.push({
        tipo: "messaggio",
        key: `m-${m.id}`,
        ms: aMs(m.email_data ?? m.data_creazione),
        data: m.email_data ?? m.data_creazione,
        ruolo: m.ruolo,
        contenuto: m.contenuto,
        email,
        interna: m.ruolo === "assistant" && !email,
        allegati: m.allegati_email ?? [],
      });
    }

    for (const log of emailLog) {
      out.push({
        tipo: "email-uscita",
        key: `e-${log.id}`,
        ms: aMs(log.data_creazione),
        data: log.data_creazione,
        log,
      });
    }

    return out.sort((a, b) => a.ms - b.ms);
  }, [ticket.messaggi, emailLog]);

  const vociRecenti = useMemo(
    () => [...voci].sort((a, b) => b.ms - a.ms),
    [voci]
  );
  const ultimoCliente = vociRecenti.find(
    (v) => v.tipo === "messaggio" && v.ruolo === "user"
  );
  const totaleConversazioni = vociRecenti.length;
  const totalePagine = Math.max(1, Math.ceil(totaleConversazioni / perPagina));
  const paginaCorrente = Math.min(
    Math.max(1, paginaConversazione),
    totalePagine
  );
  const inizioPagina = (paginaCorrente - 1) * perPagina;
  const vociPagina = vociRecenti.slice(
    inizioPagina,
    inizioPagina + perPagina
  );

  async function invia() {
    const contenuto = testo.trim();
    if (invio) return;
    if (!contenuto && allegatiBozza.length === 0) return;
    setErroreInvio("");
    const allegatiIds = allegatiBozza.map((a) => a.id);

    if (modalita === "email") {
      if (!emailInviabile) return;
      setInvio(true);
      const ok = await onInviaEmail(
        oggetto.trim() || "Aggiornamento ticket",
        contenuto,
        casellaInvioId || undefined,
        allegatiIds
      );
      setInvio(false);
      if (ok) {
        setTesto("");
        svuotaAllegati();
      } else {
        setErroreInvio("Invio non riuscito. Controlla l'errore in alto.");
      }
      return;
    }

    setInvio(true);
    const ok = await onInviaInterno(contenuto, menzioni, allegatiIds);
    setInvio(false);
    if (ok) {
      setTesto("");
      setMenzioni([]);
      svuotaAllegati();
    } else {
      setErroreInvio("Salvataggio non riuscito. Controlla l'errore in alto.");
    }
  }

  // Download via fetch + blob: evita che un link apra il file nell'app
  // desktop (dove la finestra principale navigherebbe alla route) e funziona
  // con la sessione corrente anche in Electron.
  async function scaricaAllegato(a: AllegatoEmail) {
    if (scaricandoId) return;
    setScaricandoId(a.id);
    try {
      const res = await fetch(`/api/tickets/${ticket.id}/allegati-email/${a.id}`);
      if (!res.ok) throw new Error(`Errore ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = a.nome_originale;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      // Il download non deve bloccare la conversazione; l'errore reale resta
      // nei log del server (file mancante o permessi).
    } finally {
      setScaricandoId(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-card border border-white/70 bg-white/80 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-crema-bordo/70 bg-white/30 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
            <MessageIcon className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold tracking-tight text-inchiostro">
              Conversazione
            </h2>
            <p className="tabular text-xs text-caldo-testo">
              {ticket.messaggi.length}{" "}
              {ticket.messaggi.length === 1 ? "messaggio" : "messaggi"} ·{" "}
              {emailLog.length} email inviate
            </p>
          </div>
        </div>
        <span className="text-[11px] text-caldo-testo">Email e note in ordine cronologico</span>
      </div>

      {/* Richiesta originale: selezionabile; si apre da sola solo se è
          l'unico messaggio della conversazione. */}
      <div className="border-b border-crema-bordo/70">
        <button
          type="button"
          onClick={() => setOriginaleAperta((v) => !v)}
          aria-expanded={originaleAperta}
          className="flex w-full cursor-pointer items-center gap-3 px-5 py-3.5 text-left transition-colors duration-200 hover:bg-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-inchiostro"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
            <MessageIcon className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-inchiostro">
                Richiesta originale
              </span>
              <span className="max-w-full truncate rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-medium text-caldo-testo ring-1 ring-white/70">
                {ticket.contatto || "Non specificato"}
              </span>
            </span>
            <span className="mt-0.5 block truncate text-[11px] text-caldo-testo">
              {originaleAperta
                ? "Clicca per nascondere"
                : `Clicca per mostrare · ${ticket.data_creazione}`}
            </span>
          </span>
          <ChevronDownIcon
            className={`h-4 w-4 shrink-0 text-caldo-testo transition-transform duration-200 ${
              originaleAperta ? "rotate-180" : ""
            }`}
          />
        </button>

        {originaleAperta && (
          <div className="border-t border-crema-bordo/70 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-inchiostro font-display text-sm font-semibold text-lime ring-4 ring-white/80">
                  {iniziali(ticket.contatto || ticket.cliente)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-inchiostro">
                      {ticket.contatto || "Non specificato"}
                    </h3>
                    <span className="max-w-full truncate rounded-full bg-white/70 px-2.5 py-0.5 text-[11px] font-medium text-caldo-testo ring-1 ring-white/70">
                      {ticket.cliente}
                    </span>
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-xs text-caldo-testo">
                    <MailIcon className="h-3 w-3 shrink-0" />
                    {emailInviabile ? ticket.email : "Nessuna email"}
                  </p>
                </div>
              </div>
              <span className="tabular shrink-0 rounded-full bg-white/60 px-2.5 py-1 text-[11px] text-caldo-testo ring-1 ring-white/70">
                {ticket.data_creazione}
              </span>
            </div>

            <div className="mt-4 rounded-2xl border border-white/70 border-l-2 border-l-lime bg-white/70 p-4 text-sm leading-relaxed text-caldo-testo">
              <p className="whitespace-pre-wrap text-inchiostro/90">
                {ticket.descrizione_dettagliata}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Ultimo messaggio del cliente, sempre in evidenza quando la
          conversazione ha più di un passaggio. */}
      {voci.length > 1 &&
        ultimoCliente &&
        ultimoCliente.tipo === "messaggio" && (
          <div className="border-b border-crema-bordo/70 p-5">
            <div className="rounded-2xl border border-stato-info-bordo bg-stato-info-bg/70 p-4 text-sm leading-relaxed text-inchiostro">
              <p className="mb-1 flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-stato-info-testo">
                <MailIcon className="h-3.5 w-3.5" />
                Ultimo messaggio dal cliente
                <span className="ml-auto font-normal normal-case tracking-normal opacity-70">
                  {mostraData(ultimoCliente.data)}
                </span>
              </p>
              <p className="text-[11px] font-medium text-caldo-testo">
                {ultimoCliente.email?.da ||
                  ticket.contatto ||
                  ticket.cliente}
                {ultimoCliente.email?.oggetto
                  ? ` · ${ultimoCliente.email.oggetto}`
                  : ""}
              </p>
              <p className="mt-2 whitespace-pre-wrap">
                {ultimoCliente.email?.corpo ?? ultimoCliente.contenuto}
              </p>
            </div>
          </div>
        )}

      {/* Thread */}
      <div className="space-y-4 p-5">
        {voci.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-crema-contorno bg-white/40 p-5 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-lime/25 text-lime-testo">
              <MessageIcon className="h-5 w-5" />
            </span>
            <p className="text-sm text-caldo-testo">Nessun messaggio nella conversazione.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-crema-contorno bg-white/60 px-3 py-2 text-[11px] text-caldo-testo">
              <span className="font-semibold text-inchiostro">
                {totaleConversazioni}{" "}
                {totaleConversazioni === 1 ? "conversazione" : "conversazioni"}
                <span className="ml-1.5 font-normal text-caldo-testo">
                  ({inizioPagina + 1}-
                  {Math.min(inizioPagina + perPagina, totaleConversazioni)} di{" "}
                  {totaleConversazioni})
                </span>
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1">
                  <span>Mostra</span>
                  <select
                    value={perPagina}
                    onChange={(e) => {
                      setPerPagina(Number(e.target.value));
                      setPaginaConversazione(1);
                    }}
                    aria-label="Conversazioni per pagina"
                    className="cursor-pointer rounded-full border border-crema-bordo bg-white px-2 py-1 text-[11px] font-medium text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                  >
                    <option value={1}>1 alla volta</option>
                    <option value={3}>3</option>
                    <option value={5}>5</option>
                  </select>
                </label>

                <label className="flex items-center gap-1">
                  <span>Vai a</span>
                  <select
                    value={
                      perPagina === 1 ? paginaCorrente : inizioPagina + 1
                    }
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setPerPagina(1);
                      setPaginaConversazione(n);
                    }}
                    aria-label="Seleziona conversazione"
                    className="cursor-pointer rounded-full border border-crema-bordo bg-white px-2 py-1 text-[11px] font-medium text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                  >
                    {vociRecenti.map((_, i) => (
                      <option key={i} value={i + 1}>
                        Conversazione {i + 1}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() =>
                    setPaginaConversazione(Math.max(1, paginaCorrente - 1))
                  }
                  disabled={paginaCorrente <= 1}
                  className="cursor-pointer rounded-full border border-crema-contorno bg-white px-2.5 py-1 text-[11px] font-semibold text-inchiostro transition hover:bg-crema-scuro disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Prec
                </button>
                <span className="tabular">
                  Pagina {paginaCorrente} di {totalePagine}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPaginaConversazione(
                      Math.min(totalePagine, paginaCorrente + 1)
                    )
                  }
                  disabled={paginaCorrente >= totalePagine}
                  className="cursor-pointer rounded-full border border-crema-contorno bg-white px-2.5 py-1 text-[11px] font-semibold text-inchiostro transition hover:bg-crema-scuro disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Succ
                </button>
              </div>
            </div>

            <div className="space-y-3">
            {vociPagina.map((v) => {
              if (v.tipo === "email-uscita") {
                const log = v.log;
                const errore = log.stato === "errore";
                const automatica =
                  log.tipo === "nuovo_ticket" ||
                  log.tipo === "assegnazione" ||
                  log.tipo === "riapertura" ||
                  log.tipo === "risoluzione" ||
                  log.tipo === "chiusura";
                const anteprima = testoSemplice(log.corpo);
                return (
                  <div key={v.key} className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => onApriEmail?.(log)}
                      disabled={!onApriEmail}
                      title="Apri l'email completa"
                      className={`max-w-[85%] cursor-pointer rounded-2xl rounded-br-md px-4 py-2.5 text-left text-sm leading-relaxed transition enabled:hover:ring-2 enabled:hover:ring-lime/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro disabled:cursor-default ${
                        errore
                          ? "border border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
                          : automatica
                            ? "border border-crema-contorno bg-white/70 text-inchiostro"
                            : "bg-inchiostro text-white shadow-[0_12px_26px_-16px_rgba(21,21,21,0.9)]"
                      }`}
                    >
                      <p className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-80">
                        <MailIcon className="h-3 w-3" />
                        Email inviata — {ETICHETTA_TIPO[log.tipo] ?? log.tipo}
                      </p>
                      <p className="font-medium">{log.oggetto}</p>
                      <p className="mt-0.5 text-[11px] opacity-75">A: {log.destinatario}</p>
                      {anteprima && (
                        <p className="mt-1 line-clamp-3 text-[12px] opacity-85">{anteprima}</p>
                      )}
                      {errore && log.errore && (
                        <p className="mt-1 text-[11px] font-medium">{log.errore}</p>
                      )}
                      <p className="mt-1.5 flex items-center justify-between gap-3">
                        <span className="tabular text-[10px] opacity-60">
                          {mostraData(log.data_creazione)}
                        </span>
                        {onApriEmail && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold opacity-80">
                            <EyeIcon className="h-3 w-3" />
                            Vedi email completa
                          </span>
                        )}
                      </p>
                    </button>
                  </div>
                );
              }

              const operatore = v.ruolo === "assistant";
              return (
                <div key={v.key} className={`flex ${operatore ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      operatore
                        ? "rounded-br-md bg-inchiostro text-white shadow-[0_12px_26px_-16px_rgba(21,21,21,0.9)]"
                        : "rounded-bl-md border border-stato-info-bordo bg-stato-info-bg/60 text-inchiostro shadow-sm"
                    }`}
                  >
                    {v.email ? (
                      <>
                        <p
                          className={`mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide ${
                            operatore ? "text-white/70" : "text-caldo-testo"
                          }`}
                        >
                          <MailIcon className="h-3 w-3" />
                          {operatore ? "Risposta inviata" : "Email ricevuta"} · {v.email.da}
                        </p>
                        <p className="font-medium">{v.email.oggetto}</p>
                        <p className="mt-1 whitespace-pre-wrap opacity-90">{v.email.corpo}</p>
                      </>
                    ) : (
                      <>
                        {v.interna && (
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-white/60">
                            Nota interna
                          </p>
                        )}
                        <p className="whitespace-pre-wrap">{v.contenuto}</p>
                      </>
                    )}
                    {v.allegati.length > 0 && (
                      <ul
                        className={`mt-2 space-y-1 border-t pt-2 ${
                          operatore ? "border-white/20" : "border-crema-bordo"
                        }`}
                      >
                        {v.allegati.map((a) => (
                          <li key={a.id}>
                            <button
                              type="button"
                              onClick={() => void scaricaAllegato(a)}
                              disabled={scaricandoId === a.id}
                              className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-inherit underline-offset-2 hover:underline disabled:cursor-wait disabled:opacity-60"
                              title={`Scarica ${a.nome_originale}`}
                            >
                              {scaricandoId === a.id ? (
                                <LoaderIcon className="h-3 w-3 shrink-0 animate-spin" />
                              ) : (
                                <DownloadIcon className="h-3 w-3 shrink-0" />
                              )}
                              {a.nome_originale}
                              <span className="opacity-60">
                                {dimensioneLeggibile(a.dimensione)}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p
                      className={`tabular mt-1.5 text-[10px] ${
                        operatore ? "text-white/55" : "text-caldo-testo"
                      }`}
                    >
                      {operatore ? "Operatore" : "Cliente"} ·{" "}
                      {mostraData(v.data)}
                    </p>
                  </div>
                </div>
              );
            })}
            </div>
          </div>
        )}

        {mostraComposer && !isClosed && (
          <div className="overflow-hidden rounded-2xl border border-white/70 bg-white/80 shadow-sm transition-colors duration-200 focus-within:border-inchiostro focus-within:ring-2 focus-within:ring-inchiostro/15">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-crema-bordo/70 bg-white/40 px-3 py-2">
              <div
                role="group"
                aria-label="Tipo di invio"
                className="flex rounded-full bg-white/80 p-1 shadow-sm"
              >
                <button
                  type="button"
                  aria-pressed={modalita === "email"}
                  onClick={() => {
                    setModalita("email");
                    setErroreInvio("");
                    if (!oggetto.trim()) {
                      setOggetto(ticket.sommario_problema?.trim() || "Aggiornamento ticket");
                    }
                  }}
                  disabled={!emailInviabile}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    modalita === "email"
                      ? "bg-inchiostro text-white"
                      : "text-caldo-testo hover:text-inchiostro"
                  }`}
                >
                  <MailIcon className="h-3.5 w-3.5" />
                  Email al cliente
                </button>
                <button
                  type="button"
                  aria-pressed={modalita === "interno"}
                  onClick={() => {
                    setModalita("interno");
                    setErroreInvio("");
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                    modalita === "interno"
                      ? "bg-inchiostro text-white"
                      : "text-caldo-testo hover:text-inchiostro"
                  }`}
                >
                  <MessageIcon className="h-3.5 w-3.5" />
                  Nota interna
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-caldo-testo">
                {modalita === "email" && caselleInvio.length > 0 && (
                  <label className="flex items-center gap-1">
                    <span>Da:</span>
                    <select
                      value={casellaInvioId}
                      onChange={(e) => onCambiaCasellaInvio(e.target.value)}
                      disabled={invio}
                      aria-label="Casella mittente"
                      className="max-w-[220px] cursor-pointer rounded-full border border-crema-bordo bg-white/80 px-2 py-1 text-[11px] font-medium text-inchiostro focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {caselleInvio.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.indirizzo}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {modalita === "email" && caselleInvio.length === 0 && emailInviabile && (
                  <span>Da: casella automatica</span>
                )}
                <span>
                  {modalita === "email"
                    ? emailInviabile
                      ? `A: ${ticket.email}`
                      : "Email non disponibile"
                    : "Visibile solo agli operatori"}
                </span>
              </div>
            </div>

            {modalita === "email" && (
              <input
                type="text"
                value={oggetto}
                onChange={(e) => setOggetto(e.target.value)}
                placeholder="Oggetto email"
                className="w-full border-b border-crema-bordo/70 bg-transparent px-4 py-2.5 text-xs text-inchiostro placeholder-caldo-testo focus:outline-none sm:text-sm"
              />
            )}

            {modalita === "interno" && (
              <div className="border-b border-crema-bordo/70 px-4 py-2">
                <MenzionePicker
                  operatori={operatori}
                  selezionati={menzioni}
                  onChange={setMenzioni}
                  onInserisci={(nome) =>
                    setTesto((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}@${nome} `)
                  }
                  escludiId={operatoreCorrenteId}
                  disabled={invio}
                />
              </div>
            )}

            <textarea
              value={testo}
              onChange={(e) => setTesto(e.target.value)}
              onPaste={(e) => {
                if (incollaAllegati(e.clipboardData)) e.preventDefault();
              }}
              rows={3}
              placeholder={
                modalita === "email"
                  ? "Scrivi la risposta al cliente..."
                  : "Scrivi una nota interna..."
              }
              className="min-h-[72px] w-full resize-y border-0 bg-transparent p-4 text-xs text-inchiostro placeholder-caldo-testo focus:ring-0 sm:text-sm"
            />

            <div className="border-t border-crema-bordo/70 px-4 py-2.5">
              <AllegatiPicker
                allegati={allegatiBozza}
                caricando={caricandoAllegati}
                errore={erroreAllegati}
                onAggiungi={aggiungiAllegati}
                onRimuovi={rimuoviAllegato}
                disabled={invio}
              />
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-crema-bordo/70 bg-white/40 px-4 py-2.5">
              <span className="text-[10px] text-caldo-testo">
                {erroreInvio ||
                  (modalita === "email"
                    ? "Verrà inviata un'email al cliente."
                    : "Il messaggio resta interno alla conversazione del ticket.")}
              </span>
              <button
                type="button"
                onClick={() => void invia()}
                disabled={
                  invio ||
                  (!testo.trim() && allegatiBozza.length === 0) ||
                  (modalita === "email" && !emailInviabile)
                }
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-inchiostro px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
              >
                {invio ? (
                  <>
                    <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                    Invio...
                  </>
                ) : (
                  <>
                    <SendIcon className="h-3.5 w-3.5" />
                    {modalita === "email" ? "Invia email" : "Salva nota"}
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
