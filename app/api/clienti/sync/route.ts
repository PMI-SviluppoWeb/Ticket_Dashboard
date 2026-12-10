import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { syncClienti } from "@/lib/sync/sync-clienti";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Allineamento manuale dell'anagrafica clienti da Arca (solo admin).
// L'import considera SOLO le anagrafiche con flag `cliente`: i fornitori
// vengono esclusi e, se erano già presenti, disattivati.
export async function POST(request: Request) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const result = await syncClienti();
    return NextResponse.json({ result });
  } catch (err) {
    console.error("POST /api/clienti/sync", err);
    return NextResponse.json(
      { error: "Sincronizzazione clienti non riuscita." },
      { status: 500 }
    );
  }
}
