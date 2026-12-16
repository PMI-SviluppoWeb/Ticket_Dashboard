import assert from "node:assert/strict";
import test from "node:test";
import { normalizzaEmail, validaRegistrazione } from "../registrazione";

test("normalizzaEmail toglie spazi e minuscolizza", () => {
  assert.equal(normalizzaEmail("  Mario.Rossi@Azienda.IT "), "mario.rossi@azienda.it");
});

test("accetta nome, email e password validi", () => {
  const esito = validaRegistrazione({
    nome: "  Mario Rossi ",
    email: " Mario.Rossi@Azienda.it ",
    password: "password1",
  });
  assert.equal(esito.ok, true);
  if (esito.ok) {
    assert.deepEqual(esito.dati, {
      nome: "Mario Rossi",
      email: "mario.rossi@azienda.it",
      password: "password1",
    });
  }
});

test("rifiuta nome mancante o troppo corto", () => {
  const vuoto = validaRegistrazione({ nome: "  ", email: "a@b.it", password: "password1" });
  assert.equal(vuoto.ok, false);
  const corto = validaRegistrazione({ nome: "M", email: "a@b.it", password: "password1" });
  assert.equal(corto.ok, false);
});

test("rifiuta email non valida", () => {
  for (const email of ["", "mario", "mario@", "mario@azienda", "mario @azienda.it"]) {
    const esito = validaRegistrazione({ nome: "Mario", email, password: "password1" });
    assert.equal(esito.ok, false, `email accettata per errore: ${email}`);
  }
});

test("rifiuta password troppo corta, vuota o troppo lunga", () => {
  assert.equal(validaRegistrazione({ nome: "Mario", email: "a@b.it", password: "" }).ok, false);
  assert.equal(validaRegistrazione({ nome: "Mario", email: "a@b.it", password: "1234567" }).ok, false);
  assert.equal(
    validaRegistrazione({ nome: "Mario", email: "a@b.it", password: "x".repeat(501) }).ok,
    false
  );
  assert.equal(
    validaRegistrazione({ nome: "Mario", email: "a@b.it", password: "x".repeat(500) }).ok,
    true
  );
});

test("rifiuta tipi non stringa senza esplodere", () => {
  assert.equal(validaRegistrazione({ nome: 1, email: "a@b.it", password: "password1" }).ok, false);
  assert.equal(validaRegistrazione({ nome: "Mario", email: null, password: "password1" }).ok, false);
});
