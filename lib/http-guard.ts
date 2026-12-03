// Guard sul corpo delle richieste PUBBLICHE (senza sessione).
//
// Next.js App Router non impone un limite alla dimensione di `request.json()`:
// un POST con un body enorme viene letto e parsato in memoria prima che
// qualsiasi controllo applicativo (rate limit, token) possa intervenire. Sulle
// route pubbliche questo è un costo diretto per un attaccante.
//
// Il controllo usa Content-Length, fornito dal client: non è a prova di
// malintenzionato (può mentire), ma ferma il caso banale e, soprattutto, va
// chiamato PRIMA di `request.json()`.

/** true = il corpo dichiara una dimensione oltre il limite: va rifiutato. */
export function corpoTroppoGrande(request: Request, maxBytes: number): boolean {
  const raw = request.headers.get("content-length");
  if (!raw) return false;
  const n = Number(raw);
  return Number.isFinite(n) && n > maxBytes;
}
