// ===========================================================================
// Parser ICS/iCal PURO per l'import dei calendari esterni (Fase 1).
//
// Nessun accesso al DB, nessuna rete, nessuna dipendenza esterna: si importa nei
// test e nel worker. L'output e' gia' normalizzato nel modello del calendario
// dell'app: date naive "YYYY-MM-DDTHH:mm" nel fuso di destinazione (default
// Europe/Rome) e, per il futuro write-back, anche l'istante UTC.
//
// Supporto:
//  - unfolding delle righe (RFC 5545)
//  - DTSTART/DTEND con VALUE=DATE, UTC (Z), TZID e floating
//  - DURATION (P..T..)
//  - RRULE: FREQ DAILY/WEEKLY/MONTHLY/YEARLY con INTERVAL, COUNT, UNTIL,
//    BYDAY (anche ordinale per MONTHLY) e BYMONTHDAY
//  - EXDATE e override con RECURRENCE-ID
//  - RFC "description"/"summary" con escape
//
// Limiti consapevoli (documentati): le occorrenze vengono materializzate solo
// nella finestra richiesta; BYSETPOS, BYMONTH, BYWEEKNO e i fusi con
// offset storici esotici non sono gestiti. Per i calendari reali del team
// (riunioni ricorrenti settimanali/mensili) questi casi non servono.
// ===========================================================================

export const TZ_OUTPUT_DEFAULT = "Europe/Rome";

export interface EventoIcs {
  uid: string;
  titolo: string;
  descrizione: string | null;
  luogo: string | null;
  tuttoIlGiorno: boolean;
  // Date naive nel fuso di OUTPUT (default Europe/Rome).
  inizio: string;
  fine: string;
  // Istante esatto (ISO UTC); null per gli eventi "tutto il giorno".
  inizioUtc: string | null;
  fineUtc: string | null;
  stato: string;
  serieId: string | null;
}

export interface OpzioniParseIcs {
  // Fuso in cui vengono espresse `inizio`/`fine`. Default Europe/Rome.
  timezone?: string;
  // Finestra naive di output (stesso formato). Opzionale: senza, si espandono
  // fino a MAX_OCCORRENZE. Servono a limitare le ricorrenze.
  dal?: string;
  al?: string;
  maxOccorrenze?: number;
}

const MAX_OCCORRENZE_DEFAULT = 2000;
const ITERAZIONI_MAX = 5000;

interface Wall {
  y: number;
  mo: number; // 1..12
  d: number;
  h: number;
  mi: number;
  s: number;
}

type TipoData = "date" | "utc" | "tzid" | "floating";

interface DataValore {
  wall: Wall;
  tipo: TipoData;
  tzid?: string;
}

interface Vevent {
  uid: string;
  titolo: string;
  descrizione: string | null;
  luogo: string | null;
  stato: string;
  start: DataValore;
  end: DataValore | null;
  durataMin: number | null;
  durataGiorni: number | null;
  rrule: Record<string, string> | null;
  exdate: DataValore[];
  recurrenceId: DataValore | null;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function normalizzaNewline(raw: string): string[] {
  const righe = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const out: string[] = [];
  for (const riga of righe) {
    // Una riga che inizia con spazio/tab e' la continuazione della precedente.
    if ((riga.startsWith(" ") || riga.startsWith("\t")) && out.length > 0) {
      out[out.length - 1] += riga.slice(1);
    } else {
      out.push(riga);
    }
  }
  return out;
}

interface RigaIcs {
  nome: string;
  params: Record<string, string>;
  value: string;
}

function leggiRiga(riga: string): RigaIcs | null {
  const idx = riga.indexOf(":");
  if (idx < 0) return null;
  const testa = riga.slice(0, idx);
  const value = riga.slice(idx + 1);
  const parti = testa.split(";");
  const nome = (parti.shift() ?? "").toUpperCase();
  const params: Record<string, string> = {};
  for (const p of parti) {
    const eq = p.indexOf("=");
    if (eq < 0) continue;
    params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1);
  }
  return { nome, params, value };
}

function deescape(testo: string): string {
  return testo.replace(/\\([\\;,nN])/g, (_m, c: string) => {
    if (c === "n" || c === "N") return "\n";
    return c;
  });
}

