import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { getTursoClient } from "../lib/turso-client";
import { eTicketGenericoLegacy } from "../lib/richieste-contatto-core";
import { dataOraMs } from "../lib/tempo";

// ===========================================================================
// Migra i vecchi ticket "Generico" del centralino nelle richieste di contatto.
//
// Il webhook Retell creava un ticket con tutti i campi "Generico" quando una
// chiamata non lasciava una descrizione. Ora quelle chiamate diventano avvisi
// in `richieste_contatto`. Questo script una tantum:
//   - copia i ticket chiaramente generici negli avvisi;
//   - tiene lo stato: ticket aperti -> DA_GESTIRE, chiusi -> GESTITA;
//   - nasconde il ticket con `eliminato_il` (nessuna cancellazione fisica);
//   - rimuove le vecchie notifiche collegate al ticket migrato.
//
// Uso:
//   npx tsx scripts/migra-ticket-generici.ts             # dry-run
//   npx tsx scripts/migra-ticket-generici.ts --conferma
//
// Prerequisito: l'app aggiornata ha gia' creato la tabella (un accesso all'app
// o un riavvio basta). Eseguire un backup prima di --conferma.
// ===========================================================================

config({ path: resolve(process.cwd(), ".env.local") });
config({ path: resolve(process.cwd(), ".env") });

interface RigaTicket extends Record<string, unknown> {
  id: string;
  numero: string;
  stato: string;
  canale: string | null;
  cliente: string | null;
  contatto: string | null;
  modulo_software: string | null;
  sommario_problema: string | null;
  descrizione_dettagliata: string | null;
  telefono: string | null;
  telefono_chiamante: string | null;
  creato_il: string | null;
  data_creazione: string | null;
  chiuso_il: string | null;
  data_chiusura: string | null;
}

function timestampTicket(r: RigaTicket): string {
  const ms =
    dataOraMs(r.creato_il) ??
    dataOraMs(r.data_creazione) ??
    Date.now();
  return new Date(ms).toISOString();
}

function timestampChiusura(r: RigaTicket): string | null {
  const ms = dataOraMs(r.chiuso_il) ?? dataOraMs(r.data_chiusura);
  return ms === null ? null : new Date(ms).toISOString();
}

async function main() {
  const conferma = process.argv.includes("--conferma");
  const db = getTursoClient();

  const risultato = await db.execute({
    sql: `SELECT id, numero, stato, canale, cliente, contatto, modulo_software,
                 sommario_problema, descrizione_dettagliata, telefono,
                 telefono_chiamante, creato_il, data_creazione, chiuso_il,
                 data_chiusura
          FROM tickets
          WHERE eliminato_il IS NULL
            AND canale = 'telefono'
          ORDER BY COALESCE(creato_il, data_creazione) ASC`,
    args: [],
  });

  const candidati = (risultato.rows as unknown as RigaTicket[]).filter((r) =>
    eTicketGenericoLegacy(r)
  );

  console.log(`Ticket "Generico" trovati: ${candidati.length}`);
  for (const r of candidati) {
    const chiuso = !["NUOVO", "IN_CORSO", "RISOLTO"].includes(r.stato);
    console.log(
      `  ${r.numero} · ${r.telefono_chiamante || r.telefono || "n/d"} · ${r.creato_il || r.data_creazione || "?"} · ${
        chiuso ? "gestita" : "da gestire"
      }`
    );
  }

  if (candidati.length === 0) {
    console.log("Nessuna migrazione necessaria.");
    return;
  }

  if (!conferma) {
    console.log("DRY-RUN: nessuna modifica. Aggiungi --conferma per scrivere.");
    return;
  }

  const adesso = new Date().toISOString();
  let migrate = 0;
  for (const r of candidati) {
    const chiuso = !["NUOVO", "IN_CORSO", "RISOLTO"].includes(r.stato);
    const creato = timestampTicket(r);
    const gestitoIl = chiuso ? timestampChiusura(r) ?? creato : null;
    const telefono = r.telefono_chiamante || r.telefono || null;
    const idRichiesta = randomUUID();
    const messaggio = `Chiamata generica migrata dal ticket ${r.numero}.`;

    await db.batch(
      [
        {
          sql: `INSERT OR IGNORE INTO richieste_contatto
                  (id, canale, telefono, nome, messaggio, origine, riferimento,
                   stato, gestito_il, ticket_origine_id, creato_il, aggiornato_il)
                VALUES (?, 'telefono', ?, NULL, ?, 'migrazione', ?, ?, ?, ?, ?, ?)`,
          args: [
            idRichiesta,
            telefono,
            messaggio,
            r.id,
            chiuso ? "GESTITA" : "DA_GESTIRE",
            gestitoIl,
            r.id,
            creato,
            adesso,
          ],
        },
        {
          sql: `UPDATE tickets
                SET eliminato_il = ?, aggiornato_il = ?
                WHERE id = ? AND eliminato_il IS NULL`,
          args: [adesso, adesso, r.id],
        },
        {
          sql: `DELETE FROM notifications WHERE ticket_id = ?`,
          args: [r.id],
        },
      ],
      "write"
    );
    migrate += 1;
  }

  console.log(`Migrazione completata: ${migrate} ticket spostati nelle richieste di contatto.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
