import { syncClienti } from "./sync/sync-clienti";
import { avviaIntervalloDinamico } from "./worker-intervals";

// Sync periodica delle anagrafiche clienti dall'ERP (Arca). Gira nello stesso
// processo degli altri worker (un loop in piu'), dentro il servizio `worker`
// di docker-compose: separato dal web, non un container aggiuntivo.
//
// Se la sorgente non e' configurata, il primo tentativo fallisce e viene
// loggato: il worker email non deve fermarsi per questo.
export async function startSyncClientiWorker(): Promise<void> {
  const esegui = async () => {
    try {
      const esito = await syncClienti();
      console.log(
        `[sync-clienti] ${esito.total} clienti, ${esito.inserted} inseriti, ` +
          `${esito.updated} aggiornati, ${esito.skipped} invariati, ` +
          `${esito.fornitoriEsclusi} fornitori esclusi, ` +
          `${esito.fornitoriDisattivati} fornitori disattivati, ${esito.errors.length} errori.`
      );
      for (const e of esito.errors.slice(0, 5)) console.error("[sync-clienti]", e);
    } catch (err) {
      console.error("[sync-clienti] Sincronizzazione non riuscita (riprovo al prossimo ciclo):", err);
    }
  };

  await avviaIntervalloDinamico({
    nome: "sync-clienti",
    chiave: "syncClientiMs",
    tickMs: 60_000,
    esegui,
  });
  console.log("[sync-clienti] Polling dinamico attivo (intervallo da Admin → Email).");
}
