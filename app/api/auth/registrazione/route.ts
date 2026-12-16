import { NextResponse } from "next/server";
import { createOperator, createSession, getOperatorByEmail, ipRichiesta } from "@/lib/auth";
import { corpoTroppoGrande } from "@/lib/http-guard";
import { validaRegistrazione } from "@/lib/registrazione";
import { registra } from "@/lib/registro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

// Registrazione pubblica: nessuna sessione, quindi limitiamo per IP i tentativi
// (in memoria, come le altre route pubbliche). Alza il costo di account spam.
const tentativi = new Map<string, { n: number; reset: number }>();
const LIMITE = 20;
const FINESTRA_MS = 60 * 60 * 1000;

function rateOk(chiave: string): boolean {
  const ora = Date.now();
  const voce = tentativi.get(chiave);
  if (!voce || voce.reset < ora) {
    tentativi.set(chiave, { n: 1, reset: ora + FINESTRA_MS });
    return true;
  }
  if (voce.n >= LIMITE) return false;
  voce.n += 1;
  return true;
}

export async function POST(request: Request) {
  if (corpoTroppoGrande(request, 8 * 1024)) {
    return NextResponse.json(
      { error: "Richiesta troppo grande." },
      { status: 413, headers: NO_STORE }
    );
  }

  try {
    const ip = ipRichiesta(request);
    if (!rateOk(ip)) {
      return NextResponse.json(
        { error: "Troppe registrazioni da questo indirizzo. Riprova più tardi." },
        { status: 429, headers: NO_STORE }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      nome?: unknown;
      email?: unknown;
      password?: unknown;
    };
    const esito = validaRegistrazione(body);
    if (!esito.ok) {
      return NextResponse.json(
        { error: esito.error },
        { status: 400, headers: NO_STORE }
      );
    }

    const esistente = await getOperatorByEmail(esito.dati.email);
    if (esistente) {
      return NextResponse.json(
        { error: "Email già registrata." },
        { status: 409, headers: NO_STORE }
      );
    }

    // La registrazione pubblica crea sempre un operatore, mai un admin.
    const operator = await createOperator(
      esito.dati.nome,
      esito.dati.email,
      esito.dati.password,
      "operatore"
    );
    await createSession(operator);
    await registra({
      operatoreId: operator.id,
      azione: "operatore.registrato",
      entita: "operatore",
      entitaId: operator.id,
      dettagli: { canale: "registrazione_pubblica" },
    });

    return NextResponse.json(
      {
        operator: {
          id: operator.id,
          nome: operator.nome,
          email: operator.email,
          ruolo: operator.ruolo,
        },
      },
      { status: 201, headers: NO_STORE }
    );
  } catch (err) {
    if (err instanceof Error && err.message.toLowerCase().includes("unique")) {
      return NextResponse.json(
        { error: "Email già registrata." },
        { status: 409, headers: NO_STORE }
      );
    }
    console.error("POST /api/auth/registrazione", err);
    return NextResponse.json(
      { error: "Errore interno del server." },
      { status: 500, headers: NO_STORE }
    );
  }
}
