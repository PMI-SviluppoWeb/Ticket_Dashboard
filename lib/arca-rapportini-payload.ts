import { chiaveGiornoRoma } from "./tempo";
import type { Rapportino } from "./types";

// ===========================================================================
// Costruzione del payload CreateDocEng e lettura della risposta Arca.
//
// Funzioni PURE: nessun accesso a env, DB o rete. Cosi' si possono testare
// senza credenziali e senza toccare Arca.
//
// Contratto (nota Obsidian `Arca Web/Rapportino - Creazione via API.md`):
//   POST /factory/api_internal/dotes/CreateDocuments
//   { newdocs: [{ cd_do, cd_cf, datadoc, notepiede, set_dorig: [...] }] }
//   risposta: [{ id_dotesnew, errorCount, errorList, data: { numerodoc, ... } }]
//
// Non si passano numerazione, totali, esercizio o flag: li calcola Arca.
// ===========================================================================

export interface ArcaRiga {
  cd_ar?: string;
  descrizione?: string;
  qta: number;
  prezzounitariov?: number;
  noteriga?: string;
}

export interface ArcaDocumento {
  cd_do: string;
  cd_cf: string;
  datadoc: string;
  notepiede?: string;
  set_dorig: ArcaRiga[];
}

export interface ArcaPayloadOptions {
  cdDo: string;
  articolo: string;
  prezzo?: number | null;
}

export type EsitoPayload =
  | { ok: true; documento: ArcaDocumento }
  | { ok: false; errore: string };

