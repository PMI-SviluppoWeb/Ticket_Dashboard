// Logica pura della salute del sistema: nessuna dipendenza da DB, server-only
// o Node, cosi' e' testabile e riusabile sia dall'API sia dagli script worker.

// Ogni quanto il worker riscrive il battito. Deve essere piu' corto della
// soglia di validita', altrimenti un singolo battito perso farebbe lampeggiare
// lo stato "vecchio".
export const HEARTBEAT_INTERVAL_MS = 30_000;

// Oltre questa eta' il battito non e' piu' considerato valido: 4 intervalli
// consecutivi persi (30s * 4 = 120s) prima di dichiarare il worker morto.
export const HEARTBEAT_MAX_ETA_MS = 120_000;

// Differenza massima tollerata tra orologio del worker e orologio di chi
// controlla. Oltre, il battito e' inaffidabile (fuso orario o clock errato).
const TOLLERANZA_FUTURO_MS = 60_000;

export type StatoHeartbeat = "ok" | "assente" | "vecchio" | "invalido";

export interface HeartbeatRecord {
  nome?: string;
  ultimo_battito: string;
  dettagli?: string | null;
}

export interface HeartbeatHealth {
  stato: StatoHeartbeat;
  eta_secondi: number | null;
}

export interface OpzioniHeartbeat {
  adesso?: number;
  maxEtaMs?: number;
}

// Valuta un battito senza toccare il DB: il chiamante passa la riga letta.
// eta_secondi e' null quando manca il dato o la data non e' parsabile.
export function valutaHeartbeat(
  battito: Pick<HeartbeatRecord, "ultimo_battito"> | null | undefined,
  opzioni: OpzioniHeartbeat = {}
): HeartbeatHealth {
  const adesso = opzioni.adesso ?? Date.now();
  const maxEtaMs = opzioni.maxEtaMs ?? HEARTBEAT_MAX_ETA_MS;

  if (!battito) return { stato: "assente", eta_secondi: null };

  const istante = Date.parse(battito.ultimo_battito);
  if (!Number.isFinite(istante)) return { stato: "invalido", eta_secondi: null };

  const etaMs = adesso - istante;

  if (etaMs < 0) {
    // Piccolo scarto tra container e host e' normale: non e' un errore.
    if (etaMs >= -TOLLERANZA_FUTURO_MS) return { stato: "ok", eta_secondi: 0 };
    return { stato: "invalido", eta_secondi: Math.round(etaMs / 1000) };
  }

  return {
    stato: etaMs <= maxEtaMs ? "ok" : "vecchio",
    eta_secondi: Math.round(etaMs / 1000),
  };
}
