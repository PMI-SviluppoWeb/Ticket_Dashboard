"use client";

import Link from "next/link";
import type { Cliente, Ticket } from "@/lib/types";
import Modal from "@/components/ui/Modal";
import { ArrowRightIcon, FolderIcon } from "@/components/icons";

type StatoArcaCliente = "carica" | "collegato" | "locale" | "non_collegato";

export interface InfoClienteModalProps {
  open: boolean;
  onClose: () => void;
  ticket: Ticket;
  contatto: string;
  telefono: string;
  email: string;
  onContatto: (v: string) => void;
  onTelefono: (v: string) => void;
  onEmail: (v: string) => void;
  saving: boolean;
  saved: boolean;
  emailInviabile: boolean;
  statoArcaCliente: StatoArcaCliente;
  schedaCliente: Cliente | null;
  schedaStato: "carica" | "ok" | "assente";
  onSalvaContatti: () => void;
  onCollegaAnagrafica: () => void;
}

function iniziali(nome: string): string {
  return nome
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "?";
}

const CLASSE_CAMPO =
  "mt-1 w-full rounded-control border border-crema-contorno bg-white px-3 py-2 text-xs font-medium text-inchiostro placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro";

export default function InfoClienteModal({
  open,
  onClose,
  ticket,
  contatto,
  telefono,
  email,
  onContatto,
  onTelefono,
  onEmail,
  saving,
  saved,
  emailInviabile,
  statoArcaCliente,
  schedaCliente,
  schedaStato,
  onSalvaContatti,
  onCollegaAnagrafica,
}: InfoClienteModalProps) {
  const datiErp: Array<{ k: string; v: string | null | undefined }> = schedaCliente
    ? [
        { k: "Ragione sociale", v: schedaCliente.ragione_sociale },
        { k: "Codice Arca", v: schedaCliente.arca_cd_cf },
        { k: "Referente", v: schedaCliente.nome_contatto },
        { k: "Email", v: schedaCliente.email },
        { k: "Telefono", v: schedaCliente.telefono },
        { k: "Indirizzo", v: schedaCliente.indirizzo },
        {
          k: "Città",
          v: [schedaCliente.citta, schedaCliente.provincia, schedaCliente.cap]
            .filter(Boolean)
            .join(" "),
        },
        { k: "P. IVA", v: schedaCliente.partita_iva },
        { k: "Note", v: schedaCliente.note },
      ]
    : [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Info Cliente"
      eyebrow={ticket.numero}
      icon={<FolderIcon className="h-5 w-5" />}
      size="md"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full border border-crema-contorno bg-white px-4 py-2 text-xs font-semibold text-caldo-testo transition-colors duration-200 hover:bg-crema-scuro hover:text-inchiostro"
          >
            Chiudi
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-stato-info-bg text-sm font-bold text-stato-info-testo">
            {iniziali(ticket.cliente)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-semibold leading-tight tracking-tight text-inchiostro">
              {ticket.cliente}
            </p>
            <p className="truncate text-xs text-caldo-testo">
              {ticket.contatto || "Referente non specificato"}
            </p>
          </div>
        </div>

        <div
          className={`rounded-control border p-3 text-[11px] leading-relaxed ${
            statoArcaCliente === "collegato"
              ? "border-stato-ok-bordo bg-stato-ok-bg text-stato-ok-testo"
              : statoArcaCliente === "carica"
                ? "border-crema-contorno bg-crema-scuro text-caldo-testo"
                : "border-stato-attesa-bordo bg-stato-attesa-bg/70 text-stato-attesa-testo"
          }`}
        >
          {statoArcaCliente === "carica" ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-crema-contorno border-t-inchiostro" />
              Verifico collegamento Arca...
            </span>
          ) : statoArcaCliente === "collegato" && schedaCliente ? (
            <p>
              <strong>Collegato ad Arca:</strong> {schedaCliente.ragione_sociale}{" "}
              <span className="tabular font-semibold">({schedaCliente.arca_cd_cf})</span>
            </p>
          ) : statoArcaCliente === "locale" && schedaCliente ? (
            <p>
              <strong>Cliente locale:</strong> {schedaCliente.ragione_sociale} — non presente
              nell&apos;anagrafica Arca.
            </p>
          ) : (
            <p>
              <strong>Non collegato ad un&apos;anagrafica Arca.</strong> Collega il ticket
              scegliendo un&apos;anagrafica esistente.
            </p>
          )}
          {statoArcaCliente !== "carica" && (
            <button
              type="button"
              onClick={onCollegaAnagrafica}
              className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-full border border-current/40 bg-white/70 px-2.5 py-1 text-[10px] font-semibold text-inchiostro transition hover:bg-white"
            >
              {statoArcaCliente === "collegato"
                ? "Cambia anagrafica"
                : "Collega ad anagrafica Arca"}
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-caldo-testo sm:col-span-2">
            Referente
            <input
              value={contatto}
              onChange={(e) => onContatto(e.target.value)}
              placeholder="Nome del referente"
              className={`${CLASSE_CAMPO} normal-case tracking-normal`}
            />
          </label>
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => onEmail(e.target.value)}
              placeholder="nome@cliente.it"
              className={`${CLASSE_CAMPO} normal-case tracking-normal`}
            />
          </label>
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-caldo-testo">
            Telefono
            <input
              type="tel"
              value={telefono}
              onChange={(e) => onTelefono(e.target.value)}
              placeholder="+39 000 0000000"
              className={`${CLASSE_CAMPO} tabular normal-case tracking-normal`}
            />
          </label>
        </div>

        {!emailInviabile && (
          <p className="text-[11px] leading-relaxed text-stato-attesa-testo">
            Nessun indirizzo email: aggiungilo per poter rispondere al cliente dalla pagina
            ticket.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSalvaContatti}
            disabled={saving}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-control bg-inchiostro px-4 py-2 text-xs font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Salvataggio..." : saved ? "Salvato!" : "Salva contatti"}
          </button>
          {schedaCliente && (
            <Link
              href={`/clienti/${schedaCliente.id}`}
              onClick={onClose}
              className="inline-flex items-center justify-center gap-2 rounded-control border border-crema-contorno bg-white px-4 py-2 text-xs font-semibold text-inchiostro transition-colors duration-200 hover:bg-crema-scuro"
            >
              Apri scheda cliente
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        <details className="rounded-control border border-crema-contorno bg-white" open>
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[11px] font-semibold text-caldo-testo [&::-webkit-details-marker]:hidden">
            <FolderIcon className="h-3.5 w-3.5" />
            Dati ERP
            {schedaStato === "carica" && (
              <span className="ml-auto h-3 w-3 animate-spin rounded-full border-2 border-crema-contorno border-t-inchiostro" />
            )}
            {schedaStato === "assente" && (
              <span className="ml-auto text-[10px] font-normal">non disponibili</span>
            )}
          </summary>
          <div className="space-y-1.5 border-t border-crema-bordo px-3 py-2.5">
            {schedaStato === "ok" && schedaCliente ? (
              <>
                {datiErp.map(({ k, v }) =>
                  v ? (
                    <div
                      key={k}
                      className="flex justify-between gap-3 border-b border-crema-bordo py-1 last:border-0"
                    >
                      <span className="shrink-0 text-caldo-testo">{k}</span>
                      <span className="break-all text-right font-medium text-inchiostro">
                        {v}
                      </span>
                    </div>
                  ) : null
                )}
                <p className="pt-1 text-[10px] italic text-caldo-testo">
                  {schedaCliente.arca_cd_cf
                    ? "Anagrafica aggiornata dall'ERP: le modifiche si fanno lì."
                    : "Cliente locale: non ancora presente in Arca."}
                </p>
              </>
            ) : (
              <p className="text-[11px] text-caldo-testo">
                {schedaStato === "carica"
                  ? "Verifico collegamento Arca..."
                  : "Nessuna anagrafica collegata: usa «Collega ad anagrafica Arca»."}
              </p>
            )}
          </div>
        </details>
      </div>
    </Modal>
  );
}
