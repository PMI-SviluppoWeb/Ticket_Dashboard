import type { Priorita } from "./types";
import { aggiungiGiorniChiave, chiaveGiornoRoma, romaWallMs } from "./tempo";

// ===========================================================================
// SLA: obiettivi in MINUTI LAVORATIVI, calcolati sull'orario d'ufficio.
//
// Modulo puro (niente DB) cosi' i conti sono testabili: un errore qui sposta
// le scadenze di ore o di giorni. L'orario d'ufficio e' sempre nell'ora di
// Roma (Europe/Rome), indipendentemente dal fuso del processo: in produzione
// il container gira in UTC, quindi usare i getter locali di Date sposterebbe
// l'inizio/fine ufficio di 1-2 ore.
// ===========================================================================

export interface ObiettivoSla {
  presaMinuti: number;
  risoluzioneMinuti: number;
}

export interface OrarioUfficio {
  // 0 = domenica, 1 = lunedi ... 6 = sabato.
  giorni: number[];
  inizio: string; // "09:00"
  fine: string; // "18:00"
  pausa?: { inizio: string; fine: string } | null;
}

export interface ConfigSla {
  priorita: Record<Priorita, ObiettivoSla>;
  orario: OrarioUfficio;
  // Festivi in formato YYYY-MM-DD.
  festivi: string[];
}

export const CONFIG_SLA_DEFAULT: ConfigSla = {
  priorita: {
    ALTA: { presaMinuti: 60, risoluzioneMinuti: 480 },
    MEDIA: { presaMinuti: 240, risoluzioneMinuti: 1440 },
    BASSA: { presaMinuti: 480, risoluzioneMinuti: 2880 },
  },
  orario: {
    giorni: [1, 2, 3, 4, 5],
    inizio: "09:00",
    fine: "18:00",
    pausa: { inizio: "13:00", fine: "14:00" },
  },
  festivi: [],
};

// Normalizza una configurazione SLA letta dal DB: completa i campi mancanti
// con i default e scarta valori non validi. Pura (niente DB) perché la usa
// anche il worker di escalation, che non può importare lib/db.ts.
export function normalizzaConfigSla(raw: unknown): ConfigSla {
  if (!raw || typeof raw !== "object") return CONFIG_SLA_DEFAULT;
  const r = raw as Partial<ConfigSla>;
  const priorita: Record<Priorita, ObiettivoSla> = {
    ALTA: { ...CONFIG_SLA_DEFAULT.priorita.ALTA, ...(r.priorita?.ALTA ?? {}) },
    MEDIA: { ...CONFIG_SLA_DEFAULT.priorita.MEDIA, ...(r.priorita?.MEDIA ?? {}) },
    BASSA: { ...CONFIG_SLA_DEFAULT.priorita.BASSA, ...(r.priorita?.BASSA ?? {}) },
  };
  return {
    priorita,
    orario: {
      giorni:
        Array.isArray(r.orario?.giorni) && r.orario!.giorni.length > 0
          ? r.orario!.giorni.filter((g) => Number.isInteger(g) && g >= 0 && g <= 6)
          : CONFIG_SLA_DEFAULT.orario.giorni,
      inizio:
        typeof r.orario?.inizio === "string"
          ? r.orario.inizio
          : CONFIG_SLA_DEFAULT.orario.inizio,
      fine:
        typeof r.orario?.fine === "string"
          ? r.orario.fine
          : CONFIG_SLA_DEFAULT.orario.fine,
      pausa:
        r.orario?.pausa === null
          ? null
          : {
              inizio: r.orario?.pausa?.inizio ?? CONFIG_SLA_DEFAULT.orario.pausa!.inizio,
              fine: r.orario?.pausa?.fine ?? CONFIG_SLA_DEFAULT.orario.pausa!.fine,
            },
    },
    festivi: Array.isArray(r.festivi)
      ? r.festivi.filter(
          (d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)
        )
      : [],
  };
}

