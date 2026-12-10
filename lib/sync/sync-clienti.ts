import { syncConfig } from "./config";
import { syncDb } from "./db";
import { normalizzaPartitaIva } from "./filtri";
import { fetchClientiFromApi } from "./sources/api-source";

interface SyncResult {
  total: number;
  inserted: number;
  updated: number;
  skipped: number;
  // Fornitori restituiti da Arca ma esclusi dall'import (solo clienti).
  fornitoriEsclusi: number;
  // Fornitori che erano già in `clienti` e sono stati disattivati.
  fornitoriDisattivati: number;
  errors: string[];
}

/**
 * Mappa i campi grezzi dalla sorgente (SQL Server o API) al formato Turso.
 */
function mapCliente(raw: Record<string, unknown>, id: string): Record<string, unknown> {
  const fieldMap = syncConfig.source === "sql-server"
    ? syncConfig.sqlServer.fieldMap
    : syncConfig.api.fieldMap;

  const mapped: Record<string, unknown> = {
    id,
    attivo: 1,
    data_creazione: new Date().toISOString(),
  };

  for (const [tursoField, sourceField] of Object.entries(fieldMap)) {
    if (sourceField && raw[sourceField] !== undefined && raw[sourceField] !== null) {
      mapped[tursoField] = String(raw[sourceField]).trim() || null;
    } else {
      mapped[tursoField] = null;
    }
  }

  return mapped;
}

/**
 * Trova la riga locale da aggiornare, in ordine di fiducia:
 *   1. `arca_cd_cf` (cliente creato dall'app e poi inviato ad Arca: l'id locale
 *      resta CLI-xxx, non va duplicato con l'id_cf numerico);
 *   2. `id` (id_cf) per gli import Arca storici;
 *   3. partita IVA uguale su una riga senza codice Arca (riconcilia anagrafiche
 *      locali preesistenti);
 *   4. ragione sociale uguale su una riga senza codice Arca.
 */
async function trovaClienteEsistente(opts: {
  id: string;
  cdCf: string;
  ragioneSociale: string;
  partitaIva: string;
}): Promise<string | null> {
  if (opts.cdCf) {
    const byArca = await syncDb
      .prepare("SELECT id FROM clienti WHERE arca_cd_cf = :cd LIMIT 1")
      .get({ cd: opts.cdCf });
    if (byArca) return String(byArca.id);
  }

  const byId = await syncDb
    .prepare("SELECT id FROM clienti WHERE id = :id LIMIT 1")
    .get({ id: opts.id });
  if (byId) return String(byId.id);

  if (opts.partitaIva) {
    const byPiva = await syncDb
      .prepare(
        `SELECT id FROM clienti
         WHERE (arca_cd_cf IS NULL OR arca_cd_cf = '')
           AND REPLACE(REPLACE(UPPER(COALESCE(partita_iva, '')), ' ', ''), 'IT', '') = :piva
         LIMIT 1`
      )
      .get({ piva: opts.partitaIva });
    if (byPiva) return String(byPiva.id);
  }

  if (opts.ragioneSociale) {
    const byNome = await syncDb
      .prepare(
        `SELECT id FROM clienti
         WHERE (arca_cd_cf IS NULL OR arca_cd_cf = '')
           AND lower(trim(ragione_sociale)) = lower(trim(:nome))
         LIMIT 1`
      )
      .get({ nome: opts.ragioneSociale });
    if (byNome) return String(byNome.id);
  }

  return null;
}

/**
 * Inserisce un nuovo cliente in Turso.
 */
async function insertCliente(cliente: Record<string, unknown>): Promise<void> {
  const fields = Object.keys(cliente);
  const placeholders = fields.map((f) => `:${f}`);
  const sql = `INSERT INTO clienti (${fields.join(", ")}) VALUES (${placeholders.join(", ")})`;
  const args: Record<string, unknown> = {};
  for (const f of fields) args[f] = cliente[f];
  await syncDb.prepare(sql).run(args);
}

/**
 * Aggiorna un cliente esistente in Turso.
 */
async function updateCliente(id: string, cliente: Record<string, unknown>): Promise<void> {
  // Non sovrascrivere data_creazione e non azzerare campi API assenti (null)
  const fields = Object.keys(cliente).filter(
    (f) => f !== "id" && f !== "data_creazione" && cliente[f] !== null
  );
  const setClauses = fields.map((f) => `${f} = :${f}`);
  const sql = `UPDATE clienti SET ${setClauses.join(", ")} WHERE id = :id`;
  const args: Record<string, unknown> = { id };
  for (const f of fields) args[f] = cliente[f];
  await syncDb.prepare(sql).run(args);
}

/**
 * Disattiva i fornitori già presenti in `clienti` (importati da una sync
 * precedente, prima del filtro). Soft-delete: `attivo = 0`, così ticket e
 * progetti che puntano al record continuano a funzionare ma il fornitore
 * sparisce dagli elenchi.
 */
