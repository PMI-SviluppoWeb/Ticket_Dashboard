import "server-only";
import { db } from "./db";
import { getCliente } from "./clienti";
import { normalizzaEmail } from "./email-interni";
import { registra } from "./registro";
import type {
  Cliente,
  CollegamentoClienteArca,
  ContattoCliente,
  OrigineCollegamentoCliente,
} from "./types";

// Corrispondenze locali contatto email -> anagrafica Arca. Non viene mai
// scritto nulla sul database Arca: tutto vive in clienti_contatti / tickets.
const DOMINI_PERSONALI = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.it",
  "yahoo.com",
  "hotmail.it",
  "hotmail.com",
  "outlook.it",
  "outlook.com",
  "live.it",
  "live.com",
  "libero.it",
  "virgilio.it",
  "tiscali.it",
  "icloud.com",
  "me.com",
]);

export function emailContattoValida(email: string): string | null {
  const normalizzata = normalizzaEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizzata)) return null;
  return normalizzata;
}

function clienteArca(cliente: Cliente): boolean {
  return Boolean(cliente.attivo && String(cliente.arca_cd_cf ?? "").trim());
}

function aContatto(row: unknown): ContattoCliente | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id ?? ""),
    cliente_id: String(r.cliente_id ?? ""),
    email: String(r.email ?? ""),
    nome: r.nome != null ? String(r.nome) : null,
    note: r.note != null ? String(r.note) : null,
    data_creazione: String(r.data_creazione ?? ""),
    data_aggiornamento: String(r.data_aggiornamento ?? ""),
  };
}

const SELECT_CONTATTI = `SELECT id, cliente_id, email, nome, note,
  data_creazione, data_aggiornamento FROM clienti_contatti`;

export async function listContattiCliente(clienteId: string): Promise<ContattoCliente[]> {
  const rows = await db
    .prepare(`${SELECT_CONTATTI} WHERE cliente_id = ? ORDER BY email ASC`)
    .all(clienteId);
  return rows.map((r) => aContatto(r)).filter((c): c is ContattoCliente => Boolean(c));
}

export async function getContattoCliente(id: string): Promise<ContattoCliente | null> {
  const row = await db.prepare(`${SELECT_CONTATTI} WHERE id = ?`).get(id);
  return aContatto(row);
}

async function contattoPerEmail(email: string): Promise<ContattoCliente | null> {
  const row = await db.prepare(`${SELECT_CONTATTI} WHERE email = ?`).get(email);
  return aContatto(row);
}

export type EsitoContattoCliente =
  | { ok: true; contatto: ContattoCliente; spostato?: boolean }
  | {
      ok: false;
      status: number;
      error: string;
      conflitto?: { cliente_id: string; ragione_sociale: string };
    };

