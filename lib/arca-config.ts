import "server-only";
import type { StatoArcaRapportino } from "./types";

// ===========================================================================
// Configurazione dell'integrazione Arca per i rapportini (documento V05).
//
// La creazione avviene tramite la **API pubblica Arca** (header X-Api-Key):
// niente utente web ne' sessione. Servono solo ARCA_API_BASE_URL e
// ARCA_API_KEY. Le vecchie env ARCA_WEB_* non sono piu' necessarie.
//
// Le credenziali vivono SOLO nell'ambiente del server: questo modulo non deve
// essere importato da un Client Component. `arcaConfigurato()` espone solo un
// booleano; la chiave non esce mai da qui.
//
// NB: le env sono lette con accesso diretto `process.env.NOME` (non con una
// variabile) cosi' lo script docs:riferimenti le vede e le elenca.
// ===========================================================================

export type ArcaAutoMode = "confirm" | "off";

export interface ArcaConfig {
  apiBaseUrl: string;
  apiKey: string;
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

// Base dell'installazione ArcaWeb, senza `/api` finale. Usata solo come
// fallback se manca ARCA_API_BASE_URL.
export function arcaBaseUrl(): string {
  const esplicito = testo(process.env.ARCA_WEB_BASE_URL);
  const grezzo = esplicito || testo(process.env.ARCA_API_BASE_URL);
  return grezzo.replace(/\/+$/, "").replace(/\/api$/i, "");
}

export function arcaApiBaseUrl(): string {
  const esplicito = testo(process.env.ARCA_API_BASE_URL);
  if (esplicito) return esplicito.replace(/\/+$/, "");
  const base = arcaBaseUrl();
  return base ? `${base}/api` : "";
}

export function arcaConfig(): ArcaConfig {
  const prezzoRaw = Number.parseFloat(testo(process.env.ARCA_RAPPORTINO_PREZZO));
  return {
    apiBaseUrl: arcaApiBaseUrl(),
    apiKey: testo(process.env.ARCA_API_KEY),
    cdDo: testo(process.env.ARCA_RAPPORTINO_CD_DO) || "V05",
    articolo: testo(process.env.ARCA_RAPPORTINO_ARTICOLO) || "INT",
    prezzo: Number.isFinite(prezzoRaw) && prezzoRaw > 0 ? prezzoRaw : null,
    timeoutMs: numero(process.env.ARCA_WEB_TIMEOUT_MS, 30_000, 2_000, 60_000),
    retries: numero(process.env.ARCA_WEB_RETRIES, 2, 0, 3),
  };
}

export function arcaConfigurato(): boolean {
  const cfg = arcaConfig();
  return !!(cfg.apiBaseUrl && cfg.apiKey);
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