function parseData(valore: string, params: Record<string, string>): DataValore | null {
  const v = valore.trim();
  if (params.VALUE === "DATE" || /^\d{8}$/.test(v)) {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (!m) return null;
    return {
      wall: { y: +m[1], mo: +m[2], d: +m[3], h: 0, mi: 0, s: 0 },
      tipo: "date",
    };
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!m) return null;
  const wall: Wall = {
    y: +m[1],
    mo: +m[2],
    d: +m[3],
    h: +m[4],
    mi: +m[5],
    s: m[6] ? +m[6] : 0,
  };
  if (m[7]) return { wall, tipo: "utc" };
  if (params.TZID) return { wall, tipo: "tzid", tzid: params.TZID };
  return { wall, tipo: "floating" };
}

function parseDurata(valore: string): number | null {
  // P[n]W | P[n]D[T[n]H][n]M[n]S
  const m = valore
    .trim()
    .match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  const settimane = m[1] ? +m[1] : 0;
  const giorni = m[2] ? +m[2] : 0;
  const ore = m[3] ? +m[3] : 0;
  const minuti = m[4] ? +m[4] : 0;
  const secondi = m[5] ? +m[5] : 0;
  return ((settimane * 7 + giorni) * 24 + ore) * 60 + minuti + Math.round(secondi / 60);
}

// --- Aritmetica sullo spazio "wall" (nessun fuso, Date.UTC come calcolatrice)
function wallToMs(w: Wall): number {
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);
}

function msToWall(ms: number): Wall {
  const d = new Date(ms);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
  };
}

function addMinutiWall(w: Wall, minuti: number): Wall {
  return msToWall(wallToMs(w) + minuti * 60000);
}

function addGiorniWall(w: Wall, giorni: number): Wall {
  return msToWall(wallToMs(w) + giorni * 86400000);
}

function diffMinutiWall(a: Wall, b: Wall): number {
  return Math.round((wallToMs(a) - wallToMs(b)) / 60000);
}

function giorniNelMese(anno: number, mese1: number): number {
  return new Date(Date.UTC(anno, mese1, 0)).getUTCDate();
}

// --- Fusi orari con Intl (nessuna libreria)
function partiInFuso(instantMs: number, timeZone: string): Wall {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parti = fmt.formatToParts(new Date(instantMs));
  const get = (tipo: string): number => {
    const p = parti.find((x) => x.type === tipo);
    return p ? parseInt(p.value, 10) : 0;
  };
  let h = get("hour");
  if (h === 24) h = 0;
  return {
    y: get("year"),
    mo: get("month"),
    d: get("day"),
    h,
    mi: get("minute"),
    s: get("second"),
  };
}

function offsetMs(instantMs: number, timeZone: string): number {
  const w = partiInFuso(instantMs, timeZone);
  return wallToMs(w) - instantMs;
}

function wallToInstant(w: Wall, timeZone: string): number {
  const guess = wallToMs(w);
  const primo = guess - offsetMs(guess, timeZone);
  return guess - offsetMs(primo, timeZone);
}

function wallNaive(w: Wall): string {
  return `${w.y}-${pad(w.mo)}-${pad(w.d)}T${pad(w.h)}:${pad(w.mi)}`;
}

function wallGiorno(w: Wall): string {
  return `${w.y}-${pad(w.mo)}-${pad(w.d)}`;
}

interface Renderizzato {
  inizio: string;
  fine: string;
  inizioUtc: string | null;
  fineUtc: string | null;
}

function rendiOccorrenza(
  ve: Vevent,
  startWall: Wall,
  tzOutput: string
): Renderizzato {
  if (ve.durataGiorni !== null) {
    const giorni = Math.max(1, ve.durataGiorni);
    const ultimo = addGiorniWall(startWall, giorni - 1);
    return {
      inizio: `${wallGiorno(startWall)}T00:00`,
      fine: `${wallGiorno(ultimo)}T23:59`,
      inizioUtc: null,
      fineUtc: null,
    };
  }

  const durata = Math.max(1, ve.durataMin ?? 60);
  const endWall = addMinutiWall(startWall, durata);

  const converti = (w: Wall): { naive: string; iso: string } => {
    if (ve.start.tipo === "utc") {
      const istante = wallToMs(w);
      return {
        naive: wallNaive(partiInFuso(istante, tzOutput)),
        iso: new Date(istante).toISOString(),
      };
    }
    if (ve.start.tipo === "tzid" && ve.start.tzid) {
      const istante = wallToInstant(w, ve.start.tzid);
      return {
        naive: wallNaive(partiInFuso(istante, tzOutput)),
        iso: new Date(istante).toISOString(),
      };
    }
    // floating: si interpreta nel fuso di output.
    const istante = wallToInstant(w, tzOutput);
    return { naive: wallNaive(w), iso: new Date(istante).toISOString() };
  };

  const s = converti(startWall);
  const e = converti(endWall);
  return { inizio: s.naive, fine: e.naive, inizioUtc: s.iso, fineUtc: e.iso };
}

