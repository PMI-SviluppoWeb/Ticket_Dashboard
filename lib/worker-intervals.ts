import { getTursoClient } from "./turso-client";

// ===========================================================================
// Intervalli di polling del worker, modificabili dall'app.
//
// I valori vivono nella tabella `impostazioni` (chiave `worker_polling`) e sono
// letti dal worker a ogni ciclo: una modifica da Admin → Email si applica entro
// ~1 minuto, senza riavviare il container. Le variabili d'ambiente restano
// solo come fallback per installazioni nuove o DB non raggiungibile.
//
// Il modulo NON importa "server-only": lo usa anche il worker (processo Node
// separato) tramite getTursoClient.
// ===========================================================================

export interface WorkerPolling {
  imapMs: number;
  gmailMs: number;
  calendarioMs: number;
  syncClientiMs: number;
  escalationMs: number;
}

export const CHIAVE_WORKER_POLLING = "worker_polling";
const CACHE_MS = 30_000;

export const LIMITI_WORKER_POLLING: Record<
  keyof WorkerPolling,
  { min: number; max: number; default: number }
> = {
  imapMs: { min: 10_000, max: 3_600_000, default: 300_000 },
  gmailMs: { min: 10_000, max: 3_600_000, default: 300_000 },
  calendarioMs: { min: 60_000, max: 86_400_000, default: 900_000 },
  syncClientiMs: { min: 60_000, max: 604_800_000, default: 21_600_000 },
  escalationMs: { min: 60_000, max: 86_400_000, default: 900_000 },
};

function numero(
  valore: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const n = Number(valore);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function daEnv(): WorkerPolling {
  return {
    imapMs: numero(
      process.env.IMAP_POLL_INTERVAL_MS,
      LIMITI_WORKER_POLLING.imapMs.default,
      LIMITI_WORKER_POLLING.imapMs.min,
      LIMITI_WORKER_POLLING.imapMs.max
    ),
    gmailMs: numero(
      process.env.GMAIL_POLL_INTERVAL_MS,
      LIMITI_WORKER_POLLING.gmailMs.default,
      LIMITI_WORKER_POLLING.gmailMs.min,
      LIMITI_WORKER_POLLING.gmailMs.max
    ),
    calendarioMs: numero(
      process.env.CALENDARIO_POLL_INTERVAL_MS,
      LIMITI_WORKER_POLLING.calendarioMs.default,
      LIMITI_WORKER_POLLING.calendarioMs.min,
      LIMITI_WORKER_POLLING.calendarioMs.max
    ),
    syncClientiMs: numero(
      process.env.SYNC_CLIENTI_INTERVAL_MS,
      LIMITI_WORKER_POLLING.syncClientiMs.default,
      LIMITI_WORKER_POLLING.syncClientiMs.min,
      LIMITI_WORKER_POLLING.syncClientiMs.max
    ),
    escalationMs: numero(
      process.env.ESCALATION_POLL_INTERVAL_MS,
      LIMITI_WORKER_POLLING.escalationMs.default,
      LIMITI_WORKER_POLLING.escalationMs.min,
      LIMITI_WORKER_POLLING.escalationMs.max
    ),
  };
}

export function normalizzaWorkerPolling(raw: unknown): WorkerPolling {
  const base = daEnv();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<WorkerPolling>;
  return {
    imapMs: numero(
      r.imapMs,
      base.imapMs,
      LIMITI_WORKER_POLLING.imapMs.min,
      LIMITI_WORKER_POLLING.imapMs.max
    ),
    gmailMs: numero(
      r.gmailMs,
      base.gmailMs,
      LIMITI_WORKER_POLLING.gmailMs.min,
      LIMITI_WORKER_POLLING.gmailMs.max
    ),
    calendarioMs: numero(
      r.calendarioMs,
      base.calendarioMs,
      LIMITI_WORKER_POLLING.calendarioMs.min,
      LIMITI_WORKER_POLLING.calendarioMs.max
    ),
    syncClientiMs: numero(
      r.syncClientiMs,
      base.syncClientiMs,
      LIMITI_WORKER_POLLING.syncClientiMs.min,
      LIMITI_WORKER_POLLING.syncClientiMs.max
    ),
    escalationMs: numero(
      r.escalationMs,
      base.escalationMs,
      LIMITI_WORKER_POLLING.escalationMs.min,
      LIMITI_WORKER_POLLING.escalationMs.max
    ),
  };
}

let cache: { valore: WorkerPolling; scadenza: number } | null = null;

export async function leggiWorkerPolling(opts?: {
  forza?: boolean;
}): Promise<WorkerPolling> {
  if (!opts?.forza && cache && cache.scadenza > Date.now()) {
    return cache.valore;
  }

  let valore = normalizzaWorkerPolling(null);
  try {
    const res = await getTursoClient().execute({
      sql: "SELECT valore FROM impostazioni WHERE chiave = @chiave",
      args: { chiave: CHIAVE_WORKER_POLLING },
    });
    const raw = res.rows[0]?.valore;
    if (typeof raw === "string" && raw.trim()) {
      valore = normalizzaWorkerPolling(JSON.parse(raw));
    }
  } catch {
    // Tabella assente (prima apertura dell'app) o DB non raggiungibile:
    // si usano i default/env, senza bloccare il worker.
  }

  cache = { valore, scadenza: Date.now() + CACHE_MS };
  return valore;
}

export async function salvaWorkerPolling(raw: unknown): Promise<WorkerPolling> {
  const valore = normalizzaWorkerPolling(raw);
  await getTursoClient().execute({
    sql: `INSERT INTO impostazioni (chiave, valore, data_aggiornamento)
          VALUES (@chiave, @valore, @ts)
          ON CONFLICT (chiave) DO UPDATE SET
            valore = @valore,
            data_aggiornamento = @ts`,
    args: {
      chiave: CHIAVE_WORKER_POLLING,
      valore: JSON.stringify(valore),
      ts: new Date().toISOString(),
    },
  });
  cache = { valore, scadenza: Date.now() + CACHE_MS };
  return valore;
}

export interface HandleIntervallo {
  stop: () => void;
}

// Scheduler dinamico: controlla l'intervallo corrente ogni `tickMs` e esegue
// il task quando è trascorso. Il primo giro parte subito. Una modifica dal
// pannello viene recepita entro il tick (default 15 s) + la cache (30 s).
export async function avviaIntervalloDinamico(opts: {
  nome: string;
  chiave: keyof WorkerPolling;
  tickMs?: number;
  esegui: () => Promise<void>;
}): Promise<HandleIntervallo> {
  const tickMs = Math.max(5_000, opts.tickMs ?? 15_000);
  let ultimaEsecuzione = 0;
  let inCorso = false;
  let attivo = true;

  const tick = async () => {
    if (!attivo || inCorso) return;
    const cfg = await leggiWorkerPolling();
    const intervallo = cfg[opts.chiave];
    if (ultimaEsecuzione !== 0 && Date.now() - ultimaEsecuzione < intervallo) {
      return;
    }
    inCorso = true;
    try {
      await opts.esegui();
    } catch (err) {
      console.error(
        `[${opts.nome}] Esecuzione fallita (riprovo al prossimo ciclo):`,
        err
      );
    } finally {
      ultimaEsecuzione = Date.now();
      inCorso = false;
    }
  };

  await tick();
  const interval = setInterval(() => {
    void tick();
  }, tickMs);

  return {
    stop: () => {
      attivo = false;
      clearInterval(interval);
    },
  };
}
