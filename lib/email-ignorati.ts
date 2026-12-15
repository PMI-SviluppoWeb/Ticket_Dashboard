import {
  eMittenteInterno,
  parseRegoleInterne,
  type RegoleInterne,
} from "./email-interni";

// Elenco dei mittenti da ignorare per la creazione dei ticket (es. report
// automatici del server). Stesso formato dei mittenti interni: indirizzi
// completi oppure domini con "@" davanti. Modulo puro, testabile.
export type RegoleIgnorati = RegoleInterne;

export function parseRegoleIgnorati(righe: string[]): RegoleIgnorati {
  return parseRegoleInterne(righe);
}

export function eMittenteIgnorato(from: string, regole: RegoleIgnorati): boolean {
  return eMittenteInterno(from, regole);
}
