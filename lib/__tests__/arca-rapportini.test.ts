import test from "node:test";
import assert from "node:assert/strict";
import {
  costruisciPayloadArca,
  dataDocumentoArca,
  interpretaRispostaArca,
} from "../arca-rapportini-payload";
import type { Rapportino } from "../types";

function base(overrides: Partial<Rapportino> = {}): Rapportino {
  return {
    id: "rap-1",
    ticket_id: "ticket-1",
    cliente_id: "C001579",
    numero: "RAP-953983",
    stato: "confermato",
    data_creazione: "2026-11-24T15:50:00.000Z",
    data_aggiornamento: "2026-11-24T15:50:00.000Z",
    data_chiusura: "24/11/2026, 16:50",
    operatore_id: "op-1",
    operatore: "Mirko Pandolfi",
    cliente_ragione_sociale: "A FOR A S.R.L.",
    cliente_partita_iva: "01234567890",
    cliente_indirizzo: "Via Roma 1",
    cliente_citta: "Milano",
    cliente_provincia: "MI",
    cliente_cap: "20100",
    cliente_email: "info@afora.it",
    cliente_telefono: "+39 000 0000000",
    ticket_numero: "TICK-953983",
    modulo_software: "Altro",
    sommario: "Richiesta modifiche",
    descrizione: "Descrizione",
    attivita: "Intervento su Arca Web",
    note_aggiuntive: null,
    minuti_totali: 180,
    voci: [
      { operatore: "Mirko Pandolfi", minuti: 90, voci: 2 },
      { operatore: "Enzo", minuti: 90, voci: 1 },
    ],
    arca_stato: "da_inviare",
    arca_riferimento: null,
    arca_inviato_il: null,
    arca_errore: null,
    arca_cd_cf: "C001579",
    arca_id_dotes: null,
    arca_numero_doc: null,
    arca_esercizio: null,
    arca_tentativi: 0,
    arca_ultimo_tentativo: null,
    creato_da: null,
    ...overrides,
  };
}

const opzioni = { cdDo: "V05", articolo: "INT", prezzo: null };

test("data documento: usa la data di chiusura italiana a mezzanotte", () => {
  assert.equal(dataDocumentoArca(base()), "2026-11-24T00:00:00");
});

test("payload: una riga per operatore con ore e articolo INT", () => {
  const esito = costruisciPayloadArca(base(), opzioni);
  assert.equal(esito.ok, true);
  if (!esito.ok) return;
  const doc = esito.documento;
  assert.equal(doc.cd_do, "V05");
  assert.equal(doc.cd_cf, "C001579");
  assert.equal(doc.set_dorig.length, 2);
  assert.deepEqual(
    doc.set_dorig.map((r) => r.qta),
    [1.5, 1.5]
  );
  assert.equal(doc.set_dorig[0].cd_ar, "INT");
  assert.match(doc.set_dorig[0].noteriga ?? "", /Mirko Pandolfi/);
  assert.equal(doc.set_dorig[0].prezzounitariov, undefined);
  assert.match(doc.notepiede ?? "", /RAP-953983/);
  assert.match(doc.notepiede ?? "", /TICK-953983/);
});

test("payload: 10 minuti diventano 0,17 ore (2 decimali)", () => {
  const esito = costruisciPayloadArca(
    base({
      minuti_totali: 10,
      voci: [{ operatore: "Mirko Pandolfi", minuti: 10, voci: 1 }],
    }),
    opzioni
  );
  assert.equal(esito.ok, true);
  if (!esito.ok) return;
  assert.equal(esito.documento.set_dorig[0].qta, 0.17);
  assert.match(esito.documento.set_dorig[0].noteriga ?? "", /Mirko Pandolfi/);
});

test("payload: prezzo esplicito applicato a tutte le righe", () => {
  const esito = costruisciPayloadArca(base(), { ...opzioni, prezzo: 80 });
  assert.equal(esito.ok, true);
  if (!esito.ok) return;
  assert.deepEqual(
    esito.documento.set_dorig.map((r) => r.prezzounitariov),
    [80, 80]
  );
});

test("payload: totale diverso dalle voci produce una riga con il totale", () => {
  const esito = costruisciPayloadArca(
    base({
      minuti_totali: 180,
      voci: [
        { operatore: "Mirko Pandolfi", minuti: 90, voci: 1 },
        { operatore: "Enzo", minuti: 30, voci: 1 },
      ],
    }),
    opzioni
  );
  assert.equal(esito.ok, true);
  if (!esito.ok) return;
  assert.equal(esito.documento.set_dorig.length, 1);
  assert.equal(esito.documento.set_dorig[0].qta, 3);
  assert.match(esito.documento.set_dorig[0].noteriga ?? "", /Mirko Pandolfi/);
  assert.match(esito.documento.set_dorig[0].noteriga ?? "", /Enzo/);
});

test("payload: rifiuta un rapportino senza ore", () => {
  const esito = costruisciPayloadArca(base({ minuti_totali: 0, voci: [] }), opzioni);
  assert.equal(esito.ok, false);
});

test("payload: rifiuta un cliente senza codice Arca", () => {
  const esito = costruisciPayloadArca(
    base({ arca_cd_cf: null, cliente_id: null }),
    opzioni
  );
  assert.equal(esito.ok, false);
  if (!esito.ok) assert.match(esito.errore, /cd_cf/);
});

test("risposta: documento creato con numero normalizzato", () => {
  const esito = interpretaRispostaArca([
    {
      item: 1,
      id_dotesnew: 24710,
      errorCount: 0,
      errorList: [],
      data: { numerodoc: "    52    ", esanno: "2026", cd_mgesercizio: "2026" },
    },
  ]);
  assert.equal(esito.ok, true);
  assert.equal(esito.idDotes, "24710");
  assert.equal(esito.numeroDoc, "52");
  assert.equal(esito.esercizio, "2026");
});

test("risposta: errorCount > 0 non e' un successo", () => {
  const esito = interpretaRispostaArca([
    {
      id_dotesnew: null,
      errorCount: 1,
      errorList: ["Il campo Cd_CF e' obbligatorio"],
      data: {},
    },
  ]);
  assert.equal(esito.ok, false);
  assert.equal(esito.errorCount, 1);
  assert.match(esito.errori.join(" "), /Cd_CF/);
});

test("risposta: senza id_dotesnew non e' un successo", () => {
  const esito = interpretaRispostaArca([{ errorCount: 0, errorList: [], data: {} }]);
  assert.equal(esito.ok, false);
});
