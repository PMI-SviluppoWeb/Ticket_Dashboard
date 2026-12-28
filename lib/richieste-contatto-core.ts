import type { StatoRichiestaContatto } from "./types";

export const STATI_RICHIESTA_CONTATTO: StatoRichiestaContatto[] = [
  "DA_GESTIRE",
  "GESTITA",
];

export function statoRichiestaContattoValido(valore: unknown): valore is StatoRichiestaContatto {
  return typeof valore === "string" && (STATI_RICHIESTA_CONTATTO as string[]).includes(valore);
}

export function telefonoHref(telefono: string | null | undefined): string | null {
  if (!telefono) return null;
  const pulito = telefono.replace(/[^\d+]/g, "").replace(/\+/g, "");
  if (!pulito) return null;
  return `tel:${telefono.trim().startsWith("+") ? "+" : ""}${pulito}`;
}

export interface TicketGenericoLegacy {
  canale: string | null;
  cliente: string | null;
  contatto: string | null;
  modulo_software: string | null;
  sommario_problema: string | null;
  descrizione_dettagliata: string | null;
}

const normalizza = (valore: string | null | undefined) =>
  (valore ?? "").trim().toLowerCase();

// Predicato stretto per i soli ticket creati dal fallback del webhook Retell:
// tutti i campi descrittivi sono "Generico" e il canale e' il telefono.
// Un ticket reale puo' avere modulo "Generico", ma non tutti i campi vuoti.
export function eTicketGenericoLegacy(t: TicketGenericoLegacy): boolean {
  return (
    normalizza(t.canale) === "telefono" &&
    normalizza(t.cliente) === "generico" &&
    normalizza(t.contatto) === "generico" &&
    normalizza(t.modulo_software) === "generico" &&
    normalizza(t.sommario_problema) === "generico" &&
    normalizza(t.descrizione_dettagliata) === "generico"
  );
}
