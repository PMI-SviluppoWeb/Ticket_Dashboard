import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { reportOre, reportCsv, type FiltroReport } from "@/lib/report-ore";
import { meseCorrenteRoma } from "@/lib/tempo";

export const dynamic = "force-dynamic";

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  try {
    const auth = await richiediOperatore(request, { ruolo: "admin" });
    if (!auth.ok) return auth.risposta;

    const { searchParams } = new URL(request.url);
    const predefinito = meseCorrenteRoma();
    const da = searchParams.get("da") ?? predefinito.da;
    const a = searchParams.get("a") ?? predefinito.a;

    if (!RE_DATA.test(da) || !RE_DATA.test(a)) {
      return NextResponse.json(
        { error: "Parametri da/a nel formato YYYY-MM-DD." },
        { status: 400 }
      );
    }
    if (da > a) {
      return NextResponse.json(
        { error: "La data di inizio e' successiva a quella di fine." },
        { status: 400 }
      );
    }

    const filtro: FiltroReport = {
      da,
      a,
      cliente: searchParams.get("cliente") || undefined,
      operatoreId: searchParams.get("operatore") || undefined,
    };

    const report = await reportOre(filtro);

    if (searchParams.get("format") === "csv") {
      return new NextResponse(reportCsv(report), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="report-ore_${da}_${a}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("GET /api/report/ore", err);
    if (err instanceof Error && err.message.includes("amministratori")) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof Error && err.message.includes("Non autenticato")) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
