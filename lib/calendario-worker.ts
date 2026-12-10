import { sincronizzaTutte } from "./import-calendario";
import { avviaIntervalloDinamico } from "./worker-intervals";

// Import periodico dei calendari esterni (feed ICS). Gira nello stesso processo
// degli altri worker (un loop in piu'), dentro il servizio `worker` di
// docker-compose: separato dal web, non un container aggiuntivo.
//
// Un feed rotto o una sorgente disattivata non fermano le altre: ogni errore
// resta su calendari_sorgente.ultimo_errore e viene ritentato al ciclo dopo.
export async function startCalendarioWorker(): Promise<void> {
  const esegui = async () => {
    try {
      const esiti = await sincronizzaTutte();
      if (esiti.length === 0) {
        console.log("[calendario] Nessun calendario esterno abilitato.");
        return;
      }
      const eventi = esiti.reduce((n, e) => n + e.eventi, 0);
      const errori = esiti.filter((e) => e.errore);
      console.log(
        `[calendario] ${esiti.length} sorgenti, ${eventi} eventi` +
          (errori.length ? `, ${errori.length} in errore.` : ".")
      );
      for (const e of errori) {
        console.error(`[calendario] ${e.nome}: ${e.errore}`);
      }
    } catch (err) {
      console.error(
        "[calendario] Import non riuscito (riprovo al prossimo ciclo):",
        err
      );
    }
  };

  await avviaIntervalloDinamico({
    nome: "calendario",
    chiave: "calendarioMs",
    tickMs: 30_000,
    esegui,
  });
  console.log("[calendario] Polling dinamico attivo (intervallo da Admin → Email).");
}
