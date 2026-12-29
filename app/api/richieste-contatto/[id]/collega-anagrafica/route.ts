import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { getCliente } from "@/lib/clienti";
import { aggiungiTelefonoCliente } from "@/lib/clienti-telefoni";
import {
  aggiornaClienteRichiestaContatto,
  getRichiestaContatto,
} from "@/lib/richieste-contatto";
import { registra } from "@/lib/registro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Collega una richiesta di contatto a un'anagrafica Arca. Se richiesto salva
// anche la corrispondenza numero -> anagrafica in clienti_telefoni, cosi' le
// prossime chiamate dallo stesso numero vengono riconosciute. Arca non viene
// mai modificato.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as {
      clienteId?: unknown;
      ricordaTelefono?: unknown;
      sovrascrivi?: unknown;
    };
    const clienteId = typeof body.clienteId === "string" ? body.clienteId.trim() : "";
    if (!clienteId) {
      return NextResponse.json({ error: "clienteId obbligatorio." }, { status: 400 });
    }

    const richiesta = await getRichiestaContatto(id);
    if (!richiesta) {
      return NextResponse.json({ error: "Richiesta non trovata." }, { status: 404 });
    }

    const target = await getCliente(clienteId);
    if (!target) {
      return NextResponse.json({ error: "Anagrafica non trovata." }, { status: 404 });
    }
    if (!target.attivo || !String(target.arca_cd_cf ?? "").trim()) {
      return NextResponse.json(
        { error: "Seleziona un'anagrafica attiva collegata ad Arca." },
        { status: 400 }
      );
    }

    const ricorda = body.ricordaTelefono !== false;
    let telefonoCollegato = null;
    let avviso: string | null = null;

    if (ricorda && richiesta.telefono) {
      const esito = await aggiungiTelefonoCliente({
        clienteId: target.id,
        telefono: richiesta.telefono,
        note: `Collegato dalla richiesta di contatto ${richiesta.id}`,
        operatoreId: auth.operatore.id,
        sovrascrivi: body.sovrascrivi === true,
      });
      if (!esito.ok) {
        return NextResponse.json(
          { error: esito.error, conflitto: esito.conflitto ?? null },
          { status: esito.status }
        );
      }
      telefonoCollegato = esito.telefono;
    } else if (ricorda && !richiesta.telefono) {
      avviso =
        "La richiesta non ha un numero valido: il collegamento vale solo per questa richiesta.";
    }

    const aggiornata = await aggiornaClienteRichiestaContatto(id, target.id);
    if (!aggiornata) {
      return NextResponse.json(
        { error: "Collegamento della richiesta non riuscito." },
        { status: 500 }
      );
    }

    await registra({
      operatoreId: auth.operatore.id,
      origine: "utente",
      azione: "richiesta_contatto.collegata_anagrafica",
      entita: "richiesta_contatto",
      entitaId: richiesta.id,
      dettagli: {
        telefono: richiesta.telefono,
        da_cliente_id: richiesta.cliente_id,
        a_cliente_id: target.id,
        a_ragione_sociale: target.ragione_sociale,
        arca_cd_cf: target.arca_cd_cf,
        telefono_ricordato: Boolean(telefonoCollegato),
      },
    });

    return NextResponse.json({
      ok: true,
      richiesta: aggiornata,
      telefono: telefonoCollegato,
      avviso,
    });
  } catch (err) {
    console.error("POST /api/richieste-contatto/[id]/collega-anagrafica", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
