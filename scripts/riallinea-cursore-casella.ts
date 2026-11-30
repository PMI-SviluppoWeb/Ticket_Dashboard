import { config } from "dotenv";
import { resolve } from "node:path";
import { getTursoClient } from "../lib/turso-client";

// ===========================================================================
// Riallinea manualmente il cursore UID di una casella IMAP.
//
// USARE CON Cautela: impostare il cursore troppo indietro fa riprocessare
// email vecchie (il webhook deduplica per message-id, ma possono partire
// autorisposte). Impostarlo a -1 o a un UID sbagliato puo' far saltare email.
//
// Uso:
//   npx tsx scripts/riallinea-cursore-casella.ts \
//     --email assistenza@pmisoftware.it --uid 1751
//   ... aggiungere --conferma per scrivere davvero.
// ===========================================================================

config({ path: resolve(process.cwd(), ".env.local") });
config({ path: resolve(process.cwd(), ".env") });

function arg(nome: string): string | undefined {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg("email");
  const uidRaw = arg("uid");
  const conferma = process.argv.includes("--conferma");

  if (!email || uidRaw === undefined) {
    console.error(
      "Uso: npx tsx scripts/riallinea-cursore-casella.ts --email <indirizzo> --uid <numero> [--conferma]"
    );
    process.exit(1);
  }
  const uid = Number.parseInt(uidRaw, 10);
  if (!Number.isFinite(uid) || uid < 0) {
    console.error("UID non valido:", uidRaw);
    process.exit(1);
  }

  const db = getTursoClient();
  const riga = await db.execute({
    sql: "SELECT id, indirizzo, ultimo_uid, uid_validita FROM caselle_email WHERE indirizzo = ?",
    args: [email],
  });
  const c = riga.rows[0];
  if (!c) {
    console.error("Casella non trovata:", email);
    process.exit(1);
  }

  console.log("Casella:", c.indirizzo, "id:", c.id);
  console.log("Cursore attuale:", c.ultimo_uid ?? "—");
  console.log("UIDVALIDITY:", c.uid_validita ?? "—");
  console.log("Nuovo cursore:", uid);

  if (!conferma) {
    console.log("\nDRY-RUN: nessuna modifica. Aggiungi --conferma per scrivere.");
    return;
  }

  await db.execute({
    sql: `UPDATE caselle_email
          SET ultimo_uid = @uid, data_aggiornamento = @now
          WHERE id = @id`,
    args: {
      uid,
      now: new Date().toISOString(),
      id: String(c.id),
    },
  });
  console.log("\nCursore aggiornato.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