function minutiDaHHMM(valore: string): number {
  const [h, m] = valore.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, h * 60 + Math.min(59, Math.max(0, m)));
}

function partiChiave(chiave: string): { anno: number; mese: number; giorno: number } {
  const [anno, mese, giorno] = chiave.split("-").map(Number);
  return { anno, mese, giorno };
}

// Istante UTC di un orario di ufficio ("HH:mm") in un giorno di Roma.
function orarioRomaMs(chiave: string, hhmm: string): number {
  const { anno, mese, giorno } = partiChiave(chiave);
  const minuti = minutiDaHHMM(hhmm);
  return romaWallMs(anno, mese, giorno, Math.floor(minuti / 60), minuti % 60);
}

function isGiornoLavorativo(chiave: string, cfg: ConfigSla): boolean {
  const { anno, mese, giorno } = partiChiave(chiave);
  const dow = new Date(Date.UTC(anno, mese - 1, giorno)).getUTCDay();
  if (!cfg.orario.giorni.includes(dow)) return false;
  return !cfg.festivi.includes(chiave);
}

// Segmenti lavorativi di un giorno, in epoch ms. I limiti sono calcolati
// come ora di parete a Roma (non somma di minuti alla mezzanotte UTC): cosi'
// anche nei giorni di cambio dell'ora l'ufficio resta 09:00-18:00 locali.
function segmentiGiorno(chiave: string, cfg: ConfigSla): Array<[number, number]> {
  const inizio = orarioRomaMs(chiave, cfg.orario.inizio);
  const fine = orarioRomaMs(chiave, cfg.orario.fine);
  if (fine <= inizio) return [];

  const pausa = cfg.orario.pausa;
  if (!pausa) return [[inizio, fine]];

  const pInizio = orarioRomaMs(chiave, pausa.inizio);
  const pFine = orarioRomaMs(chiave, pausa.fine);
  const segmenti: Array<[number, number]> = [];
  if (pInizio > inizio) segmenti.push([inizio, Math.min(pInizio, fine)]);
  if (pFine < fine) segmenti.push([Math.max(pFine, inizio), fine]);
  return segmenti.filter(([a, b]) => b > a);
}

// Minuti lavorativi tra due istanti (epoch ms). 0 se fine <= inizio.
export function minutiLavorativiTra(
  inizioMs: number,
  fineMs: number,
  cfg: ConfigSla
): number {
  if (!Number.isFinite(inizioMs) || !Number.isFinite(fineMs) || fineMs <= inizioMs) {
    return 0;
  }
  let totale = 0;
  let chiave = chiaveGiornoRoma(new Date(inizioMs));
  const ultimaChiave = chiaveGiornoRoma(new Date(fineMs));

  // Limite difensivo: 10 anni di giorni.
  for (let i = 0; i < 3660 && chiave <= ultimaChiave; i++) {
    if (isGiornoLavorativo(chiave, cfg)) {
      for (const [s, e] of segmentiGiorno(chiave, cfg)) {
        const a = Math.max(s, inizioMs);
        const b = Math.min(e, fineMs);
        if (b > a) totale += (b - a) / 60_000;
      }
    }
    chiave = aggiungiGiorniChiave(chiave, 1);
  }
  return Math.round(totale);
}

