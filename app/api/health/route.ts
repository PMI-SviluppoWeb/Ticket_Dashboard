import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { valutaHeartbeat } from "@/lib/health";

// Endpoint pubblico (aggiunto a PUBLIC_PATHS nel middleware) pensato per:
//  - healthcheck docker: /api/health?scope=web (controlla solo il DB, cosi' un
//    worker fermo non fa restartare il container web);
//  - monitoraggio: /api/health (web + worker, 503 se uno dei due non e' ok).
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const scope = new URL(request.url).searchParams.get("scope");
  const adesso = Date.now();

  let dbOk = true;
  try {
    await db.prepare("SELECT 1 AS uno").get();
  } catch (err) {
    dbOk = false;
    console.error(
      "Health: database non raggiungibile:",
      err instanceof Error ? err.message : err
    );
  }

  let battito: { ultimo_battito: string } | null = null;
  let workerErrore: string | null = null;
  try {
    const riga = await db
      .prepare("SELECT ultimo_battito FROM worker_heartbeat WHERE nome = ?")
      .get("worker");
    battito = riga ? { ultimo_battito: String(riga.ultimo_battito) } : null;
  } catch {
    workerErrore = "heartbeat non disponibile";
  }

  const worker = valutaHeartbeat(battito, { adesso });
  const controllaWorker = scope !== "web";
  const ok = dbOk && (!controllaWorker || worker.stato === "ok");

  return NextResponse.json(
    {
      ok,
      db: dbOk ? "ok" : "errore",
      worker: { ...worker, errore: workerErrore },
      timestamp: new Date(adesso).toISOString(),
    },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
