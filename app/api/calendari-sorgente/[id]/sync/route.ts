import { NextResponse } from "next/server";
import { sincronizzaSorgente } from "@/lib/import-calendario";
import { richiediOperatore } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Import manuale ("Sincronizza ora") di un singolo calendario esterno.
// sincronizzaSorgente non lancia: l'esito (compreso l'errore) torna nel corpo,
// cosi' la UI puo' mostrarlo senza distinguere tra errori di rete e di feed.
export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const esito = await sincronizzaSorgente(params.id);
    return NextResponse.json({ ok: !esito.errore, esito });
  } catch (err) {
    console.error("POST /api/calendari-sorgente/[id]/sync", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
