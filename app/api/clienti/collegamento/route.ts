import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { risolviCollegamentoTicket } from "@/lib/clienti-contatti";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Risolve il collegamento del ticket a un'anagrafica: prima il cliente_id
// esplicito, poi la corrispondenza locale del mittente, poi l'email/dominio
// dell'anagrafica. Restituisce sempre `{ collegamento: null }` se non c'è.
export async function GET(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const params = new URL(request.url).searchParams;
    const clienteId = params.get("cliente_id")?.trim() || null;
    const email = params.get("email")?.trim() || null;
    if (!clienteId && !email) {
      return NextResponse.json(
        { error: "cliente_id o email è obbligatorio." },
        { status: 400 }
      );
    }
    const collegamento = await risolviCollegamentoTicket({ clienteId, email });
    return NextResponse.json(
      { collegamento },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/clienti/collegamento", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
