import { NextResponse } from "next/server";
import {
  listaCaselle,
  creaCasella,
  impostaAccessoCasella,
  caselleVisibili,
} from "@/lib/caselle";
import { encryptionKeyConfigurata } from "@/lib/cifratura";
import { richiediOperatore } from "@/lib/auth";
import { registra } from "@/lib/registro";
import type { CasellaEmailInput } from "@/lib/types";

export const dynamic = "force-dynamic";

// Elenco caselle: l'admin vede tutte; un operatore solo quelle a cui ha
// accesso (assegnate dall'admin oppure create da lui stesso). Mai password.
export async function GET(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  try {
    const tutte = await listaCaselle();
    const isAdmin = auth.operatore.ruolo === "admin";
    let caselle = tutte;
    if (!isAdmin) {
      const visibili = new Set(
        (await caselleVisibili(auth.operatore)).map((c) => c.id)
      );
      caselle = tutte.filter((c) => visibili.has(c.id));
    }
    return NextResponse.json({
      caselle,
      encryption_key_configurata: encryptionKeyConfigurata(),
    });
  } catch (err) {
    console.error("GET /api/caselle", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

// Ogni operatore autenticato puo' aggiungere una casella: chi la crea vi
// accede automaticamente. Modifica/eliminazione restano al creatore o admin.
export async function POST(request: Request) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  if (!encryptionKeyConfigurata()) {
    return NextResponse.json(
      { error: "ENCRYPTION_KEY non configurata: impossibile salvare le password delle caselle." },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Partial<CasellaEmailInput>;
    const isAdmin = auth.operatore.ruolo === "admin";
    const esito = await creaCasella(
      {
        etichetta: String(body.etichetta ?? ""),
        indirizzo: String(body.indirizzo ?? ""),
        imap_host: String(body.imap_host ?? ""),
        imap_port: Number(body.imap_port),
        imap_secure: Boolean(body.imap_secure),
        smtp_host: String(body.smtp_host ?? ""),
        smtp_port: Number(body.smtp_port),
        smtp_secure: Boolean(body.smtp_secure),
        utente: String(body.utente ?? ""),
        password: typeof body.password === "string" ? body.password : undefined,
        abilitata: body.abilitata !== false,
        // Solo un admin puo' cambiare il mittente predefinito globale.
        predefinita: isAdmin ? Boolean(body.predefinita) : false,
        tls_non_verificato: Boolean(body.tls_non_verificato),
        triage_attivo: body.triage_attivo !== false,
        triage_soglia: Number(body.triage_soglia ?? 0.7),
        triage_priorita:
          body.triage_priorita === "BASSA" ||
          body.triage_priorita === "MEDIA" ||
          body.triage_priorita === "ALTA"
            ? body.triage_priorita
            : null,
        triage_operatore:
          typeof body.triage_operatore === "string" ? body.triage_operatore : null,
        triage_osservazione: body.triage_osservazione !== false,
      },
      auth.operatore.id
    );

    if (!esito.ok) {
      return NextResponse.json({ error: esito.error }, { status: 400 });
    }

    await impostaAccessoCasella(esito.casella.id, auth.operatore.id, true);

    await registra({
      operatoreId: auth.operatore.id,
      azione: "casella.creata",
      entita: "casella_email",
      entitaId: esito.casella.id,
      dettagli: {
        indirizzo: esito.casella.indirizzo,
        tls_non_verificato: esito.casella.tls_non_verificato,
        creata_da: auth.operatore.id,
      },
    });

    return NextResponse.json({ casella: esito.casella }, { status: 201 });
  } catch (err) {
    console.error("POST /api/caselle", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