// --- RRULE
const GIORNI_RRULE = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function giornoSettimana(w: Wall): number {
  return new Date(Date.UTC(w.y, w.mo - 1, w.d)).getUTCDay();
}

function listaByDay(rrule: Record<string, string>): { ord: number | null; dow: number }[] {
  if (!rrule.BYDAY) return [];
  const out: { ord: number | null; dow: number }[] = [];
  for (const token of rrule.BYDAY.split(",")) {
    const m = token.trim().toUpperCase().match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/);
    if (!m) continue;
    out.push({
      ord: m[1] ? parseInt(m[1], 10) : null,
      dow: GIORNI_RRULE.indexOf(m[2]),
    });
  }
  return out;
}

function chiaveOccorrenza(w: Wall, allDay: boolean): string {
  return allDay ? wallGiorno(w) : `${wallGiorno(w)}T${pad(w.h)}:${pad(w.mi)}`;
}

// Genera le date di inizio (nello spazio wall di origine) di una serie
// ricorrente, in ordine crescente. Si ferma a `limite` occorrenze.
function espandiRrule(
  base: Wall,
  rrule: Record<string, string>,
  limite: number,
  tzSource: string,
  allDay: boolean
): Wall[] {
  const freq = (rrule.FREQ ?? "").toUpperCase();
  const interval = Math.max(1, Number.parseInt(rrule.INTERVAL ?? "1", 10) || 1);
  const count = rrule.COUNT
    ? Math.max(1, Number.parseInt(rrule.COUNT, 10) || 1)
    : null;

  const until = rrule.UNTIL ? parseData(rrule.UNTIL, {}) : null;
  const untilMs = until
    ? until.tipo === "utc"
      ? wallToMs(until.wall)
      : wallToInstant(until.wall, tzSource)
    : null;

  const byDay = listaByDay(rrule);
  const byMonthDay = rrule.BYMONTHDAY
    ? rrule.BYMONTHDAY.split(",")
        .map((v) => parseInt(v.trim(), 10))
        .filter((v) => Number.isInteger(v) && v !== 0)
    : [];

  const out: Wall[] = [];
  const spingi = (w: Wall): boolean => {
    // Confronto UNTIL: sugli istanti se UNTIL e' in UTC, altrimenti sul wall.
    if (untilMs !== null && until) {
      const istante =
        until.tipo === "utc"
          ? wallToMs(w)
          : wallToInstant(w, tzSource);
      if (istante > untilMs) return false;
    }
    out.push(w);
    if (count !== null && out.length >= count) return false;
    return true;
  };

  let iterazioni = 0;
  const puoContinuare = (): boolean => {
    iterazioni++;
    return iterazioni <= ITERAZIONI_MAX && out.length < limite;
  };

  if (freq === "DAILY") {
    let i = 0;
    while (puoContinuare()) {
      const w = addGiorniWall(base, i * interval);
      if (!spingi(w)) break;
      i++;
    }
  } else if (freq === "WEEKLY") {
    if (byDay.length === 0) {
      let i = 0;
      while (puoContinuare()) {
        const w = addGiorniWall(base, i * interval * 7);
        if (!spingi(w)) break;
        i++;
      }
    } else {
      let settimana = 0;
      while (puoContinuare()) {
        const baseSett = addGiorniWall(base, settimana * interval * 7);
        // Porta alla settimana (lunedi' = 0).
        const offsetLun = (giornoSettimana(baseSett) + 6) % 7;
        const lunedi = addGiorniWall(baseSett, -offsetLun);
        const candidati = byDay
          .map(({ dow }) => {
            // dow: 0=domenica..6=sabato -> indice da lunedi'
            const daLunedi = (dow + 6) % 7;
            return addGiorniWall(lunedi, daLunedi);
          })
          .filter((w) => wallToMs(w) >= wallToMs(base))
          .sort((a, b) => wallToMs(a) - wallToMs(b));
        for (const c of candidati) {
          if (!spingi(c)) return out;
        }
        settimana++;
      }
    }
  } else if (freq === "MONTHLY") {
    let mese = 0;
    while (puoContinuare()) {
      const anno = base.y + Math.floor((base.mo - 1 + mese) / 12);
      const mese1 = ((base.mo - 1 + mese) % 12) + 1;
      const giorniMese = giorniNelMese(anno, mese1);
      let giorni: number[];
      if (byMonthDay.length > 0) {
        giorni = byMonthDay
          .map((d) => (d > 0 ? d : giorniMese + d + 1))
          .filter((d) => d >= 1 && d <= giorniMese);
      } else if (byDay.length > 0) {
        const ord = byDay[0].ord ?? 1;
        giorni = [ordinalDayOfMonth(anno, mese1, byDay[0].dow, ord)].filter(
          (d): d is number => d !== null
        );
      } else {
        giorni = base.d <= giorniMese ? [base.d] : [];
      }
      giorni.sort((a, b) => a - b);
      for (const g of giorni) {
        const w: Wall = { ...base, y: anno, mo: mese1, d: g };
        if (wallToMs(w) < wallToMs(base)) continue;
        if (!spingi(w)) return out;
      }
      mese += interval;
    }
  } else if (freq === "YEARLY") {
    let anno = 0;
    while (puoContinuare()) {
      const y = base.y + anno * interval;
      const giorniMese = giorniNelMese(y, base.mo);
      if (base.d <= giorniMese) {
        const w: Wall = { ...base, y };
        if (!spingi(w)) break;
      }
      anno++;
    }
  } else {
    // Senza RRULE valida o FREQ non gestita: occorrenza singola.
    spingi(base);
  }

  return out;
}

