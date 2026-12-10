// Regole per distinguere clienti e fornitori nella tabella Arca CF.
//
// L'API `dbo_CF` restituisce sia i clienti sia i fornitori, con due flag
// booleani indipendenti (`cliente`, `fornitore`). L'app deve importare SOLO le
// anagrafiche cliente: un record con `cliente=true` è un cliente anche se è
// pure fornitore; un record con solo `fornitore=true` va escluso.
//
// Il flag arriva normalmente come boolean, ma accettiamo anche 1/"1"/"true"
// (alcune installazioni OData serializzano i bit come numeri o stringhe).

export type RecordCf = Record<string, unknown>;

export function flagVero(valore: unknown): boolean {
  if (valore === true || valore === 1) return true;
  if (typeof valore === "string") {
    const s = valore.trim().toLowerCase();
    return s === "true" || s === "1" || s === "s" || s === "si" || s === "sì";
  }
  return false;
}

// Un'anagrafica è un cliente se il flag cliente è attivo. Non escludiamo i
// record "misti": se hanno il flag cliente, sono clienti a tutti gli effetti.
export function isClienteCf(record: RecordCf): boolean {
  return flagVero(record.cliente);
}

// Fornitore "puro": da NON importare e da disattivare se era già stato
// importato in passato.
export function isFornitoreSoloCf(record: RecordCf): boolean {
  return flagVero(record.fornitore) && !flagVero(record.cliente);
}

// Partita IVA confrontabile: maiuscola, solo lettere/cifre, senza prefisso
// nazionale "IT". Arca la salva senza prefisso (es. "05616650650"), mentre
// l'anagrafica locale può averla come "IT05616650650".
export function normalizzaPartitaIva(valore: unknown): string {
  if (valore === null || valore === undefined) return "";
  const pulita = String(valore).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return pulita.startsWith("IT") ? pulita.slice(2) : pulita;
}