export interface ArcaRisposta {
  ok: boolean;
  idDotes?: string;
  numeroDoc?: string;
  esercizio?: string;
  errorCount: number;
  errori: string[];
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function arrotondaOre(minuti: number): number {
  return Math.round((minuti / 60) * 100) / 100;
}

function tronca(testo: string, max: number): string {
  const pulito = testo.replace(/\s+/g, " ").trim();
  return pulito.length > max ? `${pulito.slice(0, max - 1).trimEnd()}…` : pulito;
}

// La data di chiusura del ticket e' una stringa it-IT ("24/11/2026, 16:50").
// Arca vuole ISO senza fuso, con la data del documento: si usa la sola data
// (mezzanotte) per evitare scivolamenti di giorno.
export function dataDocumentoArca(r: Rapportino): string {
  const chiusura = (r.data_chiusura ?? "").trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(chiusura);
  if (m) {
    return `${m[3]}-${pad2(Number(m[2]))}-${pad2(Number(m[1]))}T00:00:00`;
  }
  const iso = (r.data_creazione ?? "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return `${iso}T00:00:00`;
  return `${chiaveGiornoRoma(new Date())}T00:00:00`;
}

export function notePiedeArca(r: Rapportino): string {
  const righe = [`${r.numero} · Ticket ${r.ticket_numero}`];
  const testo = r.note_aggiuntive?.trim() || r.attivita?.trim() || r.sommario?.trim() || "";
  if (testo) righe.push(testo);
  return tronca(righe.join(" — "), 1000);
}

function rigaOre(
  minuti: number,
  articolo: string,
  prezzo: number | null,
  noteriga: string
): ArcaRiga {
  return {
    cd_ar: articolo,
    qta: arrotondaOre(minuti),
    noteriga: tronca(noteriga, 100),
    ...(prezzo && prezzo > 0
      ? { prezzounitariov: Math.round(prezzo * 100) / 100 }
      : {}),
  };
}

export function costruisciPayloadArca(
  r: Rapportino,
  opts: ArcaPayloadOptions
): EsitoPayload {
  const cdCf = (r.arca_cd_cf ?? "").trim();
  if (!cdCf) {
    return {
      ok: false,
      errore:
        "Cliente senza codice Arca (cd_cf). Risincronizza le anagrafiche clienti e riprova.",
    };
  }

  const totale = Math.max(0, Math.round(Number(r.minuti_totali) || 0));
  if (totale <= 0) {
    return { ok: false, errore: "Il rapportino non ha ore da inviare ad Arca." };
  }

  const articolo = (opts.articolo || "INT").trim() || "INT";
  const prezzo = opts.prezzo && opts.prezzo > 0 ? opts.prezzo : null;
  const voci = (r.voci ?? []).filter((v) => Number(v.minuti) > 0);
  const sommaVoci = voci.reduce((acc, v) => acc + Number(v.minuti), 0);

  let righe: ArcaRiga[];
  if (voci.length > 0 && Math.abs(sommaVoci - totale) <= 1) {
    // Dettaglio per operatore: e' il caso normale.
    righe = voci.map((v) =>
      rigaOre(
        Number(v.minuti),
        articolo,
        prezzo,
        `Intervento - ${v.operatore || "Operatore"}`
      )
    );
  } else {
    // Il totale corretto dall'operatore non coincide con la somma delle voci
    // (o non ci sono voci): una sola riga con il totale, per non creare un
    // documento Arca che non quadra con il rapportino.
    const operatori = voci.map((v) => v.operatore).filter(Boolean).join(", ");
    righe = [
      rigaOre(
        totale,
        articolo,
        prezzo,
        operatori ? `Intervento (${operatori})` : "Intervento"
      ),
    ];
  }

  righe = righe.filter((r) => r.qta > 0);
  if (righe.length === 0) {
    return { ok: false, errore: "Nessuna riga valida da inviare ad Arca." };
  }

  return {
    ok: true,
    documento: {
      cd_do: opts.cdDo || "V05",
      cd_cf: cdCf,
      datadoc: dataDocumentoArca(r),
      notepiede: notePiedeArca(r),
      set_dorig: righe,
    },
  };
}

function primoDocumento(json: unknown): Record<string, unknown> | null {
  if (Array.isArray(json)) {
    const primo = json[0];
    return primo && typeof primo === "object"
      ? (primo as Record<string, unknown>)
      : null;
  }
  if (json && typeof json === "object") {
    const obj = json as Record<string, unknown>;
    for (const chiave of ["newdocs", "value", "data"]) {
      const lista = obj[chiave];
      if (Array.isArray(lista)) {
        const primo = lista[0];
        return primo && typeof primo === "object"
          ? (primo as Record<string, unknown>)
          : null;
      }
    }
    if ("id_dotesnew" in obj || "errorCount" in obj) return obj;
  }
  return null;
}

export function interpretaRispostaArca(json: unknown): ArcaRisposta {
  const doc = primoDocumento(json);
  if (!doc) {
    return {
      ok: false,
      errorCount: 1,
      errori: ["Risposta Arca non riconosciuta."],
    };
  }

  const errorList = Array.isArray(doc.errorList) ? doc.errorList : [];
  const errori = errorList.map((e) =>
    typeof e === "string" ? e : JSON.stringify(e)
  );

  const countRaw = Number(doc.errorCount ?? errori.length);
  const errorCount = Number.isFinite(countRaw) ? countRaw : errori.length;

  const data =
    doc.data && typeof doc.data === "object"
      ? (doc.data as Record<string, unknown>)
      : {};
  const idRaw = doc.id_dotesnew;
  const idDotes =
    idRaw !== null && idRaw !== undefined && String(idRaw).trim() !== ""
      ? String(idRaw).trim()
      : undefined;
  const numeroDoc =
    data.numerodoc !== null && data.numerodoc !== undefined
      ? String(data.numerodoc).trim()
      : undefined;
  const esercizio =
    data.esanno !== null && data.esanno !== undefined
      ? String(data.esanno).trim()
      : data.cd_mgesercizio !== null && data.cd_mgesercizio !== undefined
        ? String(data.cd_mgesercizio).trim()
        : undefined;

  if (errorCount === 0 && !idDotes) {
    return {
      ok: false,
      errorCount: 1,
      errori: ["Arca non ha restituito id_dotesnew."],
      numeroDoc,
      esercizio,
    };
  }

  return {
    ok: errorCount === 0 && !!idDotes,
    idDotes,
    numeroDoc,
    esercizio,
    errorCount,
    errori,
  };
}

export function messaggioErroriArca(r: ArcaRisposta): string {
  const testo = r.errori.filter(Boolean).join("; ");
  return tronca(testo || `Arca ha restituito errorCount=${r.errorCount}.`, 2000);
}
