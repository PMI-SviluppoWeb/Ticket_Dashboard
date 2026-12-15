import { NextResponse } from "next/server";
import { richiediOperatore } from "@/lib/auth";
import { scriviImpostazione } from "@/lib/impostazioni";
import { CHIAVE_MITTENTI_IGNORATI, righeIgnorati } from "@/lib/email-ignorati-config";
import { parseRegoleIgnorati } from "@/lib/email-ignorati";
import { normalizzaEmail } from "@/lib/email-interni";
import { registra } from "@/lib/registro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  const extra = await righeIgnorati();
  const regole = parseRegoleIgnorati(extra);
  return NextResponse.json({
    extra,
    indirizzi: regole.indirizzi,
    domini: regole.domini,
  });
}

export async function PATCH(request: Request) {
  const auth = await richiediOperatore(request, { ruolo: "admin" });
  if (!auth.ok) return auth.risposta;

  const body = (await request.json().catch(() => ({}))) as { indirizzi?: unknown };
  if (!Array.isArray(body.indirizzi) || body.indirizzi.some((x) => typeof x !== "string")) {
    return NextResponse.json({ error: "Formato indirizzi non valido." }, { status: 400 });
  }
  if (body.indirizzi.length > 200) {
    return NextResponse.json({ error: "Troppi indirizzi (massimo 200)." }, { status: 400 });
  }

  const righe = (body.indirizzi as string[]).map((x) => x.trim()).filter(Boolean);
  const valide = parseRegoleIgnorati(righe);
  const righeValide = righe.filter((r) => {
    if (r.startsWith("@")) return valide.domini.includes(r.slice(1).toLowerCase());
    return valide.indirizzi.includes(normalizzaEmail(r));
  });

  await scriviImpostazione(CHIAVE_MITTENTI_IGNORATI, JSON.stringify(righeValide));
  await registra({
    operatoreId: auth.operatore.id,
    azione: "email.mittenti_ignorati_configurati",
    entita: "impostazioni",
    entitaId: CHIAVE_MITTENTI_IGNORATI,
    dettagli: { righe: righeValide },
  });

  return NextResponse.json({ extra: righeValide });
}
