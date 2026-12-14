import assert from "node:assert/strict";
import test from "node:test";
import {
  decidiCandidatoOggetto,
  normalizzaOggetto,
  sembraRisposta,
} from "../email-headers";

// Fallback per oggetto del threading: un errore qui aggancia una risposta al
// ticket sbagliato (o ne crea un doppione). Le funzioni sono pure, quindi si
// testano senza database.

test("normalizzaOggetto toglie Re/Fwd e i tag tra parentesi", () => {
  assert.equal(normalizzaOggetto("Re: Problema stampa"), "problema stampa");
  assert.equal(normalizzaOggetto("R: Problema stampa"), "problema stampa");
  assert.equal(normalizzaOggetto("FWD: Problema stampa"), "problema stampa");
  assert.equal(
    normalizzaOggetto("RE: FWD: [Ticket] Problema   stampa "),
    "problema stampa"
  );
  assert.equal(
    normalizzaOggetto("Re: [TICK-000123] [Support Desk] Ticket riaperto"),
    "ticket riaperto"
  );
});

test("normalizzaOggetto gestisce valori vuoti o assenti", () => {
  assert.equal(normalizzaOggetto(""), "");
  assert.equal(normalizzaOggetto("   "), "");
  assert.equal(normalizzaOggetto(null as unknown as string), "");
  assert.equal(normalizzaOggetto(undefined as unknown as string), "");
});

test("normalizzaOggetto conserva due oggetti identici a meno del prefisso", () => {
  assert.equal(
    normalizzaOggetto("Re: Errore fattura 12/2026"),
    normalizzaOggetto("Fwd: Errore fattura 12/2026")
  );
});

test("sembraRisposta riconosce i prefissi di risposta", () => {
  assert.equal(sembraRisposta("Re: problema"), true);
  assert.equal(sembraRisposta("RE:problema"), true);
  assert.equal(sembraRisposta("R: problema"), true);
  assert.equal(sembraRisposta("FWD: problema"), true);
  assert.equal(sembraRisposta("Fw: problema"), true);
  assert.equal(sembraRisposta("AW: problema"), true);
  assert.equal(sembraRisposta("Problema stampa"), false);
  assert.equal(sembraRisposta(""), false);
});

test("decidiCandidatoOggetto: nessun candidato non aggancia nulla", () => {
  assert.deepEqual(decidiCandidatoOggetto([]), {
    ticketId: null,
    suggeritoTicketId: null,
  });
});

test("decidiCandidatoOggetto: un solo candidato viene agganciato", () => {
  assert.deepEqual(decidiCandidatoOggetto(["t1"]), {
    ticketId: "t1",
    suggeritoTicketId: null,
  });
});

test("decidiCandidatoOggetto: piu' candidati non agganciano e suggeriscono il primo", () => {
  assert.deepEqual(decidiCandidatoOggetto(["t1", "t2"]), {
    ticketId: null,
    suggeritoTicketId: "t1",
  });
});
