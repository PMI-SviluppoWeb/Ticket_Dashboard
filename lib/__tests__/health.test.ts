import assert from "node:assert/strict";
import test from "node:test";
import { valutaHeartbeat } from "../health";

const ADESSO = Date.parse("2026-01-01T12:00:00.000Z");

function battito(etaMs: number) {
  return { ultimo_battito: new Date(ADESSO - etaMs).toISOString() };
}

test("heartbeat assente", () => {
  assert.deepEqual(valutaHeartbeat(null, { adesso: ADESSO }), {
    stato: "assente",
    eta_secondi: null,
  });
});

test("heartbeat fresco e' ok", () => {
  assert.deepEqual(valutaHeartbeat(battito(5_000), { adesso: ADESSO }), {
    stato: "ok",
    eta_secondi: 5,
  });
});

test("heartbeat oltre la soglia e' vecchio", () => {
  assert.deepEqual(
    valutaHeartbeat(battito(180_000), { adesso: ADESSO, maxEtaMs: 120_000 }),
    { stato: "vecchio", eta_secondi: 180 }
  );
});

test("heartbeat con data invalida", () => {
  assert.deepEqual(
    valutaHeartbeat({ ultimo_battito: "non-una-data" }, { adesso: ADESSO }),
    { stato: "invalido", eta_secondi: null }
  );
});

test("piccolo scarto di orologio nel futuro resta ok", () => {
  assert.deepEqual(valutaHeartbeat(battito(-10_000), { adesso: ADESSO }), {
    stato: "ok",
    eta_secondi: 0,
  });
});

test("battito molto nel futuro e' invalido", () => {
  const esito = valutaHeartbeat(battito(-600_000), { adesso: ADESSO });
  assert.equal(esito.stato, "invalido");
  assert.equal(esito.eta_secondi, -600);
});
