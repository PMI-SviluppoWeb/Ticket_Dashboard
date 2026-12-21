// Funzioni pure per gli header di threading (niente DB): testabili da sole.

export function normalizzaMessageId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim();
  if (!t) return null;
  return /^<[^>]+>$/.test(t) ? t : `<${t.replace(/^<|>$/g, "")}>`;
}

export function estraiRiferimenti(...valori: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  for (const v of valori) {
    if (!v) continue;
    const trovati = v.match(/<[^>]+>/g);
    if (trovati && trovati.length > 0) {
      for (const id of trovati) {
        const n = normalizzaMessageId(id);
        if (n) out.push(n);
      }
    } else {
      const n = normalizzaMessageId(v);
      if (n) out.push(n);
    }
  }
  return Array.from(new Set(out));
}

// Aggiunge [TICK-xxxx] all'oggetto se non c'e' gia'.
export function oggettoConToken(oggetto: string, numero: string | null): string {
  if (!numero) return oggetto;
  const token = `[${numero}]`;
  if (oggetto.includes(token)) return oggetto;
  return `${token} ${oggetto}`;
}

// Toglie prefissi di risposta/inoltro e i tag tra parentesi quadre (compreso
// [TICK-xxxx]) per confrontare oggetti diversi solo per "Re:"/"Fwd:".
export function normalizzaOggetto(oggetto: string): string {
  let s = String(oggetto ?? "").toLowerCase().trim();
  let precedente = "";
  while (s !== precedente) {
    precedente = s;
    s = s.replace(/^\s*(re|r|fwd?|fw|aw|wg)\s*:\s*/i, "");
    s = s.replace(/^\s*\[[^\]]*\]\s*/i, "");
  }
  return s.replace(/\s+/g, " ").trim();
}

// Un oggetto con "Re:"/"Fwd:" e' quasi certamente parte di una conversazione.
export function sembraRisposta(oggetto: string): boolean {
  return /^\s*(re|r|fwd?|fw|aw|wg)\s*:/i.test(String(oggetto ?? ""));
}

// Scelta pura (testabile): un solo candidato -> aggancio; piu' candidati ->
// nessun aggancio automatico e il piu' recente diventa il suggerimento.
export function decidiCandidatoOggetto(candidati: string[]): {
  ticketId: string | null;
  suggeritoTicketId: string | null;
} {
  if (candidati.length === 1) {
    return { ticketId: candidati[0], suggeritoTicketId: null };
  }
  if (candidati.length > 1) {
    return { ticketId: null, suggeritoTicketId: candidati[0] };
  }
  return { ticketId: null, suggeritoTicketId: null };
}

export interface RigaRadiceThread {
  message_id: string;
  in_reply_to?: string | null;
  riferimenti?: string | null;
  data_creazione?: string | null;
  // Se gia' calcolata, si considera quella (utile ai chiamanti che leggono
  // solo una parte del thread). Il backfill la ricalcola sulle righe nuove.
  thread_root_id?: string | null;
}

// Calcola per ogni message_id il message_id della radice del thread, seguendo
// In-Reply-To/References tra le sole righe disponibili. Usata dal webhook e
// dal backfill di email_inbox: non tocca il DB.
export function calcolaRadiciThread(righe: RigaRadiceThread[]): Map<string, string> {
  const perId = new Map<string, RigaRadiceThread>();
  for (const riga of righe) perId.set(riga.message_id, riga);

  const radici = new Map<string, string>();
  const inCorso = new Set<string>();

  function risolvi(id: string): string {
    const gia = radici.get(id);
    if (gia) return gia;
    const riga = perId.get(id);
    if (!riga) return id;
    if (riga.thread_root_id) {
      radici.set(id, riga.thread_root_id);
      return riga.thread_root_id;
    }
    if (inCorso.has(id)) return id;
    inCorso.add(id);

    const riferimenti = estraiRiferimenti(riga.in_reply_to, riga.riferimenti)
      .filter((rif) => rif !== id && perId.has(rif));
    let radice = id;
    if (riferimenti.length > 0) {
      const candidate = riferimenti.map((rif) => risolvi(rif));
      candidate.sort((a, b) => {
        const da = String(perId.get(a)?.data_creazione ?? "");
        const db = String(perId.get(b)?.data_creazione ?? "");
        return da.localeCompare(db);
      });
      radice = candidate[0] ?? id;
    }

    inCorso.delete(id);
    radici.set(id, radice);
    return radice;
  }

  for (const riga of righe) risolvi(riga.message_id);
  return radici;
}
