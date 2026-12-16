// ===========================================================================
// Fuso orario dell'applicazione (Europe/Rome).
//
// Il server in produzione gira in UTC, mentre gli orari di ufficio, i confini
// di giornata, le date "naive" del calendario e le stringhe it-IT storiche
// sono tutti ora di Roma. Usare i getter/setter locali di Date qui significa
// lavorare nel fuso del processo (UTC), spostando di 1 o 2 ore tutto cio' che
// viene calcolato lato server.
//
// Modulo PURO (nessun accesso a DB o env): funziona sia lato server sia nel
// browser ed e' testabile con istanti UTC espliciti.
// ===========================================================================

export const FUSO_APP = "Europe/Rome";

export interface PartiRoma {
  anno: number;
  mese: number;
  giorno: number;
  ore: number;
  minuti: number;
  secondi: number;
}

const FORMATTATORE_ROMA = new Intl.DateTimeFormat("en-GB", {
  timeZone: FUSO_APP,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const FORMATTATORE_OFFSET = new Intl.DateTimeFormat("en-US", {
  timeZone: FUSO_APP,
  timeZoneName: "longOffset",
});

function due(n: number): string {
  return String(n).padStart(2, "0");
}

function dataValida(data: Date): Date {
  if (!Number.isFinite(data.getTime())) throw new RangeError("Data non valida.");
  return data;
}

// Componenti dell'ora di parete a Roma per un istante UTC.
export function partiRoma(data: Date): PartiRoma {
  dataValida(data);
  // L'ora locale e' l'istante UTC piu' l'offset di Roma in quell'istante.
  const spostato = new Date(data.getTime() + offsetRomaMs(data));
  return {
    anno: spostato.getUTCFullYear(),
    mese: spostato.getUTCMonth() + 1,
    giorno: spostato.getUTCDate(),
    ore: spostato.getUTCHours(),
    minuti: spostato.getUTCMinutes(),
    secondi: spostato.getUTCSeconds(),
  };
}

// Cache dell'offset per quarto d'ora: i cambi d'ora europei cadono su
// un'ora esatta UTC, quindi tutti gli istanti dello stesso quarto d'ora hanno
// lo stesso offset. Evita decine di migliaia di chiamate Intl nei calcoli SLA.
const cacheOffset = new Map<number, number>();

// Scostamento di Roma dall'UTC nell'istante dato, in millisecondi.
export function offsetRomaMs(data: Date): number {
  dataValida(data);
  const chiave = Math.floor(data.getTime() / 900_000);
  const memorizzato = cacheOffset.get(chiave);
  if (memorizzato !== undefined) return memorizzato;

  const nome =
    FORMATTATORE_OFFSET.formatToParts(data).find((p) => p.type === "timeZoneName")
      ?.value ?? "GMT";
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(nome);
  const offset = m
    ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? "0")) * 60_000
    : 0;
  if (cacheOffset.size > 50_000) cacheOffset.clear();
  cacheOffset.set(chiave, offset);
  return offset;
}

// Istante UTC (epoch ms) in cui a Roma un orario di parete ha quei componenti.
// Due passaggi perche' l'offset dipende dall'istante e l'istante dall'offset;
// il secondo usa l'offset del primo tentativo (corretto anche al cambio d'ora).
export function romaWallMs(
  anno: number,
  mese: number,
  giorno: number,
  ore = 0,
  minuti = 0,
  secondi = 0,
  millisecondi = 0
): number {
  const fintoUtc = Date.UTC(anno, mese - 1, giorno, ore, minuti, secondi, millisecondi);
  const primo = fintoUtc - offsetRomaMs(new Date(fintoUtc));
  return fintoUtc - offsetRomaMs(new Date(primo));
}

export function chiaveGiornoRoma(data: Date): string {
  const p = partiRoma(data);
  return `${p.anno}-${due(p.mese)}-${due(p.giorno)}`;
}

