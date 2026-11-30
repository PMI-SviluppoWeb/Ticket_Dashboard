import { NextResponse } from "next/server";
import {
  inviaRapportinoAdArca,
  rispostaInvioArca,
} from "@/lib/arca-rapportini";
import { richiediOperatore } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/rapportini/[id]/arca
//
// Invio (o retry) manuale del rapportino ad Arca. Il flusso normale e'
// automatico alla conferma; questo endpoint serve per riprovare dopo un
// errore o quando ARCA_RAPPORTINI_AUTO=off.
//
// La risposta e' 200 anche quando Arca rifiuta il documento: il rapportino
// resta valido nell'app e l'errore e' in `arca`, cosi' la UI puo' mostrarlo
// senza far credere che la conferma sia fallita.
export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const esito = await inviaRapportinoAdArca(params.id, {
      operatoreId: auth.operatore.id,
      manuale: true,
    });
    return NextResponse.json(
      { rapportino: esito.rapportino, arca: rispostaInvioArca(esito) },
      { status: esito.rapportino ? 200 : 404 }
    );
  } catch (err) {
    console.error("POST /api/rapportini/[id]/arca", err);
    return NextResponse.json(
      { error: "Errore interno del server." },
      { status: 500 }
    );
  }
}