function ordinalDayOfMonth(
  anno: number,
  mese1: number,
  dow: number,
  ord: number
): number | null {
  const giorniMese = giorniNelMese(anno, mese1);
  if (ord > 0) {
    let trovate = 0;
    for (let d = 1; d <= giorniMese; d++) {
      if (new Date(Date.UTC(anno, mese1 - 1, d)).getUTCDay() === dow) {
        trovate++;
        if (trovate === ord) return d;
      }
    }
  } else {
    let trovate = 0;
    for (let d = giorniMese; d >= 1; d--) {
      if (new Date(Date.UTC(anno, mese1 - 1, d)).getUTCDay() === dow) {
        trovate++;
        if (trovate === -ord) return d;
      }
    }
  }
  return null;
}

function tzSorgente(ve: Vevent, tzOutput: string): string {
  return ve.start.tipo === "tzid" && ve.start.tzid ? ve.start.tzid : tzOutput;
}

function costruisciVevent(righe: RigaIcs[]): Vevent | null {
  let uid = "";
  let titolo = "";
  let descrizione: string | null = null;
  let luogo: string | null = null;
  let stato = "CONFIRMED";
  let start: DataValore | null = null;
  let end: DataValore | null = null;
  let durataIso: number | null = null;
  let rrule: Record<string, string> | null = null;
  const exdate: DataValore[] = [];
  let recurrenceId: DataValore | null = null;

  for (const r of righe) {
    switch (r.nome) {
      case "UID":
        uid = r.value.trim();
        break;
      case "SUMMARY":
        titolo = deescape(r.value).trim();
        break;
      case "DESCRIPTION":
        descrizione = deescape(r.value);
        break;
      case "LOCATION":
        luogo = deescape(r.value);
        break;
      case "STATUS":
        stato = r.value.trim().toUpperCase();
        break;
      case "DTSTART":
        start = parseData(r.value, r.params);
        break;
      case "DTEND":
        end = parseData(r.value, r.params);
        break;
      case "DURATION":
        durataIso = parseDurata(r.value);
        break;
      case "RRULE": {
        const mappa: Record<string, string> = {};
        for (const pezzo of r.value.split(";")) {
          const eq = pezzo.indexOf("=");
          if (eq > 0) mappa[pezzo.slice(0, eq).toUpperCase()] = pezzo.slice(eq + 1);
        }
        rrule = mappa;
        break;
      }
      case "EXDATE":
        for (const pezzo of r.value.split(",")) {
          const d = parseData(pezzo, r.params);
          if (d) exdate.push(d);
        }
        break;
      case "RECURRENCE-ID":
        recurrenceId = parseData(r.value, r.params);
        break;
    }
  }

  if (!start) return null;
  if (!uid) uid = `${titolo}|${wallToMs(start.wall)}`;

  let durataMin: number | null = null;
  let durataGiorni: number | null = null;
  if (start.tipo === "date") {
    if (end && end.tipo === "date") {
      const giorni = Math.round((wallToMs(end.wall) - wallToMs(start.wall)) / 86400000);
      durataGiorni = giorni > 0 ? giorni : 1;
    } else {
      durataGiorni = 1;
    }
  } else if (end) {
    const min = diffMinutiWall(end.wall, start.wall);
    durataMin = min > 0 ? min : 60;
  } else if (durataIso !== null && durataIso > 0) {
    durataMin = durataIso;
  } else {
    durataMin = 60;
  }

  return {
    uid,
    titolo: titolo || "(Senza titolo)",
    descrizione,
    luogo,
    stato,
    start,
    end,
    durataMin,
    durataGiorni,
    rrule,
    exdate,
    recurrenceId,
  };
}