export function isoLocaleRoma(data: Date): string {
  const p = partiRoma(data);
  return `${p.anno}-${due(p.mese)}-${due(p.giorno)}T${due(p.ore)}:${due(p.minuti)}`;
}

// Formato storico dei ticket: "dd/mm/yyyy, HH:mm" (ora di Roma).
export function formattaDataOraItaliana(data: Date): string {
  const p = partiRoma(data);
  return `${due(p.giorno)}/${due(p.mese)}/${p.anno}, ${due(p.ore)}:${due(p.minuti)}`;
}

export function formattaDataItaliana(data: Date): string {
  const p = partiRoma(data);
  return `${due(p.giorno)}/${due(p.mese)}/${p.anno}`;
}

// Interpreta le date del dominio:
// - ISO con fuso/UTC ("...Z", "...+02:00") -> istante assoluto;
// - ISO naive "YYYY-MM-DDTHH:mm[:ss]" -> ora di parete a Roma;
// - storico italiano "dd/mm/yyyy[, HH:mm[:ss]]" -> ora di parete a Roma.
// Restituisce epoch ms oppure null se non riconoscibile.
export function dataOraMs(valore: string | null | undefined): number | null {
  if (!valore) return null;
  const s = valore.trim();
  if (!s) return null;

  const naive = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (naive) {
    const [, anno, mese, giorno, ore, minuti, secondi = "0"] = naive;
    return romaWallMs(
      Number(anno),
      Number(mese),
      Number(giorno),
      Number(ore),
      Number(minuti),
      Number(secondi)
    );
  }

  const italiano =
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (italiano) {
    const [, giorno, mese, anno, ore = "0", minuti = "0", secondi = "0"] = italiano;
    return romaWallMs(
      Number(anno),
      Number(mese),
      Number(giorno),
      Number(ore),
      Number(minuti),
      Number(secondi)
    );
  }

  const iso = Date.parse(s);
  return Number.isFinite(iso) ? iso : null;
}

// Chiave "YYYY-MM-DD" (Roma) di una data ISO o storica; stringa vuota se non
// riconoscibile.
export function dataLocaleRoma(valore: string | null | undefined): string {
  const ms = dataOraMs(valore);
  return ms === null ? "" : chiaveGiornoRoma(new Date(ms));
}

export function aggiungiGiorniChiave(chiave: string, giorni: number): string {
  const [anno, mese, giorno] = chiave.split("-").map(Number);
  const d = new Date(Date.UTC(anno, (mese || 1) - 1, (giorno || 1) + giorni));
  return `${d.getUTCFullYear()}-${due(d.getUTCMonth() + 1)}-${due(d.getUTCDate())}`;
}

// UTC ISO della mezzanotte di Roma del giorno indicato.
export function inizioGiornoRomaIso(chiave: string): string {
  const [anno, mese, giorno] = chiave.split("-").map(Number);
  return new Date(romaWallMs(anno, mese, giorno, 0, 0, 0, 0)).toISOString();
}

// UTC ISO della mezzanotte di Roma del giorno successivo.
export function giornoDopoRomaIso(chiave: string): string {
  return inizioGiornoRomaIso(aggiungiGiorniChiave(chiave, 1));
}

// Mese corrente secondo il calendario di Roma.
export function meseCorrenteRoma(adesso: Date = new Date()): { da: string; a: string } {
  const p = partiRoma(adesso);
  const ultimo = new Date(Date.UTC(p.anno, p.mese, 0)).getUTCDate();
  const mese = due(p.mese);
  return {
    da: `${p.anno}-${mese}-01`,
    a: `${p.anno}-${mese}-${due(ultimo)}`,
  };
}

// Ultimi n giorni (oggi incluso) nel calendario di Roma, in ordine crescente.
export function ultimiGiorniRoma(adessoMs: number, n: number): string[] {
  const oggi = chiaveGiornoRoma(new Date(adessoMs));
  const giorni: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    giorni.push(aggiungiGiorniChiave(oggi, -i));
  }
  return giorni;
}
