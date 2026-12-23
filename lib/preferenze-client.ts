// Preferenze leggere della UI (es. ordinamento liste): localStorage come
// sorgente principale, cookie come fallback persistente (utile in Electron o
// se lo storage locale viene svuotato tra un avvio e l'altro).

function chiaveCookie(chiave: string): string {
  return `td_pref_${chiave.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

export function leggiPreferenza(chiave: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const salvato = window.localStorage.getItem(chiave);
    if (salvato) return salvato;
  } catch {
    /* localStorage non disponibile */
  }
  try {
    const nome = chiaveCookie(chiave);
    const trovato = document.cookie
      .split(";")
      .map((parte) => parte.trim())
      .find((parte) => parte.startsWith(`${nome}=`));
    if (trovato) {
      const valore = decodeURIComponent(trovato.slice(nome.length + 1));
      if (valore) return valore;
    }
  } catch {
    /* cookie non disponibile */
  }
  return null;
}

export function scriviPreferenza(chiave: string, valore: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(chiave, valore);
  } catch {
    /* localStorage non disponibile */
  }
  try {
    document.cookie = `${chiaveCookie(chiave)}=${encodeURIComponent(valore)}; Max-Age=31536000; Path=/; SameSite=Lax`;
  } catch {
    /* cookie non disponibile */
  }
}
