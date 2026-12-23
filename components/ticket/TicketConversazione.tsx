"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
import { analizzaCorpoEmail, estraiCorpoEmailLog } from "@/lib/email-body";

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
  // Il layout attuale mostra il composer in fondo alla conversazione. Il flag
  // resta per chi vorrà spostarlo in una card separata in futuro.
  mostraComposer?: boolean;
}

type ModalitaInvio = "email" | "interno";

interface EmailInArrivo {
  da: string;
  oggetto: string;
  corpo: string;
}

interface VoceMessaggio {
  tipo: "messaggio";
  key: string;
  ms: number;
  data: string;
  ruolo: "user" | "assistant";
  contenuto: string;
  email: EmailInArrivo | null;
  interna: boolean;
  allegati: AllegatoEmail[];
  richiestaOriginale?: boolean;
}

interface VoceEmailUscita {
  tipo: "email-uscita";
  key: string;
  ms: number;
  data: string;
  log: EmailLog;
}

type VoceTimeline = VoceMessaggio | VoceEmailUscita;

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

function etichettaGiorno(ms: number, fallback: string): string {
  if (!ms) return fallback;
  const data = new Date(ms);
  if (Number.isNaN(data.getTime())) return fallback;
  const oggi = new Date();
  const ieri = new Date(oggi);
  ieri.setDate(oggi.getDate() - 1);
  const stessoGiorno = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (stessoGiorno(data, oggi)) return "Oggi";
  if (stessoGiorno(data, ieri)) return "Ieri";
  return data.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: data.getFullYear() !== oggi.getFullYear() ? "numeric" : undefined,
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

function normalizzaConfronto(testo: string): string {
  return testo.replace(/\s+/g, " ").trim().toLowerCase();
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
  nuova_nota: "Aggiornamento",
};

const TIPI_AUTOMATICI = new Set([
  "nuovo_ticket",
  "assegnazione",
  "riapertura",
  "risoluzione",
  "chiusura",
]);

function BollaMessaggio({
  voce,
  originaleAperto,
  onToggleOriginale,
  onScaricaAllegato,
  scaricandoId,
}: {
  voce: VoceMessaggio;
  originaleAperto: boolean;
  onToggleOriginale: (key: string) => void;
  onScaricaAllegato: (a: AllegatoEmail) => void;
  scaricandoId: string | null;
}) {
  const operatore = voce.ruolo === "assistant";
  const email = voce.email;
  const analisi = email
    ? analizzaCorpoEmail(email.corpo)
    : voce.richiestaOriginale
      ? analizzaCorpoEmail(voce.contenuto)
      : null;
  const corpoPulito = analisi ? analisi.testo : voce.contenuto;
  const mostraToggle = Boolean(analisi?.haCitazioni);

  const stileBolla = voce.interna
    ? "rounded-br-md border border-stato-attesa-bordo bg-stato-attesa-bg/85 text-inchiostro shadow-sm"
    : operatore
      ? "rounded-br-md bg-inchiostro text-white shadow-[0_12px_26px_-16px_rgba(21,21,21,0.9)]"
      : "rounded-bl-md border border-stato-info-bordo bg-stato-info-bg/60 text-inchiostro shadow-sm";

  const coloreLabel = voce.interna
    ? "text-stato-attesa-testo"
    : operatore
      ? "text-white/70"
      : "text-caldo-testo";

  const coloreToggle = voce.interna
    ? "text-stato-attesa-testo"
    : operatore
      ? "text-white/80"
      : "text-stato-info-testo";

  return (
    <div className={`flex min-w-0 ${operatore ? "justify-end" : "justify-start"}`}>
      <div className={`min-w-0 max-w-[88%] break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed [overflow-wrap:anywhere] ${stileBolla}`}>
        {email ? (
          <>
            <p
              className={`mb-1 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide ${coloreLabel}`}
            >
              <MailIcon className="h-3 w-3 shrink-0" />
              <span className="min-w-0 break-all">
                {operatore ? "Risposta inviata" : "Email ricevuta"} · {email.da}
              </span>
            </p>
            <p className="break-words font-medium">{email.oggetto}</p>
            {corpoPulito ? (
              <p className="mt-1 whitespace-pre-wrap break-words opacity-90">{corpoPulito}</p>
            ) : (
              <p className={`mt-1 text-[12px] italic ${operatore ? "text-white/70" : "text-caldo-testo"}`}>
                Nessun testo nuovo nel messaggio
                {mostraToggle ? ": apri l'originale per vedere citazioni o inoltro." : "."}
              </p>
            )}
          </>
        ) : (
          <>
            {voce.interna && (
              <p className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${coloreLabel}`}>
                Nota interna
              </p>
            )}
            {voce.richiestaOriginale && (
              <p className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${coloreLabel}`}>
                Richiesta originale
              </p>
            )}
            <p className="whitespace-pre-wrap break-words">{corpoPulito || voce.contenuto}</p>
          </>
        )}

        {mostraToggle && (
          <div className="mt-2">
            <button
              type="button"
              onClick={() => onToggleOriginale(voce.key)}
              aria-expanded={originaleAperto}
              className={`inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold underline-offset-2 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current ${coloreToggle}`}
            >
              <ChevronDownIcon
                className={`h-3 w-3 transition-transform duration-200 ${
                  originaleAperto ? "rotate-180" : ""
                }`}
              />
              {originaleAperto ? "Nascondi originale" : "Mostra originale"}
            </button>
            {originaleAperto && analisi?.citato && (
              <div
                className={`mt-2 border-t pt-2 ${
                  voce.interna
                    ? "border-stato-attesa-bordo/60"
                    : operatore
                      ? "border-white/20"
                      : "border-crema-bordo"
                }`}
              >
                <p className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${coloreLabel}`}>
                  Testo citato / inoltrato
                </p>
                <p className="whitespace-pre-wrap break-words text-[12px] opacity-75">{analisi.citato}</p>
              </div>
            )}
          </div>
        )}

        {voce.allegati.length > 0 && (
          <ul
            className={`mt-2 space-y-1 border-t pt-2 ${
              voce.interna
                ? "border-stato-attesa-bordo/60"
                : operatore
                  ? "border-white/20"
                  : "border-crema-bordo"
            }`}
          >
            {voce.allegati.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => onScaricaAllegato(a)}
                  disabled={scaricandoId === a.id}
                  className="inline-flex max-w-full cursor-pointer items-start gap-1.5 text-left text-[11px] text-inherit underline-offset-2 hover:underline disabled:cursor-wait disabled:opacity-60"
                  title={`Scarica ${a.nome_originale}`}
                >
                  {scaricandoId === a.id ? (
                    <LoaderIcon className="mt-0.5 h-3 w-3 shrink-0 animate-spin" />
                  ) : (
                    <DownloadIcon className="mt-0.5 h-3 w-3 shrink-0" />
                  )}
                  <span className="min-w-0 break-all">{a.nome_originale}</span>
                  <span className="shrink-0 opacity-60">{dimensioneLeggibile(a.dimensione)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <p
          className={`tabular mt-1.5 text-[10px] ${
            voce.interna
              ? "text-stato-attesa-testo"
              : operatore
                ? "text-white/55"
                : "text-caldo-testo"
          }`}
        >
          {voce.interna ? "Nota interna" : operatore ? "Operatore" : "Cliente"} ·{" "}
          {mostraData(voce.data)}
        </p>
      </div>
    </div>
  );
}

function BollaEmailUscita({
  voce,
  onApriEmail,
}: {
  voce: VoceEmailUscita;
  onApriEmail?: (log: EmailLog) => void;
}) {
  const log = voce.log;
  const errore = log.stato === "errore";
  const analisi = estraiCorpoEmailLog(log);
  const corpo = analisi.testo || "(nessun testo)";

  return (
    <div className="flex min-w-0 justify-end">
      <div
        className={`min-w-0 max-w-[88%] break-words rounded-2xl rounded-br-md px-4 py-2.5 text-left text-sm leading-relaxed [overflow-wrap:anywhere] ${
          errore
            ? "border border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
            : "bg-inchiostro text-white shadow-[0_12px_26px_-16px_rgba(21,21,21,0.9)]"
        }`}
      >
        <p
          className={`mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide ${
            errore ? "opacity-85" : "text-white/70"
          }`}
        >
          <MailIcon className="h-3 w-3" />
          Email inviata — {ETICHETTA_TIPO[log.tipo] ?? log.tipo}
        </p>
        <p className="font-medium">{log.oggetto}</p>
        <p className={`mt-0.5 break-all text-[11px] ${errore ? "opacity-75" : "text-white/70"}`}>
          A: {log.destinatario}
        </p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[13px] opacity-90">{corpo}</p>
        {errore && log.errore && (
          <p className="mt-1 text-[11px] font-medium">{log.errore}</p>
        )}
        <p className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
          <span className={`tabular text-[10px] ${errore ? "opacity-60" : "text-white/55"}`}>
            {mostraData(log.data_creazione)}
          </span>
          {onApriEmail && (
            <button
              type="button"
              onClick={() => onApriEmail(log)}
              title="Apri l'email completa"
              className={`inline-flex cursor-pointer items-center gap-1 text-[10px] font-semibold underline-offset-2 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current ${
                errore ? "opacity-80" : "text-white/80"
              }`}
            >
              <EyeIcon className="h-3 w-3" />
              Vedi email completa
            </button>
          )}
        </p>
      </div>
    </div>
  );
}

function RigaEmailAutomatica({
  voce,
  onApriEmail,
}: {
  voce: VoceEmailUscita;
  onApriEmail?: (log: EmailLog) => void;
}) {
  const log = voce.log;
  const errore = log.stato === "errore";
  return (
    <div className="flex min-w-0 justify-center">
      <button
        type="button"
        onClick={() => onApriEmail?.(log)}
        disabled={!onApriEmail}
        title={log.oggetto}
        className={`inline-flex min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] transition enabled:hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro disabled:cursor-default ${
          errore
            ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
            : "border-crema-contorno bg-white/70 text-inchiostro hover:bg-white"
        }`}
      >
        <MailIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="shrink-0 font-semibold">
          {ETICHETTA_TIPO[log.tipo] ?? log.tipo}
        </span>
        <span className="min-w-0 flex-1 truncate text-left text-caldo-testo sm:max-w-[260px]">
          {log.oggetto}
        </span>
        <span className="tabular hidden shrink-0 text-[10px] text-caldo-testo sm:inline">
          {mostraData(log.data_creazione)}
        </span>
      </button>
    </div>
  );
}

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
  const [mostraOriginale, setMostraOriginale] = useState<Record<string, boolean>>({});
  const [composerEspanso, setComposerEspanso] = useState(false);
  const [limite, setLimite] = useState(20);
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
    setMostraOriginale({});
    setComposerEspanso(false);
    setLimite(20);
  }, [
    ticket.id,
    ticket.sommario_problema,
    emailInviabile,
    svuotaAllegati,
  ]);

  const voci = useMemo<VoceTimeline[]>(() => {
    const out: VoceTimeline[] = [];

    // La richiesta originale vive in descrizione_dettagliata. Sui ticket da
    // email coincide con il primo messaggio (che contiene il corpo della
    // mail): in quel caso si mostra una sola volta, come prima bolla.
    const descrizione = ticket.descrizione_dettagliata?.trim() ?? "";
    const descrizioneNorm = descrizione
      ? normalizzaConfronto(analizzaCorpoEmail(descrizione).testo || descrizione)
      : "";
    let descrizioneGiaPresente = false;
    if (descrizioneNorm) {
      for (const m of ticket.messaggi) {
        if (m.ruolo !== "user") continue;
        const parsed = parseEmailInArrivo(m.contenuto);
        const corpo = parsed?.corpo ?? m.contenuto;
        const norm = normalizzaConfronto(analizzaCorpoEmail(corpo).testo || corpo);
        if (!norm) continue;
        if (
          norm === descrizioneNorm ||
          (norm.length >= 30 &&
            (norm.includes(descrizioneNorm) || descrizioneNorm.includes(norm)))
        ) {
          descrizioneGiaPresente = true;
          break;
        }
      }
    }

    if (descrizione && !descrizioneGiaPresente) {
      out.push({
        tipo: "messaggio",
        key: "descrizione",
        ms: aMs(ticket.data_creazione),
        data: ticket.data_creazione,
        ruolo: "user",
        contenuto: descrizione,
        email: null,
        interna: false,
        allegati: [],
        richiestaOriginale: true,
      });
    }

    for (const m of ticket.messaggi) {
      const parsed = parseEmailInArrivo(m.contenuto);
      // Metadata dal join su email_inbox (email nuove); il parse del testo
      // resta come fallback per i messaggi storici.
      const da = m.email_da
        ? m.email_da_nome
          ? `${m.email_da_nome} <${m.email_da}>`
          : m.email_da
        : parsed?.da;
      const oggettoEmail = m.email_oggetto ?? parsed?.oggetto;
      const email =
        da && oggettoEmail
          ? { da, oggetto: oggettoEmail, corpo: parsed?.corpo ?? m.contenuto }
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

    // Dalla più recente alla più vecchia: è l'ordine con cui si legge la
    // conversazione nella pagina (il più recente in alto).
    return out.sort((a, b) => b.ms - a.ms);
  }, [ticket, emailLog]);

  const vociVisibili = useMemo(
    () => voci.slice(0, limite),
    [voci, limite]
  );
  const precedenti = Math.max(0, voci.length - vociVisibili.length);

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

  function toggleOriginale(key: string) {
    setMostraOriginale((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  // Editor espanso condiviso tra desktop (dentro la card) e mobile
  // (bottom sheet a schermo intero, montata in un portal per non essere
  // ritagliata dall'overflow/backdrop-filter della sezione).
  function renderComposerEspanso() {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-white/40 transition-colors duration-200">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-crema-bordo/70 bg-white/40 px-3 py-2">
          <div
            role="group"
            aria-label="Tipo di invio"
            className="flex rounded-full border border-stato-info-bordo/70 bg-stato-info-bg/70 p-1 shadow-sm"
          >
            <button
              type="button"
              aria-pressed={modalita === "email"}
              onClick={() => {
                setModalita("email");
                setErroreInvio("");
                if (!oggetto.trim()) {
                  setOggetto(
                    ticket.sommario_problema?.trim() || "Aggiornamento ticket"
                  );
                }
              }}
              disabled={!emailInviabile}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                modalita === "email"
                  ? "bg-inchiostro text-white"
                  : "text-stato-info-testo hover:bg-stato-info-bg/70 hover:text-inchiostro"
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
                  : "text-stato-info-testo hover:bg-stato-info-bg/70 hover:text-inchiostro"
              }`}
            >
              <MessageIcon className="h-3.5 w-3.5" />
              Nota interna
            </button>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-[10px] text-caldo-testo">
            {modalita === "email" && caselleInvio.length > 0 && (
              <label className="flex min-w-0 items-center gap-1">
                <span>Da:</span>
                <select
                  value={casellaInvioId}
                  onChange={(e) => onCambiaCasellaInvio(e.target.value)}
                  disabled={invio}
                  aria-label="Casella mittente"
                  className="max-w-[220px] min-w-0 cursor-pointer rounded-full border border-stato-info-bordo bg-stato-info-bg px-2 py-1 text-[11px] font-medium text-stato-info-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro disabled:cursor-not-allowed disabled:opacity-60"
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
            <span className="min-w-0 break-all">
              {modalita === "email"
                ? emailInviabile
                  ? `A: ${ticket.email}`
                  : "Email non disponibile"
                : "Visibile solo agli operatori"}
            </span>
            <button
              type="button"
              onClick={() => setComposerEspanso(false)}
              title="Riduci la sezione di risposta"
              aria-label="Riduci la sezione di risposta"
              className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-full border border-stato-info-bordo bg-stato-info-bg px-2.5 py-1 text-[10px] font-semibold text-stato-info-testo shadow-sm transition hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro"
            >
              <ChevronDownIcon className="h-3 w-3 rotate-180" />
              Riduci
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain sm:flex-none sm:overflow-visible">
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
                  setTesto(
                    (t) => `${t}${t && !t.endsWith(" ") ? " " : ""}@${nome} `
                  )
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
            rows={6}
            placeholder={
              modalita === "email"
                ? "Scrivi la risposta al cliente..."
                : "Scrivi una nota interna..."
            }
            className="min-h-[160px] w-full resize-y border-0 bg-transparent p-4 text-xs text-inchiostro placeholder-caldo-testo focus:ring-0 sm:max-h-[60dvh] sm:text-sm"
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
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-crema-bordo/70 bg-white/40 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:pb-2.5">
          <span className="min-w-0 flex-1 text-[10px] text-caldo-testo">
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
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full bg-inchiostro px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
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
    );
  }

  return (
    <section className="min-w-0 overflow-hidden rounded-card border border-white/70 bg-white/80 shadow-glass ring-1 ring-white/50 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-crema-bordo/70 bg-white/30 px-4 py-3 sm:px-5 sm:py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-lime/25 text-lime-testo ring-1 ring-lime/40">
            <MessageIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold tracking-tight text-inchiostro">
              Conversazione
            </h2>
            <p className="tabular text-xs text-caldo-testo">
              {voci.length} {voci.length === 1 ? "messaggio" : "messaggi"} ·{" "}
              {emailLog.length} email inviate
            </p>
          </div>
        </div>
        <span className="hidden text-[11px] text-caldo-testo sm:inline">
          Solo il corpo dei messaggi, dal più recente
        </span>
      </div>

      {/* Risposta rapida sopra la conversazione: barra compatta di default,
          espandibile per messaggi più lunghi con oggetto, casella, allegati e
          nota interna. */}
      {mostraComposer && !isClosed && (
        <div
          id="email"
          className={`scroll-mt-28 ${
            composerEspanso
              ? "hidden border-b border-crema-bordo/70 bg-white/40 sm:block"
              : "border-b border-crema-bordo/70 bg-white/35"
          }`}
        >
          {!composerEspanso ? (
            <div className="p-3 sm:p-4">
              <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-caldo-testo">
                <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide text-lime-testo">
                  {modalita === "email" ? (
                    <MailIcon className="h-3 w-3" />
                  ) : (
                    <MessageIcon className="h-3 w-3" />
                  )}
                  {modalita === "email" ? "Risposta al cliente" : "Nota interna"}
                </span>
                <span className="min-w-0 truncate">
                  {modalita === "email"
                    ? emailInviabile
                      ? `A: ${ticket.email}`
                      : "Email non disponibile"
                    : "Visibile solo agli operatori"}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <textarea
                  value={testo}
                  onChange={(e) => setTesto(e.target.value)}
                  onPaste={(e) => {
                    if (incollaAllegati(e.clipboardData)) e.preventDefault();
                  }}
                  rows={1}
                  placeholder={
                    modalita === "email"
                      ? "Scrivi una risposta veloce al cliente..."
                      : "Scrivi una nota interna..."
                  }
                  aria-label={modalita === "email" ? "Risposta al cliente" : "Nota interna"}
                  className="max-h-[96px] min-h-[38px] min-w-0 flex-1 resize-none rounded-2xl border border-crema-bordo bg-white/85 px-3 py-2 text-xs text-inchiostro placeholder-caldo-testo transition focus:border-inchiostro focus:outline-none focus:ring-2 focus:ring-inchiostro/15 sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setComposerEspanso(true)}
                  title="Ingrandisci la sezione per scrivere un messaggio più lungo"
                  aria-label="Ingrandisci la sezione di risposta"
                  className="inline-flex h-[38px] shrink-0 cursor-pointer items-center gap-1 rounded-full border border-stato-info-bordo bg-stato-info-bg px-2.5 text-[10px] font-semibold text-stato-info-testo shadow-sm transition hover:border-stato-info-testo/35 hover:bg-stato-info-bordo/60 hover:text-inchiostro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro"
                >
                  <ChevronDownIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Ingrandisci</span>
                </button>
                <button
                  type="button"
                  onClick={() => void invia()}
                  disabled={
                    invio ||
                    (!testo.trim() && allegatiBozza.length === 0) ||
                    (modalita === "email" && !emailInviabile)
                  }
                  className="inline-flex h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-inchiostro px-3.5 text-xs font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro focus-visible:ring-offset-2"
                >
                  {invio ? (
                    <LoaderIcon className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <SendIcon className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">Invia</span>
                </button>
              </div>
              {erroreInvio && (
                <p role="alert" className="mt-2 text-[11px] font-medium text-stato-urgenza-testo">
                  {erroreInvio}
                </p>
              )}
            </div>
          ) : (
            renderComposerEspanso()
          )}
        </div>
      )}

      {/* Su mobile l'editor espanso e' un foglio a schermo intero montato in
          portal: dentro la card verrebbe ritagliato da overflow/backdrop-filter. */}
      {mostraComposer &&
        !isClosed &&
        composerEspanso &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[95] flex flex-col bg-white pt-[env(safe-area-inset-top)] sm:hidden">
            {renderComposerEspanso()}
          </div>,
          document.body
        )}

      {/* Thread */}
      <div className="min-w-0 space-y-3 p-3 sm:p-5">
        {voci.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-crema-contorno bg-white/40 p-5 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-lime/25 text-lime-testo">
              <MessageIcon className="h-5 w-5" />
            </span>
            <p className="text-sm text-caldo-testo">Nessun messaggio nella conversazione.</p>
          </div>
        ) : (
          <>
            {vociVisibili.map((v, idx) => {
              const giorno = etichettaGiorno(v.ms, v.data);
              const giornoPrecedente =
                idx > 0
                  ? etichettaGiorno(vociVisibili[idx - 1].ms, vociVisibili[idx - 1].data)
                  : "";
              const mostraGiorno = idx === 0 || giorno !== giornoPrecedente;
              return (
                <Fragment key={v.key}>
                  {mostraGiorno && (
                    <div className="flex items-center gap-3 py-1" role="separator">
                      <span className="h-px flex-1 bg-crema-bordo/70" />
                      <span className="rounded-full bg-white/70 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-caldo-testo ring-1 ring-white/70">
                        {giorno}
                      </span>
                      <span className="h-px flex-1 bg-crema-bordo/70" />
                    </div>
                  )}
                  {v.tipo === "email-uscita" ? (
                    TIPI_AUTOMATICI.has(v.log.tipo) ? (
                      <RigaEmailAutomatica voce={v} onApriEmail={onApriEmail} />
                    ) : (
                      <BollaEmailUscita voce={v} onApriEmail={onApriEmail} />
                    )
                  ) : (
                    <BollaMessaggio
                      voce={v}
                      originaleAperto={Boolean(mostraOriginale[v.key])}
                      onToggleOriginale={toggleOriginale}
                      onScaricaAllegato={(a) => void scaricaAllegato(a)}
                      scaricandoId={scaricandoId}
                    />
                  )}
                </Fragment>
              );
            })}

            {precedenti > 0 && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setLimite((n) => n + 20)}
                  className="cursor-pointer rounded-full border border-crema-contorno bg-white px-3 py-1.5 text-[11px] font-semibold text-inchiostro transition-colors duration-200 hover:bg-crema-scuro focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inchiostro"
                >
                  Carica messaggi precedenti ({precedenti})
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