export function parseIcs(testo: string, opts: OpzioniParseIcs = {}): EventoIcs[] {
  const tzOutput = opts.timezone || TZ_OUTPUT_DEFAULT;
  const limite = Math.max(1, opts.maxOccorrenze ?? MAX_OCCORRENZE_DEFAULT);
  const righe = normalizzaNewline(testo);

  // Raggruppa le righe per VEVENT, poi per UID (master + override).
  const vevents: Vevent[] = [];
  let corrente: RigaIcs[] | null = null;
  for (const riga of righe) {
    const r = leggiRiga(riga);
    if (!r) continue;
    if (r.nome === "BEGIN" && r.value.trim().toUpperCase() === "VEVENT") {
      corrente = [];
      continue;
    }
    if (r.nome === "END" && r.value.trim().toUpperCase() === "VEVENT") {
      if (corrente) {
        const ve = costruisciVevent(corrente);
        if (ve) vevents.push(ve);
      }
      corrente = null;
      continue;
    }
    if (corrente) corrente.push(r);
  }

  const perUid = new Map<string, Vevent[]>();
  for (const ve of vevents) {
    const lista = perUid.get(ve.uid);
    if (lista) lista.push(ve);
    else perUid.set(ve.uid, [ve]);
  }

  const out: EventoIcs[] = [];
  const dentroFinestra = (r: Renderizzato): boolean => {
    if (opts.dal && r.fine < opts.dal) return false;
    if (opts.al && r.inizio > opts.al) return false;
    return true;
  };

  for (const [uid, lista] of Array.from(perUid.entries())) {
    const masters = lista.filter((v) => !v.recurrenceId);
    const overrides = lista.filter((v) => v.recurrenceId);

    for (const master of masters) {
      const allDay = master.start.tipo === "date";
      // Le occorrenze sostituite da un override vanno saltate: al loro posto
      // si emette l'override (che puo' avere orario o titolo diverso).
      const sostituite = new Set<string>();
      for (const o of overrides) {
        if (o.recurrenceId) {
          sostituite.add(chiaveOccorrenza(o.recurrenceId.wall, allDay));
        }
      }
      const escluse = new Set<string>();
      for (const e of master.exdate) {
        escluse.add(chiaveOccorrenza(e.wall, allDay));
      }

      const starts = master.rrule
        ? espandiRrule(
            master.start.wall,
            master.rrule,
            limite,
            tzSorgente(master, tzOutput),
            allDay
          )
        : [master.start.wall];

      for (const startWall of starts) {
        const chiave = chiaveOccorrenza(startWall, allDay);
        if (escluse.has(chiave) || sostituite.has(chiave)) continue;
        if (master.stato === "CANCELLED") continue;
        const r = rendiOccorrenza(master, startWall, tzOutput);
        if (!dentroFinestra(r)) continue;
        out.push({
          uid,
          titolo: master.titolo,
          descrizione: master.descrizione,
          luogo: master.luogo,
          tuttoIlGiorno: allDay,
          inizio: r.inizio,
          fine: r.fine,
          inizioUtc: r.inizioUtc,
          fineUtc: r.fineUtc,
          stato: master.stato.toLowerCase(),
          serieId: master.rrule ? uid : null,
        });
      }
    }

    // Override (RECURRENCE-ID) emessi come occorrenze puntuali.
    for (const o of overrides) {
      if (o.stato === "CANCELLED") continue;
      const r = rendiOccorrenza(o, o.start.wall, tzOutput);
      if (!dentroFinestra(r)) continue;
      out.push({
        uid: `${uid}__${wallToMs(o.start.wall)}`,
        titolo: o.titolo,
        descrizione: o.descrizione,
        luogo: o.luogo,
        tuttoIlGiorno: o.start.tipo === "date",
        inizio: r.inizio,
        fine: r.fine,
        inizioUtc: r.inizioUtc,
        fineUtc: r.fineUtc,
        stato: o.stato.toLowerCase(),
        serieId: uid,
      });
    }
  }

  out.sort((a, b) => a.inizio.localeCompare(b.inizio));
  return out;
}
