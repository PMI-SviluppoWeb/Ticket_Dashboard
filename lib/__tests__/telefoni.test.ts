import assert from "node:assert/strict";
import test from "node:test";
import { cifreTelefono, telefonoChiave } from "../telefoni";

test("telefonoChiave riconosce lo stesso numero con formati diversi", () => {
  const atteso = "331234567";
  assert.equal(telefonoChiave("+39 333 123 4567"), atteso);
  assert.equal(telefonoChiave("0039 3331234567"), atteso);
  assert.equal(telefonoChiave("3331234567"), atteso);
  assert.equal(telefonoChiave("333-123-4567"), atteso);
});

test("telefonoChiave tiene le ultime 9 cifre per numeri italiani e internazionali", () => {
  assert.equal(telefonoChiave("02 12345678"), "212345678");
  assert.equal(telefonoChiave("+41 79 123 4567"), "791234567");
});

test("telefonoChiave scarta numeri troppo corti o vuoti", () => {
  assert.equal(telefonoChiave(""), null);
  assert.equal(telefonoChiave(null), null);
  assert.equal(telefonoChiave("12345"), null);
  assert.equal(telefonoChiave("n/d"), null);
  assert.equal(cifreTelefono("+39 (333) 12-34"), "393331234");
});
