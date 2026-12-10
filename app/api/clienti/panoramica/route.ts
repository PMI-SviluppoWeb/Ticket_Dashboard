import { NextResponse } from "next/server";
import { listaClientiPanoramica } from "@/lib/clienti-commerciale";
import { richiediOperatore } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/clienti/panoramica — elenco clienti con metriche, solo admin.
export async function GET(request: Request) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? "";
    const stato = searchParams.get("stato") ?? "";
    const pagina = parseInt(searchParams.get("pagina") ?? "1", 10);
    const paginaSize = parseInt(searchParams.get("paginaSize") ?? "25", 10);
    const result = await listaClientiPanoramica({
      q,
      stato,
      pagina: Number.isNaN(pagina) ? 1 : pagina,
      paginaSize: Number.isNaN(paginaSize) ? 25 : paginaSize,
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error("GET /api/clienti/panoramica", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
