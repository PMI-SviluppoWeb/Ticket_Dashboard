import { getTursoClient } from "./turso-client";
import { HEARTBEAT_INTERVAL_MS } from "./health";

// Scrittura del battito del worker. Questo modulo NON importa "server-only":
// gira sia nel processo Next sia nel worker tsx, come lib/turso-client.ts.
//
// La tabella viene creata qui al primo battito: il worker parte prima che il
// web abbia inizializzato lo schema (ensureSchema vive in lib/db.ts, che il
// worker non puo' importare), quindi non puo' dipendere da quel passaggio.

let schemaPronto: Promise<void> | null = null;

function assicuraTabella(): Promise<void> {
  if (!schemaPronto) {
    schemaPronto = getTursoClient()
      .execute(`CREATE TABLE IF NOT EXISTS worker_heartbeat (
        nome           TEXT PRIMARY KEY,
        ultimo_battito TEXT NOT NULL,
        dettagli       TEXT
      )`)
      .then(() => undefined)
      .catch((err) => {
        schemaPronto = null;
        throw err;
      });
  }
  return schemaPronto;
}

export async function battitoWorker(
  nome = "worker",
  dettagli?: Record<string, unknown>
): Promise<void> {
  await assicuraTabella();
  const adesso = new Date().toISOString();
  await getTursoClient().execute({
    sql: `INSERT INTO worker_heartbeat (nome, ultimo_battito, dettagli)
          VALUES (:nome, :ts, :dettagli)
          ON CONFLICT (nome) DO UPDATE SET
            ultimo_battito = :ts,
            dettagli = :dettagli`,
    args: {
      nome,
      ts: adesso,
      dettagli: dettagli ? JSON.stringify(dettagli) : null,
    },
  });
}

// Avvia il battito periodico e lo scrive subito. Restituisce la funzione di
// stop per gli shutdown puliti e nei test. Un errore di rete non deve fermare
// i worker: si logga una volta e si riprova al giro successivo.
export function avviaBattitoWorker(
  nome = "worker",
  dettagli?: Record<string, unknown>
): () => void {
  let fermo = false;
  let erroreSegnalato = false;

  const scrivi = () => {
    if (fermo) return;
    battitoWorker(nome, dettagli).catch((err) => {
      if (!erroreSegnalato) {
        erroreSegnalato = true;
        console.error(
          "Heartbeat worker non scritto:",
          err instanceof Error ? err.message : err
        );
      }
    });
  };

  scrivi();
  const timer = setInterval(scrivi, HEARTBEAT_INTERVAL_MS);
  // Non deve essere il timer a tenere vivo il processo: lo fanno i worker.
  timer.unref?.();

  return () => {
    fermo = true;
    clearInterval(timer);
  };
}