async function disattivaFornitori(ids: string[]): Promise<number> {
  const unici = Array.from(new Set(ids.filter((id) => id.trim().length > 0)));
  if (unici.length === 0) return 0;

  let disattivati = 0;
  const CHUNK = 200;
  for (let i = 0; i < unici.length; i += CHUNK) {
    const blocco = unici.slice(i, i + CHUNK);
    const placeholders = blocco.map((_, j) => `:id${j}`).join(", ");
    const args: Record<string, unknown> = {};
    blocco.forEach((id, j) => {
      args[`id${j}`] = id;
    });
    const res = await syncDb
      .prepare(
        `UPDATE clienti SET attivo = 0
         WHERE id IN (${placeholders}) AND attivo = 1`
      )
      .run(args);
    disattivati += res.changes;
  }
  return disattivati;
}

// Serializza le richieste nello stesso processo: due click ravvicinati sul
// pulsante non devono far partire due sync in parallelo. Il worker è un
// processo separato e ha la sua istanza di questo modulo.
let inCorso: Promise<SyncResult> | null = null;

/**
 * Funzione principale di sincronizzazione.
 */
export function syncClienti(): Promise<SyncResult> {
  if (inCorso) return inCorso;
  inCorso = eseguiSyncClienti().finally(() => {
    inCorso = null;
  });
  return inCorso;
}

async function eseguiSyncClienti(): Promise<SyncResult> {
  const result: SyncResult = {
    total: 0,
    inserted: 0,
    updated: 0,
    skipped: 0,
    fornitoriEsclusi: 0,
    fornitoriDisattivati: 0,
    errors: [],
  };

  // Il worker Docker parte prima di Next: la colonna potrebbe non essere
  // ancora stata creata dalla migrazione dell'app. L'ALTER è idempotente.
  try {
    await syncDb.exec("ALTER TABLE clienti ADD COLUMN arca_cd_cf TEXT");
  } catch {
    /* colonna già presente */
  }

  // Import dinamico: `mssql` non deve entrare nel bundle quando si usa l'API.
  type ModuloSql = {
    fetchClientiFromSqlServer: () => Promise<Record<string, unknown>[]>;
    closeSqlServer: () => Promise<void>;
  };
  let moduloSql: ModuloSql | null = null;

  try {
    console.log(`[sync-clienti] Recupero anagrafiche da ${syncConfig.source}...`);
    let rawClienti: Record<string, unknown>[];
    let fornitoriIds: string[] = [];

    if (syncConfig.source === "sql-server") {
      moduloSql = (await import("./sources/sql-server-source")) as ModuloSql;
      rawClienti = await moduloSql.fetchClientiFromSqlServer();
    } else {
      const esito = await fetchClientiFromApi();
      rawClienti = esito.clienti;
      fornitoriIds = esito.fornitoriIds;
      result.fornitoriEsclusi = esito.totaleFornitori;
    }

    result.total = rawClienti.length;
    console.log(`[sync-clienti] Clienti da allineare: ${result.total}`);

    // Assicura che il DB Turso sia raggiungibile prima del loop.
    await syncDb.ping();

    const idField = syncConfig.source === "sql-server"
      ? syncConfig.sqlServer.idField
      : syncConfig.api.idField;

    for (const raw of rawClienti) {
      const rawId = raw[idField];
      if (!rawId) {
        result.skipped++;
        result.errors.push(`Cliente senza ID (${idField}): ${JSON.stringify(raw)}`);
        continue;
      }

      const id = String(rawId).trim();
      const cliente = mapCliente(raw, id);
      const cdCf = String(raw.cd_cf ?? "").trim();
      const ragioneSociale = String(raw.descrizione ?? "").trim();
      const partitaIva = normalizzaPartitaIva(raw.partitaiva);

      try {
        const esistente = await trovaClienteEsistente({
          id,
          cdCf,
          ragioneSociale,
          partitaIva,
        });
        if (esistente) {
          await updateCliente(esistente, cliente);
          result.updated++;
        } else {
          await insertCliente(cliente);
          result.inserted++;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        result.errors.push(`Errore cliente ${id}: ${msg}`);
      }
    }

    // Prima il filtro, poi la pulizia: i fornitori già importati non devono
    // restare visibili come clienti. Avviene solo per la sorgente API, che è
    // l'unica a distinguere clienti e fornitori.
    if (fornitoriIds.length > 0) {
      result.fornitoriDisattivati = await disattivaFornitori(fornitoriIds);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    result.errors.push(`Errore fatale: ${msg}`);
  } finally {
    if (moduloSql) await moduloSql.closeSqlServer();
  }

  return result;
}

/**
 * Stampa il report di sincronizzazione.
 */
export function printReport(result: SyncResult): void {
  console.log("\n" + "=".repeat(50));
  console.log("  REPORT SINCRONIZZAZIONE ANAGRAFICHE CLIENTI");
  console.log("=".repeat(50));
  console.log(`  Clienti da Arca:         ${result.total}`);
  console.log(`  Nuovi inseriti:          ${result.inserted}`);
  console.log(`  Aggiornati:              ${result.updated}`);
  console.log(`  Saltati (senza ID):      ${result.skipped}`);
  console.log(`  Fornitori esclusi:       ${result.fornitoriEsclusi}`);
  console.log(`  Fornitori disattivati:   ${result.fornitoriDisattivati}`);
  console.log(`  Errori:                  ${result.errors.length}`);
  console.log("=".repeat(50));

  if (result.errors.length > 0) {
    console.log("\nErrori:");
    result.errors.forEach((e) => console.log(`  - ${e}`));
  }

  console.log("\nSincronizzazione completata.\n");
}
