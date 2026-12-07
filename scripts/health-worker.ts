import { config as loadEnv } from "dotenv";
import { resolve } from "path";
import { getTursoClient } from "../lib/turso-client";
import { valutaHeartbeat } from "../lib/health";

// Healthcheck del container worker: legge (NON riscrive) il battito e esce
// con codice 0 solo se e' fresco. Se il loop si e' fermato, Docker marca il
// servizio unhealthy e `docker compose up --wait` fallisce il deploy.

loadEnv({ path: resolve(__dirname, "../.env.local") });
loadEnv({ path: resolve(__dirname, "../.env") });

async function main() {
  const { rows } = await getTursoClient().execute(
    "SELECT ultimo_battito FROM worker_heartbeat WHERE nome = 'worker'"
  );
  const battito = rows[0]
    ? { ultimo_battito: String(rows[0].ultimo_battito) }
    : null;
  const esito = valutaHeartbeat(battito);

  if (esito.stato !== "ok") {
    console.error(
      `Heartbeat worker: ${esito.stato}` +
        (esito.eta_secondi === null ? "" : ` (${esito.eta_secondi}s)`)
    );
    process.exit(1);
  }

  console.log(
    `Heartbeat worker: ok` +
      (esito.eta_secondi === null ? "" : ` (${esito.eta_secondi}s)`)
  );
}

main().catch((err) => {
  console.error(
    "Healthcheck worker fallito:",
    err instanceof Error ? err.message : err
  );
  process.exit(1);
});
