import "server-only";
import { db } from "./db";
import { getCliente } from "./clienti";
import { getRapportino } from "./rapportini";
import { registra } from "./registro";
import { arcaConfig } from "./arca-config";
import { costruisciPayloadArca } from "./arca-rapportini-payload";
import { postCreateDocument } from "./arca-rapportini-client";
import type { Rapportino, StatoArcaRapportino } from "./types";

// ===========================================================================
// Invio del rapportino ad Arca (documento V05) con CreateDocEng.
//
// Regole:
// - si invia solo un rapportino `confermato`: la chiusura ticket crea la bozza,
//   la conferma e' il punto in cui il documento diventa contabile;
// - idempotenza: `arca_stato=inviato` + `arca_id_dotes` bloccano i reinvii;
// - claim atomico su `in_corso`: due richieste concorrenti non creano doppioni;
// - successo: salva id_dotes/numero_doc e porta il rapportino a `esportato`;
// - errore: resta `confermato`, si salva il messaggio e si puo' ritentare.
//
// CreateDocEng non espone update/delete: un documento creato per errore va
// gestito da Arca. Il numero del rapportino resta in `notepiede` per la
// riconciliazione manuale.
// ===========================================================================

const STALE_IN_CORSO_MS = 10 * 60_000;

export interface OpzioniInvioArca {
  operatoreId?: string;
  // true = pulsante manuale "Invia/Riprova"; false = automatico alla conferma.
  manuale?: boolean;
}

export interface EsitoInvioArca {
  ok: boolean;
  stato: StatoArcaRapportino;
  rapportino: Rapportino | null;
  idDotes?: string;
  numeroDoc?: string;
  esercizio?: string;
  errore?: string;
  giaInviato?: boolean;
}

// Versione senza il rapportino completo: le API restituiscono gia' il
// rapportino aggiornato in un campo dedicato, quindi evita di duplicarlo.
export type RispostaInvioArca = Omit<EsitoInvioArca, "rapportino">;

export function rispostaInvioArca(e: EsitoInvioArca): RispostaInvioArca {
  const { ok, stato, idDotes, numeroDoc, esercizio, errore, giaInviato } = e;
  return { ok, stato, idDotes, numeroDoc, esercizio, errore, giaInviato };
}

function tronca(testo: string, max = 2000): string {
  const pulito = testo.replace(/\s+/g, " ").trim();
  return pulito.length > max ? `${pulito.slice(0, max - 1)}…` : pulito;
}

async function segnaErrore(
  id: string,
  errore: string,
  operatoreId?: string
): Promise<EsitoInvioArca> {
  const messaggio = tronca(errore);
  try {
    await db
      .prepare(
        `UPDATE rapportini SET
           arca_stato = 'errore',
           arca_errore = @errore,
           arca_ultimo_tentativo = @now
         WHERE id = @id`
      )
      .run({ id, errore: messaggio, now: new Date().toISOString() });
  } catch (err) {
    console.error("[arca] stato errore non salvato:", id, err);
  }
  await registra({
    operatoreId: operatoreId ?? null,
    origine: operatoreId ? "utente" : "sistema",
    azione: "rapportino.arca_errore",
    entita: "rapportino",
    entitaId: id,
    dettagli: { errore: messaggio },
  });
  const aggiornato = await getRapportino(id);
  return {
    ok: false,
    stato: "errore",
    rapportino: aggiornato,
    errore: messaggio,
  };
}

