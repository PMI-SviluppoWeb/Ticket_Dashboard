import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCliente } from "@/lib/clienti";
import { inviaClienteArca } from "@/lib/arca-clienti";
import { richiediOperatore } from "@/lib/auth";
import { registra } from "@/lib/registro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Invia (crea o aggiorna) un cliente locale nell'anagrafica Arca. Solo admin:
// è una scrittura sull'ERP, non una semplice lettura.
export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  const cliente = await getCliente(params.id);
  if (!cliente) {
    return NextResponse.json({ error: "Cliente non trovato." }, { status: 404 });
  }
  if (!cliente.attivo) {
    return NextResponse.json(
      { error: "Il cliente è disattivato: riattivalo prima di inviarlo ad Arca." },
      { status: 400 }
    );
  }

  const esito = await inviaClienteArca(cliente);
  if (!esito.ok || !esito.cd_cf) {
    return NextResponse.json(
      { error: esito.errore ?? "Invio del cliente ad Arca non riuscito." },
      { status: 502 }
    );
  }

  await db
    .prepare(`UPDATE clienti SET arca_cd_cf = @cd WHERE id = @id`)
    .run({ cd: esito.cd_cf, id: cliente.id });

  await registra({
    operatoreId: auth.operatore.id,
    origine: "utente",
    azione: "cliente.inviato_arca",
    entita: "cliente",
    entitaId: cliente.id,
    dettagli: {
      cd_cf: esito.cd_cf,
      ragione_sociale: cliente.ragione_sociale,
      avviso: esito.avviso ?? null,
    },
  });

  return NextResponse.json({
    ok: true,
    cd_cf: esito.cd_cf,
    avviso: esito.avviso ?? null,
  });
}
