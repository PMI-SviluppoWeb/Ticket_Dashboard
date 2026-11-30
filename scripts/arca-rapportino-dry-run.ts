import { createClient } from "@libsql/client";
import * as dotenv from "dotenv";
import { resolve } from "node:path";
import { costruisciPayloadArca } from "../lib/arca-rapportini-payload";
import type { Rapportino } from "../lib/types";

// ===========================================================================
// Dry-run del payload CreateDocEng. NON invia nulla ad Arca.
//
// Uso:
//   npx tsx scripts/arca-rapportino-dry-run.ts <id-o-numero-rapportino>
//
// Utile per controllare cd_cf, data documento, righe e quantita' prima di
// configurare l'invio reale. Legge solo il DB dell'app.
// ===========================================================================

dotenv.config({ path: resolve(process.cwd(), ".env.local") });
dotenv.config({ path: resolve(process.cwd(), ".env") });

function client() {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) throw new Error("TURSO_DATABASE_URL mancante.");
  return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
}

async function main() {
  const chiave = process.argv[2];
  if (!chiave) {
    console.error("Uso: npx tsx scripts/arca-rapportino-dry-run.ts <id-o-numero>");
    process.exit(1);
  }

  const db = client();
  const risultato = await db.execute({
    sql: "SELECT * FROM rapportini WHERE id = ? OR numero = ? LIMIT 1",
    args: [chiave, chiave],
  });
  const row = risultato.rows[0];
  if (!row) {
    console.error("Rapportino non trovato:", chiave);
    process.exit(1);
  }

  const r = {
    ...(row as unknown as Rapportino),
    voci: JSON.parse(String(row.voci ?? "[]")),
  } as Rapportino;

  let cdCf = (r.arca_cd_cf ?? "").trim();
  if (!cdCf && r.cliente_id) {
    const cliente = await db.execute({
      sql: "SELECT arca_cd_cf FROM clienti WHERE id = ? LIMIT 1",
      args: [r.cliente_id],
    });
    cdCf = String(cliente.rows[0]?.arca_cd_cf ?? "").trim();
  }

  const esito = costruisciPayloadArca(
    { ...r, arca_cd_cf: cdCf || null },
    {
      cdDo: process.env.ARCA_RAPPORTINO_CD_DO || "V05",
      articolo: process.env.ARCA_RAPPORTINO_ARTICOLO || "INT",
      prezzo: Number.parseFloat(process.env.ARCA_RAPPORTINO_PREZZO ?? "") || null,
    }
  );

  console.log(JSON.stringify({ rapportino: r.numero, cd_cf: cdCf || null, esito }, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
