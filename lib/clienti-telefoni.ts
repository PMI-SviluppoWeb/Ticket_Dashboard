import "server-only";
import { db } from "./db";
import { getCliente } from "./clienti";
import { normalizzaTelefono } from "./contatti";
import { cifreTelefono, telefonoChiave } from "./telefoni";
import { registra } from "./registro";
import type { Cliente, TelefonoCliente } from "./types";

// Corrispondenze locali numero di telefono -> anagrafica Arca. Stesso pattern
// di lib/clienti-contatti.ts per le email: nessuna scrittura su Arca.

function clienteArca(cliente: Cliente): boolean {
  return Boolean(cliente.attivo && String(cliente.arca_cd_cf ?? "").trim());
}

function aTelefono(row: unknown): TelefonoCliente | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id ?? ""),
    cliente_id: String(r.cliente_id ?? ""),
    telefono: String(r.telefono ?? ""),
    telefono_chiave: String(r.telefono_chiave ?? ""),
    note: r.note != null ? String(r.note) : null,
    data_creazione: String(r.data_creazione ?? ""),
    data_aggiornamento: String(r.data_aggiornamento ?? ""),
  };
}

const SELECT_TELEFONI = `SELECT id, cliente_id, telefono, telefono_chiave, note,
  data_creazione, data_aggiornamento FROM clienti_telefoni`;

export async function listTelefoniCliente(clienteId: string): Promise<TelefonoCliente[]> {
  const rows = await db
    .prepare(`${SELECT_TELEFONI} WHERE cliente_id = ? ORDER BY data_creazione ASC`)
    .all(clienteId);
  return rows.map((r) => aTelefono(r)).filter((t): t is TelefonoCliente => Boolean(t));
}

export async function getTelefonoCliente(id: string): Promise<TelefonoCliente | null> {
  const row = await db.prepare(`${SELECT_TELEFONI} WHERE id = ?`).get(id);
  return aTelefono(row);
}

async function telefonoPerChiave(chiave: string): Promise<TelefonoCliente | null> {
  const row = await db
    .prepare(`${SELECT_TELEFONI} WHERE telefono_chiave = ? LIMIT 1`)
    .get(chiave);
  return aTelefono(row);
}

export type EsitoTelefonoCliente =
  | { ok: true; telefono: TelefonoCliente; spostato?: boolean }
  | {
      ok: false;
      status: number;
      error: string;
      conflitto?: { cliente_id: string; ragione_sociale: string };
    };

export async function aggiungiTelefonoCliente(input: {
  clienteId: string;
  telefono: string;
  note?: string | null;
  operatoreId?: string | null;
  sovrascrivi?: boolean;
}): Promise<EsitoTelefonoCliente> {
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

  const chiave = telefonoChiave(input.telefono);
  if (!chiave || cifreTelefono(input.telefono).length < 6) {
    return { ok: false, status: 400, error: "Numero di telefono non valido." };
  }
  const telefono = normalizzaTelefono(input.telefono);
  const note = input.note?.trim() ? input.note.trim().slice(0, 2000) : null;
  const now = new Date().toISOString();

  const esistente = await telefonoPerChiave(chiave);
  if (esistente) {
    if (esistente.cliente_id === cliente.id) {
      await db
        .prepare(
          `UPDATE clienti_telefoni
           SET telefono = @telefono, note = COALESCE(@note, note),
               data_aggiornamento = @now
           WHERE id = @id`
        )
        .run({ id: esistente.id, telefono, note, now });
      const aggiornato = await getTelefonoCliente(esistente.id);
      return { ok: true, telefono: aggiornato ?? esistente };
    }

    if (!input.sovrascrivi) {
      const attuale = await getCliente(esistente.cliente_id);
      return {
        ok: false,
        status: 409,
        error: `Il numero ${telefono} è già collegato a ${attuale?.ragione_sociale ?? "un'altra anagrafica"}.`,
        conflitto: {
          cliente_id: esistente.cliente_id,
          ragione_sociale: attuale?.ragione_sociale ?? "",
        },
      };
    }

    const precedente = await getCliente(esistente.cliente_id);
    await db
      .prepare(
        `UPDATE clienti_telefoni
         SET cliente_id = @clienteId, telefono = @telefono, note = @note,
             data_aggiornamento = @now
         WHERE id = @id`
      )
      .run({ id: esistente.id, clienteId: cliente.id, telefono, note, now });
    const spostato = await getTelefonoCliente(esistente.id);
    await registra({
      operatoreId: input.operatoreId ?? null,
      origine: input.operatoreId ? "utente" : "sistema",
      azione: "cliente.telefono_spostato",
      entita: "cliente",
      entitaId: cliente.id,
      dettagli: {
        telefono_id: esistente.id,
        telefono,
        da_cliente_id: esistente.cliente_id,
        da_ragione_sociale: precedente?.ragione_sociale ?? null,
        a_cliente_id: cliente.id,
        a_ragione_sociale: cliente.ragione_sociale,
      },
    });
    return { ok: true, telefono: spostato ?? esistente, spostato: true };
  }

  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO clienti_telefoni
         (id, cliente_id, telefono, telefono_chiave, note, data_creazione, data_aggiornamento)
       VALUES (@id, @clienteId, @telefono, @chiave, @note, @now, @now)`
    )
    .run({ id, clienteId: cliente.id, telefono, chiave, note, now });

  await registra({
    operatoreId: input.operatoreId ?? null,
    origine: input.operatoreId ? "utente" : "sistema",
    azione: "cliente.telefono_collegato",
    entita: "cliente",
    entitaId: cliente.id,
    dettagli: {
      telefono_id: id,
      telefono,
      ragione_sociale: cliente.ragione_sociale,
      arca_cd_cf: cliente.arca_cd_cf,
    },
  });

  const salvato = await getTelefonoCliente(id);
  if (!salvato) {
    return { ok: false, status: 500, error: "Numero di telefono non salvato." };
  }
  return { ok: true, telefono: salvato };
}

export async function trovaClienteDaTelefono(
  telefono: string
): Promise<{ cliente: Cliente; telefono: TelefonoCliente } | null> {
  const chiave = telefonoChiave(telefono);
  if (!chiave) return null;
  const mappato = await telefonoPerChiave(chiave);
  if (!mappato) return null;
  const cliente = await getCliente(mappato.cliente_id);
  if (!cliente || !clienteArca(cliente)) return null;
  return { cliente, telefono: mappato };
}
