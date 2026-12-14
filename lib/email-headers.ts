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
