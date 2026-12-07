// Regole pure dell'isolamento per credenziale delle API macchina.
//
// Modulo SENZA dipendenze (niente server-only, niente DB) cosi' le regole di
// sicurezza sono testabili direttamente. La logica applicativa in
// lib/chiavi-api.ts importa da qui.

// Idempotenza: la stringa salvata nel DB e' composta, non l'Idempotency-Key
// nuda. Due bot che per caso scelgono la stessa stringa non devono ricevere
// la risposta l'uno dell'altro. Il separatore ":" e' sicuro perche' l'id
// della chiave API e' un UUID (niente ":") e la Idempotency-Key e' libera
// solo nella coda.
export function componiChiaveIdempotenza(
  chiaveApiId: string,
  idempotencyKey: string
): string {
  return `${chiaveApiId}:${idempotencyKey}`;
}

// Un ticket creato da una chiave API appartiene a quella chiave. Un'altra
// chiave non lo vede e non ci scrive. I ticket NON creati dall'API (UI,
// email, webhook) hanno created_by_key_id nullo e restano fuori dal dominio
// delle chiavi: nessuna chiave puo' leggerli.
export function ticketAppartieneAChiave(
  ticket: { created_by_key_id?: string | null } | null | undefined,
  chiaveApiId: string
): boolean {
  if (!ticket) return false;
  return typeof ticket.created_by_key_id === "string" &&
    ticket.created_by_key_id === chiaveApiId;
}
