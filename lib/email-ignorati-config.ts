import "server-only";
import { db } from "./db";
import { leggiImpostazione } from "./impostazioni";
import {
  eMittenteIgnorato,
  parseRegoleIgnorati,
  type RegoleIgnorati,
} from "./email-ignorati";
import { normalizzaEmail } from "./email-interni";

export const CHIAVE_MITTENTI_IGNORATI = "email_mittenti_ignorati";

// Legge le righe valide salvate (indirizzi e @domini). Fail-open: una
// configurazione illeggibile non fa ignorare email a caso.
export async function righeIgnorati(): Promise<string[]> {
  try {
    const raw = await leggiImpostazione(CHIAVE_MITTENTI_IGNORATI);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const righe = parsed.filter((x): x is string => typeof x === "string");
    const regole = parseRegoleIgnorati(righe);
    return righe.filter((r) => {
      const t = r.trim();
      if (!t) return false;
      if (t.startsWith("@")) return regole.domini.includes(t.slice(1).toLowerCase());
      return regole.indirizzi.includes(normalizzaEmail(t));
    });
  } catch (err) {
    console.error("Configurazione mittenti ignorati non leggibile:", err);
    return [];
  }
}

export async function regoleIgnorati(): Promise<RegoleIgnorati> {
  return parseRegoleIgnorati(await righeIgnorati());
}

// Fail-open: senza configurazione leggibile si prosegue col triage normale.
export async function mittenteIgnorato(from: string): Promise<boolean> {
  try {
    return eMittenteIgnorato(from, await regoleIgnorati());
  } catch (err) {
    console.error("Verifica mittente ignorato fallita:", err);
    return false;
  }
}
