import assert from "node:assert/strict";
import test from "node:test";
import { eMittenteIgnorato, parseRegoleIgnorati } from "../email-ignorati";

test("ignorati: match esatto dell'indirizzo e del +tag", () => {
  const regole = parseRegoleIgnorati(["report@pve.localdomain"]);
  assert.equal(eMittenteIgnorato("report@pve.localdomain", regole), true);
  assert.equal(eMittenteIgnorato("REPORT+test@pve.localdomain", regole), true);
  assert.equal(eMittenteIgnorato("cliente@example.com", regole), false);
});

test("ignorati: match per dominio e righe non valide scartate", () => {
  const regole = parseRegoleIgnorati(["@server.local", "nonvalido", ""]);
  assert.deepEqual(regole, { indirizzi: [], domini: ["server.local"] });
  assert.equal(eMittenteIgnorato("root@server.local", regole), true);
  assert.equal(eMittenteIgnorato("root@altro.local", regole), false);
});
