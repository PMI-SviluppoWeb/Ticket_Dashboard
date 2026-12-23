"use client";

import type { EmailLog, EmailTipo } from "@/lib/types";
import Modal from "@/components/ui/Modal";
import { MailIcon } from "@/components/icons";

const ETICHETTA_TIPO: Record<EmailTipo, string> = {
  nuovo_ticket: "Autorisposta nuovo ticket",
  assegnazione: "Presa in carico",
  nuova_nota: "Aggiornamento ticket",
  risoluzione: "Risoluzione",
  riapertura: "Riapertura",
  chiusura: "Chiusura",
  manuale: "Email manuale",
};

const RE_DATA_IT = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(\d{1,2}):(\d{2}))?/;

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

interface Props {
  email: EmailLog | null;
  onClose: () => void;
}

// Anteprima completa di una email inviata dal ticket. Il corpo e' HTML
// generato dai template dell'app: viene mostrato in un iframe sandboxato
// (senza script ne' stessa origine) per non iniettare nulla nella pagina.
export default function EmailInviataModal({ email, onClose }: Props) {
  const errore = email?.stato === "errore";

  return (
    <Modal
      open={Boolean(email)}
      onClose={onClose}
      title="Email inviata"
      eyebrow={email ? (ETICHETTA_TIPO[email.tipo] ?? email.tipo) : undefined}
      icon={<MailIcon className="h-5 w-5" />}
      size="lg"
    >
      {email && (
        <div className="space-y-4 text-sm">
          <div
            className={`flex flex-wrap items-center gap-2 rounded-control border px-3 py-2 text-xs font-medium ${
              errore
                ? "border-stato-urgenza-bordo bg-stato-urgenza-bg text-stato-urgenza-testo"
                : "border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo"
            }`}
          >
            <span className="font-semibold">
              {errore ? "Invio non riuscito" : "Email inviata"}
            </span>
            <span className="tabular ml-auto opacity-75">
              {mostraData(email.data_creazione)}
            </span>
          </div>

          {errore && email.errore && (
            <p className="rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg px-3 py-2 text-xs font-medium text-stato-urgenza-testo">
              {email.errore}
            </p>
          )}

          <dl className="grid grid-cols-1 gap-x-4 gap-y-2 rounded-control border border-crema-contorno bg-white/70 p-3 text-xs sm:grid-cols-[92px_1fr]">
            <dt className="text-caldo-testo">Tipo</dt>
            <dd className="font-medium text-inchiostro">
              {ETICHETTA_TIPO[email.tipo] ?? email.tipo}
            </dd>
            <dt className="text-caldo-testo">A</dt>
            <dd className="break-all font-medium text-inchiostro">{email.destinatario}</dd>
            <dt className="text-caldo-testo">Oggetto</dt>
            <dd className="break-words font-medium text-inchiostro">{email.oggetto}</dd>
            <dt className="text-caldo-testo">Data</dt>
            <dd className="tabular font-medium text-inchiostro">
              {mostraData(email.data_creazione)}
            </dd>
          </dl>

          {email.corpo ? (
            <div className="overflow-hidden rounded-control border border-crema-contorno bg-white">
              <iframe
                title={`Anteprima email: ${email.oggetto}`}
                srcDoc={email.corpo}
                sandbox=""
                referrerPolicy="no-referrer"
                className="h-[55dvh] min-h-[340px] w-full border-0 bg-white"
              />
            </div>
          ) : (
            <p className="rounded-control border border-dashed border-crema-contorno p-4 text-center text-xs text-caldo-testo">
              Corpo dell&apos;email non disponibile.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
