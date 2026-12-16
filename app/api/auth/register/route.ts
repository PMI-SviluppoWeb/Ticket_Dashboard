import { NextResponse } from "next/server";
import { richiediOperatore, createOperator, getOperatorByEmail } from "@/lib/auth";
import { validaRegistrazione } from "@/lib/registrazione";

export async function POST(request: Request) {
  try {
    const esitoAuth = await richiediOperatore(request, { ruolo: "admin" });
    if (!esitoAuth.ok) return esitoAuth.risposta;

    const body = await request.json();
    const { nome, email, password, ruolo } = body as {
      nome?: unknown;
      email?: unknown;
      password?: unknown;
      ruolo?: unknown;
    };

    const esito = validaRegistrazione({ nome, email, password });
    if (!esito.ok) {
      return NextResponse.json({ error: esito.error }, { status: 400 });
    }

    const ruoloScelto = ruolo === undefined ? "operatore" : ruolo;
    if (ruoloScelto !== "admin" && ruoloScelto !== "operatore") {
      return NextResponse.json({ error: "Ruolo non valido." }, { status: 400 });
    }

    const existing = await getOperatorByEmail(esito.dati.email);
    if (existing) {
      return NextResponse.json(
        { error: "Email già registrata." },
        { status: 409 }
      );
    }

    const operator = await createOperator(
      esito.dati.nome,
      esito.dati.email,
      esito.dati.password,
      ruoloScelto
    );

    return NextResponse.json({
      operator: {
        id: operator.id,
        nome: operator.nome,
        email: operator.email,
        ruolo: operator.ruolo,
      },
    }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message.toLowerCase().includes("unique")) {
      return NextResponse.json({ error: "Email già registrata." }, { status: 409 });
    }
    if (err instanceof Error && err.message.includes("autenticato")) {
      return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
    }
    if (err instanceof Error && err.message.includes("amministratori")) {
      return NextResponse.json({ error: "Accesso riservato agli amministratori." }, { status: 403 });
    }
    console.error("POST /api/auth/register", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}