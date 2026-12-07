import assert from "node:assert/strict";
import test from "node:test";
import { corpoTroppoGrande } from "../http-guard";

// Guard sulle route pubbliche: si chiama PRIMA di request.json(). Un limite
// mancante è il caso normale (Content-Length può non esserci), quindi non deve
// mai rifiutare per assenza dell'header.

function req(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/test", { method: "POST", headers });
}

test("un corpo oltre il limite viene rifiutato", () => {
  assert.equal(corpoTroppoGrande(req({ "content-length": "1048576" }), 1024), true);
});

test("un corpo entro il limite passa", () => {
  assert.equal(corpoTroppoGrande(req({ "content-length": "100" }), 1024), false);
});

test("senza Content-Length il controllo non blocca", () => {
  assert.equal(corpoTroppoGrande(req(), 1024), false);
});

test("Content-Length non numerico non fa esplodere il guard", () => {
  assert.equal(corpoTroppoGrande(req({ "content-length": "abc" }), 1024), false);
});
