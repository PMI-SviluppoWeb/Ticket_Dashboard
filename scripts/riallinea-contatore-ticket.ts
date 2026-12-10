import { config } from "dotenv";
import { resolve } from "node:path";
import { getTursoClient } from "../lib/turso-client";

// ===========================================================================
// Riallinea il contatore dei ticket al massimo numero già presente.
//
// Se `impostazioni.contatore_ticket` è dietro rispetto a `TICK-xxxxxx`
// esistente (ticket creati da script, import o test diretti), il prossimo
// INSERT prova a riusare un numero e fallisce sul vincolo UNIQUE: il ticket
// non viene creato e il webhook/email va in errore.
//
// Uso:
//   npx tsx scripts/riallinea-contatore-ticket.ts          # dry-run
//   npx tsx scripts/riallinea-contatore-ticket.ts --conferma
// ===========================================================================

config({ path: resolve(process.cwd(), ".env.local") });
config({ path: resolve(process.cwd(), ".env") });

async function main() {
  const conferma = process.argv.includes("--conferma");
  const db = getTursoClient();

  const contatore = await db.execute({
    sql: "SELECT valore FROM impostazioni WHERE chiave = 'contatore_ticket'",
    args: [],
  });
  const massimo = await db.execute({
    sql: `SELECT COALESCE(MAX(CAST(substr(numero, 6) AS INTEGER)), 0) AS n
          FROM tickets`,
    args: [],
  });

  const valoreContatore = Number(contatore.rows[0]?.valore ?? 0);
  const massimoNumero = Number(
    (massimo.rows[0] as unknown as { n?: number } | undefined)?.n ?? 0
  );

  console.log("Contatore attuale:", Number.isFinite(valoreContatore) ? valoreContatore : "?");
  console.log("Massimo numero ticket:", massimoNumero);

  if (massimoNumero <= valoreContatore) {
    console.log("Nessun riallineamento necessario.");
    return;
  }

  console.log(`Il contatore è dietro: andrebbe portato a ${massimoNumero}.`);
  if (!conferma) {
    console.log("DRY-RUN: nessuna modifica. Aggiungi --conferma per scrivere.");
    return;
  }

  await db.execute({
    sql: `INSERT INTO impostazioni (chiave, valore, data_aggiornamento)
          VALUES ('contatore_ticket', @valore, @ts)
          ON CONFLICT (chiave) DO UPDATE SET
            valore = @valore,
            data_aggiornamento = @ts`,
    args: { valore: String(massimoNumero), ts: new Date().toISOString() },
  });
  console.log(`Contatore aggiornato a ${massimoNumero}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