export async function aggiungiContattoCliente(input: {
  clienteId: string;
  email: string;
  nome?: string | null;
  note?: string | null;
  operatoreId?: string | null;
  sovrascrivi?: boolean;
}): Promise<EsitoContattoCliente> {
  const cliente = await getCliente(input.clienteId);
  if (!cliente) {
    return { ok: false, status: 404, error: "Cliente non trovato." };
  }
  if (!cliente.attivo) {
    return { ok: false, status: 400, error: "Il cliente è disattivato." };
  }
  if (!clienteArca(cliente)) {
    return {
      ok: false,
      status: 400,
      error: "Il cliente non è collegato ad un'anagrafica Arca: invialo prima ad Arca.",
    };
  }

  const email = emailContattoValida(input.email);
  if (!email) {
    return { ok: false, status: 400, error: "Indirizzo email non valido." };
  }
  const nome = input.nome?.trim() ? input.nome.trim().slice(0, 200) : null;
  const note = input.note?.trim() ? input.note.trim().slice(0, 2000) : null;
  const now = new Date().toISOString();

  const esistente = await contattoPerEmail(email);
  if (esistente) {
    if (esistente.cliente_id === cliente.id) {
      await db
        .prepare(
          `UPDATE clienti_contatti
           SET nome = COALESCE(@nome, nome), note = COALESCE(@note, note),
               data_aggiornamento = @now
           WHERE id = @id`
        )
        .run({ id: esistente.id, nome, note, now });
      const aggiornato = await getContattoCliente(esistente.id);
      return { ok: true, contatto: aggiornato ?? esistente };
    }

    if (!input.sovrascrivi) {
      const attuale = await getCliente(esistente.cliente_id);
      return {
        ok: false,
        status: 409,
        error: `L'indirizzo ${email} è già collegato a ${attuale?.ragione_sociale ?? "un'altra anagrafica"}.`,
        conflitto: {
          cliente_id: esistente.cliente_id,
          ragione_sociale: attuale?.ragione_sociale ?? "",
        },
      };
    }

    const precedente = await getCliente(esistente.cliente_id);
    await db
      .prepare(
        `UPDATE clienti_contatti
         SET cliente_id = @clienteId, nome = @nome, note = @note,
             data_aggiornamento = @now
         WHERE id = @id`
      )
      .run({ id: esistente.id, clienteId: cliente.id, nome, note, now });
    const spostato = await getContattoCliente(esistente.id);
    await registra({
      operatoreId: input.operatoreId ?? null,
      origine: input.operatoreId ? "utente" : "sistema",
      azione: "cliente.contatto_spostato",
      entita: "cliente",
      entitaId: cliente.id,
      dettagli: {
        contatto_id: esistente.id,
        email,
        da_cliente_id: esistente.cliente_id,
        da_ragione_sociale: precedente?.ragione_sociale ?? null,
        a_cliente_id: cliente.id,
        a_ragione_sociale: cliente.ragione_sociale,
      },
    });
    return { ok: true, contatto: spostato ?? esistente, spostato: true };
  }

  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO clienti_contatti
         (id, cliente_id, email, nome, note, data_creazione, data_aggiornamento)
       VALUES (@id, @clienteId, @email, @nome, @note, @now, @now)`
    )
    .run({ id, clienteId: cliente.id, email, nome, note, now });

  await registra({
    operatoreId: input.operatoreId ?? null,
    origine: input.operatoreId ? "utente" : "sistema",
    azione: "cliente.contatto_collegato",
    entita: "cliente",
    entitaId: cliente.id,
    dettagli: {
      contatto_id: id,
      email,
      ragione_sociale: cliente.ragione_sociale,
      arca_cd_cf: cliente.arca_cd_cf,
    },
  });

  const contatto = await getContattoCliente(id);
  if (!contatto) {
    return { ok: false, status: 500, error: "Contatto non salvato." };
  }
  return { ok: true, contatto };
}

export async function eliminaContattoCliente(
  clienteId: string,
  contattoId: string,
  operatoreId?: string | null
): Promise<boolean> {
  const contatto = await getContattoCliente(contattoId);
  if (!contatto || contatto.cliente_id !== clienteId) return false;
  const res = await db
    .prepare("DELETE FROM clienti_contatti WHERE id = ? AND cliente_id = ?")
    .run([contattoId, clienteId]);
  if (res.changes <= 0) return false;
  await registra({
    operatoreId: operatoreId ?? null,
    origine: operatoreId ? "utente" : "sistema",
    azione: "cliente.contatto_rimosso",
    entita: "cliente",
    entitaId: clienteId,
    dettagli: { contatto_id: contattoId, email: contatto.email },
  });
  return true;
}

// Risoluzione mittente → anagrafica, usata dal webhook email e dal pannello
// Cliente del ticket:
//  1. corrispondenza locale esatta in clienti_contatti (solo anagrafiche Arca
//     attive);
//  2. email anagrafica in clienti.email;
//  3. dominio univoco in clienti.email (esclusi i provider personali).
export async function trovaClienteDaEmail(
  email: string
): Promise<{
  cliente: Cliente;
  arca: boolean;
  origine: OrigineCollegamentoCliente;
  contatto: ContattoCliente | null;
} | null> {
  const pulita = String(email ?? "").trim().toLowerCase();
  if (!pulita || !pulita.includes("@")) return null;
  const normalizzata = normalizzaEmail(pulita);

  const mappingRow = (await db
    .prepare(
      `SELECT id, cliente_id FROM clienti_contatti WHERE email = ? LIMIT 1`
    )
    .get(normalizzata)) as { id?: string; cliente_id?: string } | undefined;
  if (mappingRow?.id) {
    const contatto = await getContattoCliente(String(mappingRow.id));
    const cliente = await getCliente(String(mappingRow.cliente_id));
    if (contatto && cliente && clienteArca(cliente)) {
      return { cliente, arca: true, origine: "contatto", contatto };
    }
  }

  const esatto = (await db
    .prepare(
      "SELECT id FROM clienti WHERE lower(email) = ? AND attivo = 1 LIMIT 1"
    )
    .get(pulita)) as { id?: string } | undefined;
  if (esatto?.id) {
    const cliente = await getCliente(String(esatto.id));
    if (cliente) {
      return {
        cliente,
        arca: Boolean(String(cliente.arca_cd_cf ?? "").trim()),
        origine: "email",
        contatto: null,
      };
    }
  }

  const dominio = pulita.split("@")[1] ?? "";
  if (!dominio || DOMINI_PERSONALI.has(dominio)) return null;
  const righe = (await db
    .prepare(
      "SELECT id FROM clienti WHERE lower(email) LIKE ? AND attivo = 1 LIMIT 2"
    )
    .all(`%@${dominio}`)) as unknown as Array<{ id: string }>;
  if (righe.length !== 1) return null;
  const cliente = await getCliente(String(righe[0].id));
  if (!cliente) return null;
  return {
    cliente,
    arca: Boolean(String(cliente.arca_cd_cf ?? "").trim()),
    origine: "dominio",
    contatto: null,
  };
}

export async function risolviCollegamentoTicket(opts: {
  clienteId?: string | null;
  email?: string | null;
}): Promise<CollegamentoClienteArca | null> {
  if (opts.clienteId) {
    const cliente = await getCliente(opts.clienteId);
    if (cliente) {
      let contatto: ContattoCliente | null = null;
      if (opts.email) {
        const email = emailContattoValida(opts.email);
        if (email) {
          const trovato = await contattoPerEmail(email);
          if (trovato?.cliente_id === cliente.id) contatto = trovato;
        }
      }
      return {
        cliente,
        arca: Boolean(String(cliente.arca_cd_cf ?? "").trim()) && cliente.attivo,
        origine: "cliente_id",
        contatto,
      };
    }
  }
  if (opts.email) {
    return trovaClienteDaEmail(opts.email);
  }
  return null;
}
