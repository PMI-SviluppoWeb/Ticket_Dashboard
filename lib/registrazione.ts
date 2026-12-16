// Validazione condivisa tra registrazione pubblica e creazione operatori da
// admin. Funzioni pure, senza accesso al DB: coperte da lib/__tests__.

export interface DatiRegistrazione {
  nome: string;
  email: string;
  password: string;
}

export type EsitoValidazioneRegistrazione =
  | { ok: true; dati: DatiRegistrazione }
  | { ok: false; error: string };

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL = 254;
const MAX_NOME = 100;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 500;

export function normalizzaEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validaRegistrazione(input: {
  nome?: unknown;
  email?: unknown;
  password?: unknown;
}): EsitoValidazioneRegistrazione {
  const nome = typeof input.nome === "string" ? input.nome.trim() : "";
  const email = typeof input.email === "string" ? normalizzaEmail(input.email) : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (!nome) {
    return { ok: false, error: "Il nome è obbligatorio." };
  }
  if (nome.length < 2) {
    return { ok: false, error: "Il nome deve avere almeno 2 caratteri." };
  }
  if (nome.length > MAX_NOME) {
    return { ok: false, error: `Il nome è troppo lungo (massimo ${MAX_NOME} caratteri).` };
  }

  if (!email || email.length > MAX_EMAIL || !EMAIL_REGEX.test(email)) {
    return { ok: false, error: "Inserisci un indirizzo email valido." };
  }

  if (!password) {
    return { ok: false, error: "La password è obbligatoria." };
  }
  if (password.length < MIN_PASSWORD) {
    return { ok: false, error: `La password deve essere di almeno ${MIN_PASSWORD} caratteri.` };
  }
  if (password.length > MAX_PASSWORD) {
    return { ok: false, error: `La password è troppo lunga (massimo ${MAX_PASSWORD} caratteri).` };
  }

  return { ok: true, dati: { nome, email, password } };
}