// Somma N minuti lavorativi a un istante, restituendo l'epoch della scadenza.
export function aggiungiMinutiLavorativi(
  inizioMs: number,
  minuti: number,
  cfg: ConfigSla
): number {
  if (!Number.isFinite(inizioMs)) return inizioMs;
  if (minuti <= 0) return inizioMs;

  let rimanenti = minuti;
  let chiave = chiaveGiornoRoma(new Date(inizioMs));

  // Limite difensivo: 10 anni di giorni. Evita un loop infinito con una
  // configurazione senza giorni lavorativi.
  for (let i = 0; i < 3660; i++) {
    if (isGiornoLavorativo(chiave, cfg)) {
      for (const [s, e] of segmentiGiorno(chiave, cfg)) {
        const a = Math.max(s, inizioMs);
        if (e <= a) continue;
        const capacita = (e - a) / 60_000;
        if (rimanenti <= capacita) return a + rimanenti * 60_000;
        rimanenti -= capacita;
      }
    }
    chiave = aggiungiGiorniChiave(chiave, 1);
  }
  // Configurazione degenere: fallback in minuti di calendario.
  return inizioMs + minuti * 60_000;
}

export interface TicketSlaInput {
  id: string;
  numero?: string;
  priorita: Priorita;
  stato: string;
  creatoIl: string | null;
  presoIl: string | null;
  chiusoIl: string | null;
}

export interface EsitoSla {
  priorita: Priorita;
  obiettivoPresaMinuti: number;
  obiettivoRisoluzioneMinuti: number;
  presaMinuti: number | null;
  risoluzioneMinuti: number | null;
  scadenzaPresa: number | null;
  scadenzaRisoluzione: number | null;
  presaScaduta: boolean;
  risoluzioneScaduta: boolean;
  presaEntro: boolean | null;
  risoluzioneEntro: boolean | null;
}

function epoch(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export function valutaSla(
  ticket: TicketSlaInput,
  cfg: ConfigSla,
  adessoMs: number = Date.now()
): EsitoSla | null {
  const obiettivo = cfg.priorita[ticket.priorita] ?? CONFIG_SLA_DEFAULT.priorita[ticket.priorita];
  const creato = epoch(ticket.creatoIl);
  if (creato === null || !obiettivo) return null;

  const preso = epoch(ticket.presoIl);
  const chiuso = epoch(ticket.chiusoIl);

  const scadenzaPresa = aggiungiMinutiLavorativi(creato, obiettivo.presaMinuti, cfg);
  const scadenzaRisoluzione = aggiungiMinutiLavorativi(
    creato,
    obiettivo.risoluzioneMinuti,
    cfg
  );

  const presaMinuti = preso !== null ? minutiLavorativiTra(creato, preso, cfg) : null;
  const risoluzioneMinuti = chiuso !== null ? minutiLavorativiTra(creato, chiuso, cfg) : null;

  const aperto = ticket.stato !== "CHIUSO" && ticket.stato !== "RISOLTO";
  const presaScaduta = preso !== null ? preso > scadenzaPresa : aperto && adessoMs > scadenzaPresa;
  const risoluzioneScaduta =
    chiuso !== null ? chiuso > scadenzaRisoluzione : aperto && adessoMs > scadenzaRisoluzione;

  return {
    priorita: ticket.priorita,
    obiettivoPresaMinuti: obiettivo.presaMinuti,
    obiettivoRisoluzioneMinuti: obiettivo.risoluzioneMinuti,
    presaMinuti,
    risoluzioneMinuti,
    scadenzaPresa,
    scadenzaRisoluzione,
    presaScaduta,
    risoluzioneScaduta,
    presaEntro: preso !== null ? preso <= scadenzaPresa : null,
    risoluzioneEntro: chiuso !== null ? chiuso <= scadenzaRisoluzione : null,
  };
}

// Un ticket e' "in scadenza" se la prossima soglia (presa o risoluzione) cade
// entro la finestra indicata.
export function inScadenza(
  esito: EsitoSla,
  adessoMs: number,
  finestraMinuti = 120
): boolean {
  const soglie: number[] = [];
  if (esito.presaEntro === null) soglie.push(esito.scadenzaPresa ?? Infinity);
  if (esito.risoluzioneEntro === null) soglie.push(esito.scadenzaRisoluzione ?? Infinity);
  return soglie.some((s) => s >= adessoMs && s - adessoMs <= finestraMinuti * 60_000);
}
