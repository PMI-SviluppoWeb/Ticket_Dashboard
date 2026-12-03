import assert from "node:assert/strict";
import test from "node:test";
import {
  componiChiaveIdempotenza,
  ticketAppartieneAChiave,
} from "../chiavi-api-regole";

// Regola multi-tenant principale: le credenziali macchina (chiavi API) sono
// confini. Una chiave vede e scrive solo ciò che ha creato lei. Se una di
// queste asserzioni fallisce, un bot compromesso può leggere o iniettare
// dati nei ticket di un altro bot.

test("una chiave possiede solo i ticket che ha creato", () => {
  assert.equal(
    ticketAppartieneAChiave({ created_by_key_id: "chiave-a" }, "chiave-a"),
    true
  );
  assert.equal(
    ticketAppartieneAChiave({ created_by_key_id: "chiave-a" }, "chiave-b"),
    false
  );
});

test("i ticket non-API (chiave nulla) non appartengono a nessuna chiave", () => {
  assert.equal(ticketAppartieneAChiave({ created_by_key_id: null }, "chiave-a"), false);
  assert.equal(ticketAppartieneAChiave({}, "chiave-a"), false);
  assert.equal(ticketAppartieneAChiave(null, "chiave-a"), false);
  assert.equal(ticketAppartieneAChiave(undefined, "chiave-a"), false);
});

test("la chiave di idempotenza e' composta, non la stringa nuda", () => {
  // Due bot con la stessa Idempotency-Key devono produrre chiavi DIFFERENTI.
  const a = componiChiaveIdempotenza("chiave-a", "stesso-uuid");
  const b = componiChiaveIdempotenza("chiave-b", "stesso-uuid");
  assert.notEqual(a, b);
  assert.equal(a, "chiave-a:stesso-uuid");
});

test("idempotenza: stesso bot + stessa chiave = stessa riga", () => {
  assert.equal(
    componiChiaveIdempotenza("chiave-a", "abc"),
    componiChiaveIdempotenza("chiave-a", "abc")
  );
});