export async function inviaRapportinoAdArca(
  id: string,
  opts: OpzioniInvioArca = {}
): Promise<EsitoInvioArca> {
  const corrente = await getRapportino(id);
  if (!corrente) {
    return {
      ok: false,
      stato: "errore",
      rapportino: null,
      errore: "Rapportino non trovato.",
    };
  }

  if (corrente.arca_stato === "inviato" && corrente.arca_id_dotes) {
    return {
      ok: true,
      stato: "inviato",
      rapportino: corrente,
      idDotes: corrente.arca_id_dotes,
      numeroDoc: corrente.arca_numero_doc ?? undefined,
      esercizio: corrente.arca_esercizio ?? undefined,
      giaInviato: true,
    };
  }

  if (corrente.stato !== "confermato") {
    return {
      ok: false,
      stato: corrente.arca_stato,
      rapportino: corrente,
      errore:
        "Conferma il rapportino prima di inviarlo ad Arca. L'invio parte dalla conferma.",
    };
  }

  const cfg = arcaConfig();
  if (!cfg.baseUrl || !cfg.user || !cfg.password) {
    await db
      .prepare(
        `UPDATE rapportini SET arca_stato = 'da_configurare', arca_errore = NULL
         WHERE id = @id`
      )
      .run({ id });
    return {
      ok: false,
      stato: "da_configurare",
      rapportino: await getRapportino(id),
      errore:
        "Arca non configurata: imposta ARCA_WEB_BASE_URL, ARCA_WEB_USER e ARCA_WEB_PASSWORD.",
    };
  }

  // Codice cliente: snapshot sul rapportino, fallback sull'anagrafica corrente.
  let cdCf = (corrente.arca_cd_cf ?? "").trim();
  if (!cdCf && corrente.cliente_id) {
    const cliente = await getCliente(corrente.cliente_id);
    cdCf = (cliente?.arca_cd_cf ?? "").trim();
  }
  if (!cdCf) {
    return segnaErrore(
      id,
      "Cliente senza codice Arca (cd_cf). Risincronizza le anagrafiche clienti e riprova.",
      opts.operatoreId
    );
  }

  const payload = costruisciPayloadArca(
    { ...corrente, arca_cd_cf: cdCf },
    { cdDo: cfg.cdDo, articolo: cfg.articolo, prezzo: cfg.prezzo }
  );
  if (!payload.ok) {
    return segnaErrore(id, payload.errore, opts.operatoreId);
  }

  // Claim atomico: solo chi riesce a portare lo stato a `in_corso` invia.
  const now = new Date().toISOString();
  const stale = new Date(Date.now() - STALE_IN_CORSO_MS).toISOString();
  const claim = await db
    .prepare(
      `UPDATE rapportini SET
         arca_stato = 'in_corso',
         arca_errore = NULL,
         arca_ultimo_tentativo = @now,
         arca_tentativi = COALESCE(arca_tentativi, 0) + 1
       WHERE id = @id
         AND (
           arca_stato IN ('da_configurare','da_inviare','errore')
           OR (
             arca_stato = 'in_corso'
             AND (arca_ultimo_tentativo IS NULL OR arca_ultimo_tentativo < @stale)
           )
         )`
    )
    .run({ id, now, stale });

  if ((claim.changes ?? 0) === 0) {
    const aggiornato = await getRapportino(id);
    if (aggiornato?.arca_stato === "inviato") {
      return {
        ok: true,
        stato: "inviato",
        rapportino: aggiornato,
        idDotes: aggiornato.arca_id_dotes ?? undefined,
        numeroDoc: aggiornato.arca_numero_doc ?? undefined,
        esercizio: aggiornato.arca_esercizio ?? undefined,
        giaInviato: true,
      };
    }
    return {
      ok: false,
      stato: aggiornato?.arca_stato ?? "errore",
      rapportino: aggiornato,
      errore: "Invio ad Arca già in corso. Attendi o riprova tra qualche minuto.",
    };
  }

  try {
    const http = await postCreateDocument(cfg, payload.documento);
    if (!http.ok || !http.risposta) {
      return segnaErrore(
        id,
        http.errore ?? "Invio ad Arca non riuscito.",
        opts.operatoreId
      );
    }

    const esito = http.risposta;
    const inviatoIl = new Date().toISOString();
    await db
      .prepare(
        `UPDATE rapportini SET
           arca_stato = 'inviato',
           arca_id_dotes = @id_dotes,
           arca_numero_doc = @numero,
           arca_esercizio = @esercizio,
           arca_inviato_il = @inviato_il,
           arca_ultimo_tentativo = @inviato_il,
           arca_errore = NULL,
           arca_riferimento = @numero,
           stato = 'esportato',
           data_aggiornamento = @inviato_il
         WHERE id = @id`
      )
      .run({
        id,
        id_dotes: esito.idDotes ?? null,
        numero: esito.numeroDoc ?? null,
        esercizio: esito.esercizio ?? null,
        inviato_il: inviatoIl,
      });

    await registra({
      operatoreId: opts.operatoreId ?? null,
      origine: opts.operatoreId ? "utente" : "sistema",
      azione: "rapportino.arca_inviato",
      entita: "rapportino",
      entitaId: id,
      dettagli: {
        numero: corrente.numero,
        ticket: corrente.ticket_numero,
        id_dotes: esito.idDotes,
        numero_doc: esito.numeroDoc,
        esercizio: esito.esercizio,
      },
    });

    const aggiornato = await getRapportino(id);
    return {
      ok: true,
      stato: "inviato",
      rapportino: aggiornato,
      idDotes: esito.idDotes,
      numeroDoc: esito.numeroDoc,
      esercizio: esito.esercizio,
    };
  } catch (err) {
    return segnaErrore(
      id,
      err instanceof Error ? err.message : "Errore imprevisto durante l'invio ad Arca.",
      opts.operatoreId
    );
  }
}
