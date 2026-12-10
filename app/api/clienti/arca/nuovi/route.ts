import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCliente } from "@/lib/clienti";
import { inviaClienteArca } from "@/lib/arca-clienti";
import { richiediOperatore } from "@/lib/auth";
import { registra } from "@/lib/registro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Invia in blocco ad Arca TUTTI i clienti locali attivi senza codice Arca.
// Solo admin. È un'azione esplicita che consuma codici cliente reali.
export async function POST(request: Request) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  const righe = await db
    .prepare(
      `SELECT id FROM clienti
       WHERE attivo = 1 AND (arca_cd_cf IS NULL OR arca_cd_cf = '')
       ORDER BY ragione_sociale, id`
    )
    .all();
  const ids = righe.map((r) => String(r.id));

  let inviati = 0;
  const errori: { id: string; cliente: string; errore: string }[] = [];

  for (const id of ids) {
    try {
      const cliente = await getCliente(id);
      if (!cliente) continue;
      const esito = await inviaClienteArca(cliente);
      if (!esito.ok || !esito.cd_cf) {
        errori.push({
          id,
          cliente: cliente.ragione_sociale,
          errore: esito.errore ?? "Invio non riuscito.",
        });
        continue;
      }
      await db
        .prepare(`UPDATE clienti SET arca_cd_cf = @cd WHERE id = @id`)
        .run({ cd: esito.cd_cf, id });
      inviati += 1;
    } catch (err) {
      errori.push({
        id,
        cliente: id,
        errore: err instanceof Error ? err.message : "Errore inatteso.",
      });
    }
  }

  await registra({
    operatoreId: auth.operatore.id,
    origine: "utente",
    azione: "cliente.inviati_arca",
    entita: "cliente",
    dettagli: { totale: ids.length, inviati, errori: errori.length },
  });

  return NextResponse.json({ totale: ids.length, inviati, errori });
}
