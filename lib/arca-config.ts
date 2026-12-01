import "server-only";
import type { StatoArcaRapportino } from "./types";

// ===========================================================================
// Configurazione dell'integrazione ArcaWeb per la creazione dei rapportini
// (BIZ CreateDocEng, documento V05).
//
// Le credenziali vivono SOLO nell'ambiente del server: questo modulo non deve
// essere importato da un Client Component. `arcaConfigurato()` espone solo un
// booleano; la password non esce mai da qui.
//
// CreateDocEng usa HTTP Basic (utente web ArcaWeb), NON la API key OData usata
// dalla sync clienti. Sono due autenticazioni diverse.
//
// NB: le env sono lette con accesso diretto `process.env.NOME` (non con una
// variabile) cosi' lo script docs:riferimenti le vede e le elenca.
// ===========================================================================

export type ArcaAutoMode = "confirm" | "off";

export interface ArcaConfig {
  baseUrl: string;
  user: string;
  password: string;
  createDocPath: string;
  cdDo: string;
  articolo: string;
  prezzo: number | null;
  timeoutMs: number;
  retries: number;
}

function testo(valore: string | undefined): string {
  return (valore ?? "").trim();
}

function numero(
  valore: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const n = Number.parseInt(testo(valore), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// Base dell'installazione ArcaWeb, senza `/api` finale. Se non e' impostata
// esplicitamente si prova a ricavarla da ARCA_API_BASE_URL (la sync clienti
// usa .../PMISOFTWARE/api; CreateDocEng sta su .../PMISOFTWARE).
export function arcaBaseUrl(): string {
  const esplicito = testo(process.env.ARCA_WEB_BASE_URL);
  const grezzo = esplicito || testo(process.env.ARCA_API_BASE_URL);
  return grezzo.replace(/\/+$/, "").replace(/\/api$/i, "");
}

export function arcaConfig(): ArcaConfig {
  const prezzoRaw = Number.parseFloat(testo(process.env.ARCA_RAPPORTINO_PREZZO));
  return {
    baseUrl: arcaBaseUrl(),
    user: testo(process.env.ARCA_WEB_USER),
    password: testo(process.env.ARCA_WEB_PASSWORD),
    createDocPath:
      testo(process.env.ARCA_WEB_CREATE_DOC_PATH) ||
      "/factory/api_internal/dotes/CreateDocuments",
    cdDo: testo(process.env.ARCA_RAPPORTINO_CD_DO) || "V05",
    articolo: testo(process.env.ARCA_RAPPORTINO_ARTICOLO) || "INT",
    prezzo: Number.isFinite(prezzoRaw) && prezzoRaw > 0 ? prezzoRaw : null,
    timeoutMs: numero(process.env.ARCA_WEB_TIMEOUT_MS, 30_000, 2_000, 60_000),
    retries: numero(process.env.ARCA_WEB_RETRIES, 2, 0, 3),
  };
}

export function arcaConfigurato(): boolean {
  const cfg = arcaConfig();
  return !!(cfg.baseUrl && cfg.user && cfg.password);
}

export function statoArcaIniziale(): StatoArcaRapportino {
  return arcaConfigurato() ? "da_inviare" : "da_configurare";
}

// Il flusso concordato invia alla conferma del rapportino. `off` disabilita
// l'invio automatico e lascia solo il pulsante manuale.
export function arcaAutoMode(): ArcaAutoMode {
  return testo(process.env.ARCA_RAPPORTINI_AUTO).toLowerCase() === "off"
    ? "off"
    : "confirm";
}
