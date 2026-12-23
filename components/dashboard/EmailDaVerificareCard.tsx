"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import InboxDettaglio, {
  type AzioneInbox,
  type DettaglioInbox,
  type RigaInboxDettaglio,
} from "@/components/InboxDettaglio";
import SectionBar from "@/components/SectionBar";
import Pannello from "./Pannello";
import { ArrowRightIcon, CheckCircleIcon, LoaderIcon, MailIcon } from "@/components/icons";

type InboxRiga = RigaInboxDettaglio;

interface EmailDaVerificareCardProps {
  refreshKey?: number;
  className?: string;
}

function inizialiMittente(r: InboxRiga): string {
  const fonte = (r.from_nome || r.from_email || "?").trim();
  const parti = fonte.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  return parti.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

// Email in coda di triage: clic su "Verifica" apre lo stesso dettaglio della
// Posta in arrivo con i comandi crea ticket / aggancia / ignora.
export default function EmailDaVerificareCard({
  refreshKey = 0,
  className = "",
}: EmailDaVerificareCardProps) {
  const [righe, setRighe] = useState<InboxRiga[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");

  const [rigaSelezionata, setRigaSelezionata] = useState<InboxRiga | null>(null);
  const [dettaglio, setDettaglio] = useState<DettaglioInbox | null>(null);
  const [caricandoDettaglio, setCaricandoDettaglio] = useState(false);
  const [erroreDettaglio, setErroreDettaglio] = useState("");
  const [busy, setBusy] = useState(false);

  const carica = useCallback(async () => {
    setErrore("");
    try {
      const res = await fetch("/api/inbox?stato=da_verificare&limit=3", {
        cache: "no-store",
      });
      const data = (await res.json()) as { inbox?: InboxRiga[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Errore nel caricamento delle email.");
      setRighe(data.inbox ?? []);
    } catch (err) {
      setErrore(err instanceof Error ? err.message : "Errore nel caricamento delle email.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carica();
  }, [carica, refreshKey]);

  const apriDettaglio = useCallback(async (r: InboxRiga) => {
    setRigaSelezionata(r);
    setDettaglio(null);
    setErroreDettaglio("");
    setCaricandoDettaglio(true);
    try {
      const res = await fetch(`/api/inbox/${encodeURIComponent(r.id)}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { email?: DettaglioInbox; error?: string };
      if (!res.ok || !data.email) {
        throw new Error(data.error ?? "Errore nel caricamento dell'email.");
      }
      setDettaglio(data.email);
      setRigaSelezionata(data.email);
    } catch (err) {
      setErroreDettaglio(
        err instanceof Error ? err.message : "Errore nel caricamento dell'email."
      );
    } finally {
      setCaricandoDettaglio(false);
    }
  }, []);

  const eseguiAzione = useCallback(
    async (azione: AzioneInbox, ticketId?: string): Promise<boolean> => {
      if (!rigaSelezionata) return false;
      setBusy(true);
      setErroreDettaglio("");
      try {
        const res = await fetch(
          `/api/inbox/${encodeURIComponent(rigaSelezionata.id)}/azione`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ azione, ticketId }),
          }
        );
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Operazione non riuscita.");
        setRigaSelezionata(null);
        setDettaglio(null);
        await carica();
        return true;
      } catch (err) {
        setErroreDettaglio(
          err instanceof Error ? err.message : "Operazione non riuscita."
        );
        return false;
      } finally {
        setBusy(false);
      }
    },
    [carica, rigaSelezionata]
  );

  return (
    <>
      <section id="email-da-verificare" className="scroll-mt-28">
        <Pannello ariaLabel="Email da verificare" className={className}>
          <SectionBar
            titolo="Email da verificare"
            icona={MailIcon}
            conteggio={loading ? undefined : righe.length}
          >
            <Link
              href="/inbox?stato=da_verificare"
              className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/75 px-2.5 py-1 text-[11px] font-semibold text-caldo-testo shadow-sm transition hover:bg-white hover:text-inchiostro"
            >
              Apri inbox
              <ArrowRightIcon className="h-3 w-3" />
            </Link>
          </SectionBar>

          <div className="max-h-[32dvh] overflow-y-auto p-2">
            {errore && (
              <p
                role="alert"
                className="mx-1 mb-2 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo"
              >
                {errore}
              </p>
            )}
            {loading && righe.length === 0 ? (
              <div className="space-y-1.5 p-1.5">
                {Array.from({ length: 2 }).map((_, i) => (
                  <div key={i} className="animate-pulse rounded-2xl p-2">
                    <div className="h-3 w-1/2 rounded-full bg-crema-scuro" />
                    <div className="mt-1.5 h-2.5 w-3/4 rounded-full bg-crema-scuro" />
                  </div>
                ))}
              </div>
            ) : righe.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-6 text-center">
                <CheckCircleIcon className="h-6 w-6 text-stato-ok-testo" />
                <p className="text-sm font-medium text-inchiostro">Nessuna email da verificare</p>
                <p className="text-xs text-caldo-testo">La coda di triage è vuota.</p>
              </div>
            ) : (
              <ul className="space-y-1">
                {righe.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => void apriDettaglio(r)}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-transparent px-2.5 py-2.5 text-left transition hover:border-white/70 hover:bg-white/75"
                    >
                      <span
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stato-attesa-bg text-[10px] font-bold text-stato-attesa-testo ring-1 ring-stato-attesa-bordo"
                        aria-hidden="true"
                      >
                        {inizialiMittente(r)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-inchiostro">
                          {r.from_email}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-caldo-testo">
                          {r.subject}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full border border-stato-info-bordo bg-stato-info-bg px-2.5 py-1 text-[10px] font-semibold text-stato-info-testo">
                        Verifica
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {loading && righe.length > 0 && (
              <span className="flex items-center justify-center gap-1.5 py-1 text-[10px] text-caldo-testo">
                <LoaderIcon className="h-3 w-3 animate-spin" />
                Aggiornamento…
              </span>
            )}
          </div>
        </Pannello>
      </section>

      {rigaSelezionata && (
        <InboxDettaglio
          riga={rigaSelezionata}
          dettaglio={dettaglio}
          caricando={caricandoDettaglio}
          errore={erroreDettaglio}
          busy={busy}
          onClose={() => {
            if (busy) return;
            setRigaSelezionata(null);
            setDettaglio(null);
          }}
          onAzione={eseguiAzione}
        />
      )}
    </>
  );
}
