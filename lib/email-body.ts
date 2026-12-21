// Pulizia e interpretazione del corpo delle email.
//
// Le email in arrivo vengono salvate integrali: contengono spesso la
// cronologia citata, le intestazioni di risposta/inoltro e — per le email in
// uscita — l'intero template HTML del sistema. Qui si isola il testo nuovo
// scritto dal mittente, tenendo a parte la parte citata per il toggle
// "Mostra originale". Modulo puro: usabile sia lato server sia lato client.

export interface AnalisiCorpoEmail {
  // Testo nuovo, senza citazioni/inoltri.
  testo: string;
  // Testo completo normalizzato.
  originale: string;
  // Parte citata o inoltrata (intestazioni comprese), se presente.
  citato: string | null;
  haCitazioni: boolean;
}

const ENTITA: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  hellip: "...",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
  reg: "®",
  euro: "€",
};

function decodificaEntita(testo: string): string {
  return testo.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entita: string) => {
    const chiave = entita.toLowerCase();
    if (chiave.startsWith("#x")) {
      const n = parseInt(chiave.slice(2), 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    if (chiave.startsWith("#")) {
      const n = parseInt(chiave.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    return ENTITA[chiave] ?? match;
  });
}

function normalizzaTesto(input: string): string {
  return String(input ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Converte HTML generico in testo leggibile preservando paragrafi e a capo.
export function htmlToPlainText(html: string): string {
  let testo = String(html ?? "");
  testo = testo.replace(/<!--[\s\S]*?-->/g, " ");
  testo = testo.replace(/<(style|script|head|title)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  testo = testo.replace(/<br\s*\/?>/gi, "\n");
  testo = testo.replace(/<li\b[^>]*>/gi, "\n- ");
  testo = testo.replace(/<\/(p|div|li|tr|h[1-6]|blockquote|table|ul|ol)\s*>/gi, "\n");
  testo = testo.replace(/<\/(td|th)\s*>/gi, " ");
  testo = testo.replace(/<[^>]+>/g, "");
  testo = decodificaEntita(testo);
  testo = testo.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
  testo = testo
    .split("\n")
    .map((riga) => riga.replace(/[ \t]+/g, " ").replace(/^\s+|\s+$/g, ""))
    .join("\n");
  return testo.replace(/\n{3,}/g, "\n\n").trim();
}

// Marcatori di inizio della parte citata/inoltrata. Coprono Gmail (IT/EN),
// Outlook, Apple Mail e i client più diffusi.
const RE_RISPOSTA_SCRITTO = /^(?:Il giorno|Il)\b.*\bha scritto:\s*$/i;
const RE_ON_WROTE = /^On\b.*\bwrote:\s*$/i;
const RE_SEPARATORE =
  /^(?:-{2,}\s*(?:Original Message|Messaggio originale|Forwarded message|Messaggio inoltrato)\s*-{2,}|-{2,}\s*(?:Original Message|Messaggio originale|Forwarded message|Messaggio inoltrato)|Begin forwarded message:|Inizio messaggio inoltrato:|Scritto da:)\s*$/i;
const RE_TRATTINI_SOLI = /^-{2,}\s*$/;
const RE_UNDERSCORE_SOLI = /^_{5,}\s*$/;
const RE_HEADER_DA = /^(?:Da|From|De|Von)\s*:\s*\S/i;
const RE_HEADER_INVIATO = /^(?:Inviato|Sent|Data|Date)\s*:\s*\S/i;
const RE_HEADER_A = /^(?:A|To|Oggetto|Subject)\s*:\s*\S/i;

function sembraIntestazioneEmail(righe: string[], indice: number): boolean {
  if (!RE_HEADER_DA.test(righe[indice].trim())) return false;
  let altriHeader = 0;
  for (let j = indice + 1; j < righe.length && j <= indice + 5; j++) {
    const riga = righe[j].trim();
    if (!riga) continue;
    if (RE_HEADER_INVIATO.test(riga) || RE_HEADER_A.test(riga)) {
      altriHeader++;
    } else if (RE_HEADER_DA.test(riga)) {
      break;
    }
  }
  return altriHeader >= 2;
}

function trovaInizioCitazione(righe: string[]): number {
  for (let i = 0; i < righe.length; i++) {
    const riga = righe[i].trim();
    if (!riga) continue;
    if (riga.startsWith(">")) return i;
    if (
      RE_RISPOSTA_SCRITTO.test(riga) ||
      RE_ON_WROTE.test(riga) ||
      RE_SEPARATORE.test(riga) ||
      RE_UNDERSCORE_SOLI.test(riga)
    ) {
      return i;
    }
    if (RE_TRATTINI_SOLI.test(riga)) {
      // Un separatore di soli trattini apre un blocco solo se seguito da una
      // intestazione di email o da un marcatore di inoltro.
      for (let j = i + 1; j < righe.length && j <= i + 3; j++) {
        const successiva = righe[j].trim();
        if (!successiva) continue;
        if (RE_HEADER_DA.test(successiva) || RE_SEPARATORE.test(successiva)) return i;
        break;
      }
    }
    if (sembraIntestazioneEmail(righe, i)) return i;
  }
  return -1;
}

// Divide un corpo email in testo nuovo e parte citata/inoltrata.
export function analizzaCorpoEmail(input: string | null | undefined): AnalisiCorpoEmail {
  const originale = normalizzaTesto(String(input ?? ""));
  if (!originale) {
    return { testo: "", originale: "", citato: null, haCitazioni: false };
  }
  const righe = originale.split("\n");
  const inizio = trovaInizioCitazione(righe);
  if (inizio < 0) {
    return { testo: originale, originale, citato: null, haCitazioni: false };
  }
  const testo = righe.slice(0, inizio).join("\n").trim();
  const citato = righe.slice(inizio).join("\n").trim();
  return {
    testo,
    originale,
    citato: citato || null,
    haCitazioni: Boolean(citato),
  };
}

const RIGHE_BOILERPLATE_TEMPLATE = [
  /^Support Desk$/i,
  /^Gestione Ticket$/i,
  /^Segui l'avanzamento del ticket$/i,
  /^Oppure apri questo indirizzo:.*$/i,
  /^Questa email e' stata inviata automaticamente dal sistema Support Desk\.?$/i,
  /^Per assistenza contatta il nostro team di supporto\.?$/i,
  /^Per maggiori dettagli accedi alla piattaforma di supporto\.?$/i,
];

function rimuoviBoilerplateTemplate(testo: string): string {
  return testo
    .split("\n")
    .filter((riga) => {
      const t = riga.trim();
      if (!t) return true;
      return !RIGHE_BOILERPLATE_TEMPLATE.some((re) => re.test(t));
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Estrae il corpo testo di un'email inviata dall'app. Usa il testo salvato in
// email_log.corpo_testo quando c'e'; per i record storici prova a isolare il
// blocco del messaggio nel template HTML, con fallback sul testo ripulito.
export function estraiCorpoEmailLog(log: {
  tipo?: string | null;
  corpo?: string | null;
  corpo_testo?: string | null;
}): AnalisiCorpoEmail {
  const salvato = String(log.corpo_testo ?? "").trim();
  if (salvato) return analizzaCorpoEmail(salvato);

  const html = String(log.corpo ?? "");
  const conMarker = /<div[^>]*data-email-body=["']true["'][^>]*>([\s\S]*?)<\/div>/i.exec(html);
  const legacy = /<div[^>]*style=["'][^"']*white-space:\s*pre-wrap[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(html);
  const blocco = conMarker?.[1] ?? legacy?.[1];
  if (blocco) {
    const testo = htmlToPlainText(blocco);
    if (testo) return analizzaCorpoEmail(testo);
  }

  return analizzaCorpoEmail(rimuoviBoilerplateTemplate(htmlToPlainText(html)));
}
