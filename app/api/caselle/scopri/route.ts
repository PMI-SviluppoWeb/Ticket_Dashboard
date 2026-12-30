import { NextResponse } from "next/server";
import { scopriConfigurazione } from "@/lib/autoconfig";
import { richiediOperatore } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/caselle/scopri?indirizzo=a@b.c
// Auto-scoperta IMAP/SMTP da un indirizzo email (stile Outlook/Thunderbird):
// l'utente inserisce solo email + password, i server li trova la pipeline
// di lib/autoconfig.ts (provider noti → ISPDB → MX → SRV → indovinelli).
export async function GET(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const indirizzo = new URL(request.url).searchParams.get("indirizzo") ?? "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(indirizzo.trim())) {
    return NextResponse.json({ error: "Indirizzo email non valido." }, { status: 400 });
  }

  try {
    const config = await scopriConfigurazione(indirizzo);
    return NextResponse.json(config);
  } catch (err) {
    console.error("GET /api/caselle/scopri", err);
    return NextResponse.json(
      { error: "Errore durante il rilevamento delle impostazioni." },
      { status: 500 }
    );
  }
}
