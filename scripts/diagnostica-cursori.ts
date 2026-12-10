import { config } from "dotenv";
import { resolve } from "node:path";
import { ImapFlow } from "imapflow";
import { caselleAbilitatePerWorker } from "../lib/caselle-worker";

// ===========================================================================
// Diagnostica del cursore IMAP delle caselle configurate.
//
// Sola lettura: elenca UIDVALIDITY, cursore salvato, max UID reale e quante
// email sono "davanti" al cursore. Serve a scoprire il caso in cui il cursore
// salvato e' oltre il massimo della casella (worker fermo per sempre).
//
//   npm run diagnostica-cursori
// ===========================================================================

config({ path: resolve(process.cwd(), ".env.local") });
config({ path: resolve(process.cwd(), ".env") });

async function main() {
  const caselle = await caselleAbilitatePerWorker();
  if (caselle.length === 0) {
    console.log("Nessuna casella IMAP abilitata.");
    return;
  }

  let anomalie = 0;

  for (const c of caselle) {
    const client = new ImapFlow({
      host: c.imap.host,
      port: c.imap.port,
      secure: c.imap.secure,
      auth: { user: c.imap.user, pass: c.imap.pass },
      logger: false,
      tls: c.tlsNonVerificato ? { rejectUnauthorized: false } : undefined,
    });

    try {
      await client.connect();
      const lock = await client.getMailboxLock("INBOX");
      try {
        const mailbox = client.mailbox as unknown as
          | { uidValidity?: number | bigint; exists?: number }
          | false
          | null
          | undefined;
        const uidValiditaServer = mailbox
          ? Number(mailbox.uidValidity ?? 0) || null
          : null;
        const res = await client.search({ all: true });
        const all = res === false ? [] : res;
        const maxUid = all.length ? Math.max(...all) : 0;
        const cursore = c.ultimoUid ?? 0;
        const daProcessare = all.filter((uid) => uid > cursore).length;
        const validitaDiversa =
          c.uidValidita != null &&
          uidValiditaServer != null &&
          c.uidValidita !== uidValiditaServer;

        console.log(`\n${c.indirizzo}`);
        console.log(`  messaggi INBOX:   ${mailbox ? mailbox.exists : "?"}`);
        console.log(`  UIDVALIDITY DB:   ${c.uidValidita ?? "—"}`);
        console.log(`  UIDVALIDITY srv:  ${uidValiditaServer ?? "—"}`);
        console.log(`  cursore salvato:  ${cursore}`);
        console.log(`  max UID casella:  ${maxUid}`);
        console.log(`  UID > cursore:    ${daProcessare}`);

        // Mostra le prime email non processate: se il worker è fermo su una
        // di queste, il soggetto/mittente rende immediato capire quale.
        const davanti = all.filter((uid) => uid > cursore).slice(0, 5);
        if (davanti.length > 0) {
          console.log("  Prime email non processate:");
          for (const uid of davanti) {
            const msg = await client.fetchOne(uid, {
              envelope: true,
              uid: true,
            });
            if (!msg) continue;
            console.log(
              `    UID ${uid} | ${msg.envelope?.date?.toISOString() ?? "?"} | ` +
                `${msg.envelope?.from?.[0]?.address ?? "?"} | ` +
                `${msg.envelope?.subject ?? "(nessun oggetto)"}`
            );
          }
        }

        if (validitaDiversa) {
          anomalie += 1;
          console.warn("  ATTENZIONE: UIDVALIDITY diversa. Il worker azzerera' il cursore.");
        }
        if (cursore > maxUid) {
          anomalie += 1;
          console.warn(
            "  ATTENZIONE: cursore oltre il massimo. Il worker e' fermo; " +
              "riallineare manualmente il cursore e recuperare le email."
          );
        }
      } finally {
        lock.release();
        await client.logout();
      }
    } catch (err) {
      anomalie += 1;
      console.error(
        `  ERRORE connessione: ${err instanceof Error ? err.message : err}`
      );
    }
  }

  console.log(
    anomalie === 0
      ? "\nNessuna anomalia rilevata."
      : `\n${anomalie} anomalia/e rilevata/e.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
