// Normalizzazione condivisa dei numeri di telefono. Modulo puro: lo usano
// l'app (mappatura numero -> anagrafica) e i test senza DB.
export function cifreTelefono(valore: string | null | undefined): string {
  return String(valore ?? "").replace(/\D/g, "");
}

// Chiave canonica per riconoscere lo stesso numero scritto come +39...,
// 0039..., 39... o senza prefisso: le ultime 9 cifre, come gia' fa l'API
// macchina Hermes per la ricerca cliente. Sotto le 6 cifre non e' un recapito.
export function telefonoChiave(valore: string | null | undefined): string | null {
  const cifre = cifreTelefono(valore);
  if (cifre.length < 6) return null;
  return cifre.slice(-9);
}
