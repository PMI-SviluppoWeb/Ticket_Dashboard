import test from "node:test";
import assert from "node:assert/strict";
import { regoleTriage } from "../email-classifier";

test("commerciale@cliente non e' marketing solo per il nome della casella", () => {
  const regola = regoleTriage({
    from: "commerciale@poliespanso.it",
    subject: "R: Sulla gestione del CapoArea",
  });
  assert.equal(regola, null);
});

test("newsletter@ viene ignorata dalle regole deterministiche", () => {
  const regola = regoleTriage({
    from: "newsletter@example.com",
    subject: "Novita del mese",
  });
  assert.equal(regola?.esito, "ignora");
});

test("no-reply@ viene ignorato", () => {
  const regola = regoleTriage({
    from: "no-reply@example.com",
    subject: "Notifica",
  });
  assert.equal(regola?.esito, "ignora");
});

test("Auto-Submitted viene ignorato", () => {
  const regola = regoleTriage({
    from: "cliente@example.com",
    subject: "Risposta",
    headers: { "Auto-Submitted": "auto-replied" },
  });
  assert.equal(regola?.esito, "ignora");
});

test("List-Unsubscribe viene ignorato", () => {
  const regola = regoleTriage({
    from: "info@example.com",
    subject: "Aggiornamento",
    headers: { "List-Unsubscribe": "<mailto:unsubscribe@example.com>" },
  });
  assert.equal(regola?.esito, "ignora");
});

test("oggetto promozionale viene ignorato per un mittente sconosciuto", () => {
  const regola = regoleTriage({
    from: "info@example.com",
    subject: "Black Friday: 50% off",
  });
  assert.equal(regola?.esito, "ignora");
});
