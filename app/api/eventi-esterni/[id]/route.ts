import { NextResponse } from "next/server";
import { decifraSecret } from "@/lib/cifratura";
import { RE_DATETIME_LOCAL } from "@/lib/calendario";
import {
  aggiornaEventoEsternoLocale,
  eliminaEventoEsternoLocale,
  getEventoEsternoConSorgente,
  type EventoEsternoConSorgente,
} from "@/lib/eventi-esterni";
import {
  aggiornaEventoGoogle,
  eliminaEventoGoogle,
  ErroreGoogleImport,
  type AuthGoogle,
  type EventoGoogleDaScrivere,
} from "@/lib/google-calendar-import";
import { richiediOperatore } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function modificabile(ev: EventoEsternoConSorgente): boolean {
  return ev.sorgente_tipo !== "ics" && ev.sorgente_direzione === "bidirezionale";
}

function authDaSorgente(ev: EventoEsternoConSorgente): AuthGoogle {
  if (ev.sorgente_tipo === "google_oauth") {
    if (!ev.sorgente_oauth_token_cifrato) {
      throw new ErroreGoogleImport(
        401,
        "Account Google non collegato: riconnetti la sorgente dal pannello Calendari."
      );
    }
    return { tipo: "oauth", refreshToken: decifraSecret(ev.sorgente_oauth_token_cifrato) };
  }
  return { tipo: "service_account", subject: ev.sorgente_subject_email };
}

function giornoSuccessivo(dataYYYYMMDD: string): string {
  const m = dataYYYYMMDD.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dataYYYYMMDD;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  d.setUTCDate(d.getUTCDate() + 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
}

function statusDaErroreGoogle(status: number): number {
  if (status === 412) return 409; // conflitto: modificato alla fonte
  if (status === 401 || status === 403 || status === 404) return status;
  return 502;
}

function payloadGoogle(
  ev: EventoEsternoConSorgente,
  campi: {
    titolo: string;
    descrizione: string | null;
    luogo: string | null;
    data_inizio: string;
    data_scadenza: string;
  }
): EventoGoogleDaScrivere {
  const base: EventoGoogleDaScrivere = {
    summary: campi.titolo,
    start: {},
    end: {},
  };
  if (campi.descrizione) base.description = campi.descrizione;
  if (campi.luogo) base.location = campi.luogo;

  if (ev.tutto_il_giorno) {
    // Google vuole date pure e END ESCLUSIVA (giorno successivo all'ultimo).
    const inizio = campi.data_inizio.slice(0, 10);
    const ultimo = campi.data_scadenza.slice(0, 10);
    base.start = { date: inizio };
    base.end = { date: giornoSuccessivo(ultimo >= inizio ? ultimo : inizio) };
  } else {
    base.start = { dateTime: `${campi.data_inizio}:00`, timeZone: ev.sorgente_timezone };
    base.end = { dateTime: `${campi.data_scadenza}:00`, timeZone: ev.sorgente_timezone };
  }
  return base;
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const ev = await getEventoEsternoConSorgente(params.id);
  if (!ev) {
    return NextResponse.json({ error: "Evento non trovato." }, { status: 404 });
  }
  if (!modificabile(ev)) {
    return NextResponse.json(
      { error: "Questo evento è in sola lettura (sorgente non bidirezionale)." },
      { status: 403 }
    );
  }
  if (!ev.sorgente_calendar_id) {
    return NextResponse.json({ error: "ID calendario Google mancante." }, { status: 400 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      titolo?: string;
      descrizione?: string | null;
      luogo?: string | null;
      data_inizio?: string;
      data_scadenza?: string;
    };

    const titolo = (body.titolo ?? ev.titolo).trim();
    if (!titolo) {
      return NextResponse.json({ error: "Il titolo è obbligatorio." }, { status: 400 });
    }
    const dataInizio = body.data_inizio ?? ev.data_inizio;
    const dataScadenza = body.data_scadenza ?? ev.data_scadenza;
    if (!RE_DATETIME_LOCAL.test(dataInizio) || !RE_DATETIME_LOCAL.test(dataScadenza)) {
      return NextResponse.json({ error: "Date non valide." }, { status: 400 });
    }
    if (dataInizio > dataScadenza) {
      return NextResponse.json(
        { error: "L'inizio non può essere successivo alla fine." },
        { status: 400 }
      );
    }

    const campi = {
      titolo,
      descrizione:
        body.descrizione !== undefined ? body.descrizione : ev.descrizione,
      luogo: body.luogo !== undefined ? body.luogo : ev.luogo,
      data_inizio: dataInizio,
      data_scadenza: dataScadenza,
    };

    const aggiornato = await aggiornaEventoGoogle(
      ev.sorgente_calendar_id,
      ev.external_event_id,
      authDaSorgente(ev),
      payloadGoogle(ev, campi),
      ev.etag
    );

    // Per gli eventi tutto-il-giorno si normalizzano le date locali, cosi' non
    // mostrano un orario che su Google non esiste.
    const dataInizioStore = ev.tutto_il_giorno
      ? `${dataInizio.slice(0, 10)}T00:00`
      : dataInizio;
    const dataScadenzaStore = ev.tutto_il_giorno
      ? `${dataScadenza.slice(0, 10)}T23:59`
      : dataScadenza;

    await aggiornaEventoEsternoLocale(ev.id, {
      titolo,
      descrizione: campi.descrizione,
      luogo: campi.luogo,
      data_inizio: dataInizioStore,
      data_scadenza: dataScadenzaStore,
      etag: aggiornato.etag ?? ev.etag,
    });

    return NextResponse.json({ ok: true, etag: aggiornato.etag ?? ev.etag });
  } catch (err) {
    if (err instanceof ErroreGoogleImport) {
      return NextResponse.json(
        { error: err.message },
        { status: statusDaErroreGoogle(err.status) }
      );
    }
    console.error("PATCH /api/eventi-esterni/[id]", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await richiediOperatore(request);
  if (!auth.ok) return auth.risposta;

  const ev = await getEventoEsternoConSorgente(params.id);
  if (!ev) {
    return NextResponse.json({ error: "Evento non trovato." }, { status: 404 });
  }
  if (!modificabile(ev)) {
    return NextResponse.json(
      { error: "Questo evento è in sola lettura (sorgente non bidirezionale)." },
      { status: 403 }
    );
  }
  if (!ev.sorgente_calendar_id) {
    return NextResponse.json({ error: "ID calendario Google mancante." }, { status: 400 });
  }

  try {
    await eliminaEventoGoogle(
      ev.sorgente_calendar_id,
      ev.external_event_id,
      authDaSorgente(ev),
      ev.etag
    );
    await eliminaEventoEsternoLocale(ev.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof ErroreGoogleImport) {
      return NextResponse.json(
        { error: err.message },
        { status: statusDaErroreGoogle(err.status) }
      );
    }
    console.error("DELETE /api/eventi-esterni/[id]", err);
    return NextResponse.json({ error: "Errore interno del server." }, { status: 500 });
  }
}
