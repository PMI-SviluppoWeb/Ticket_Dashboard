import assert from "node:assert/strict";
import test from "node:test";
import {
  calcolaRadiciThread,
  estraiRiferimenti,
  normalizzaMessageId,
  oggettoConToken,
} from "../email-headers";

// Header di threading: un errore qui aggancia la risposta al ticket sbagliato
// oppure crea un ticket doppio.

test("normalizzaMessageId aggiunge le parentesi angolari", () => {
  assert.equal(normalizzaMessageId("abc@x.it"), "<abc@x.it>");
  assert.equal(normalizzaMessageId(" <abc@x.it> "), "<abc@x.it>");
  assert.equal(normalizzaMessageId(""), null);
  assert.equal(normalizzaMessageId(null), null);
});

test("estraiRiferimenti legge piu' id dallo stesso header e deduplica", () => {
  const refs = estraiRiferimenti(
    "<a@x.it> <b@x.it>",
    "<a@x.it>",
    "c@x.it"
  );
  assert.deepEqual(refs, ["<a@x.it>", "<b@x.it>", "<c@x.it>"]);
});

test("oggettoConToken non duplica il token", () => {
  assert.equal(
    oggettoConToken("Re: problema stampa", "TICK-000042"),
    "[TICK-000042] Re: problema stampa"
  );
  assert.equal(
    oggettoConToken("[TICK-000042] Re: problema stampa", "TICK-000042"),
    "[TICK-000042] Re: problema stampa"
  );
  assert.equal(oggettoConToken("Re: x", null), "Re: x");
});

test("calcolaRadiciThread risale la catena di risposte fino alla prima email", () => {
  const radici = calcolaRadiciThread([
    {
      message_id: "<a@x.it>",
      in_reply_to: null,
      riferimenti: null,
      data_creazione: "2026-12-01T09:00:00.000Z",
    },
    {
      message_id: "<b@x.it>",
      in_reply_to: "<a@x.it>",
      riferimenti: "<a@x.it>",
      data_creazione: "2026-12-01T10:00:00.000Z",
    },
    {
      message_id: "<c@x.it>",
      in_reply_to: "<b@x.it>",
      riferimenti: "<a@x.it> <b@x.it>",
      data_creazione: "2026-12-01T11:00:00.000Z",
    },
  ]);
  assert.equal(radici.get("<a@x.it>"), "<a@x.it>");
  assert.equal(radici.get("<b@x.it>"), "<a@x.it>");
  assert.equal(radici.get("<c@x.it>"), "<a@x.it>");
});

test("calcolaRadiciThread sceglie la radice piu' vecchia quando References ne cita piu' di una", () => {
  const radici = calcolaRadiciThread([
    {
      message_id: "<vecchia@x.it>",
      data_creazione: "2026-11-01T09:00:00.000Z",
    },
    {
      message_id: "<recente@x.it>",
      in_reply_to: "<vecchia@x.it>",
      data_creazione: "2026-11-02T09:00:00.000Z",
    },
    {
      message_id: "<risposta@x.it>",
      in_reply_to: "<recente@x.it>",
      riferimenti: "<recente@x.it> <vecchia@x.it>",
      data_creazione: "2026-11-03T09:00:00.000Z",
    },
  ]);
  assert.equal(radici.get("<risposta@x.it>"), "<vecchia@x.it>");
});

test("calcolaRadiciThread lascia radice a un messaggio isolato", () => {
  const radici = calcolaRadiciThread([
    { message_id: "<solo@x.it>", data_creazione: "2026-12-01T09:00:00.000Z" },
  ]);
  assert.equal(radici.get("<solo@x.it>"), "<solo@x.it>");
});
