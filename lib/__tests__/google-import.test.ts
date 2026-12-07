import assert from "node:assert/strict";
import test from "node:test";
import { mappaEventoGoogle } from "../import-calendario";

// Il mapping Google → modello interno decide come un evento appare nel
// calendario: qui si verificano la conversione di fuso, l'evento "tutto il
// giorno" (DTEND esclusiva) e lo scarto delle cancellazioni.

test("evento Google UTC convertito in ora di Roma", () => {
  const e = mappaEventoGoogle(
    {
      id: "evt1",
      iCalUID: "uid1@google",
      summary: "Call",
      status: "confirmed",
      start: { dateTime: "2026-07-01T12:00:00Z" },
      end: { dateTime: "2026-07-01T13:00:00Z" },
    },
    "Europe/Rome"
  );
  assert.ok(e);
  assert.ok(e?.inizioUtc?.endsWith("Z"));
  assert.equal(e?.dataInizio, "2026-07-01T14:00");
  assert.equal(e?.dataScadenza, "2026-07-01T15:00");
  assert.equal(e?.tuttoIlGiorno, false);
  assert.equal(e?.icalUid, "uid1@google");
});

test("evento Google tutto il giorno usa date esclusive", () => {
  const e = mappaEventoGoogle(
    {
      id: "evt2",
      summary: "Festivo",
      start: { date: "2026-04-25" },
      end: { date: "2026-04-26" },
    },
    "Europe/Rome"
  );
  assert.ok(e);
  assert.equal(e?.tuttoIlGiorno, true);
  assert.equal(e?.dataInizio, "2026-04-25T00:00");
  assert.equal(e?.dataScadenza, "2026-04-25T23:59");
  assert.equal(e?.inizioUtc, null);
});

test("evento Google cancellato viene scartato", () => {
  const e = mappaEventoGoogle(
    {
      id: "evt3",
      status: "cancelled",
      start: { dateTime: "2026-07-01T12:00:00Z" },
      end: { dateTime: "2026-07-01T13:00:00Z" },
    },
    "Europe/Rome"
  );
  assert.equal(e, null);
});

test("istanza ricorrente conserva il riferimento alla serie", () => {
  const e = mappaEventoGoogle(
    {
      id: "evt4_20260112",
      recurringEventId: "evt4",
      start: { dateTime: "2026-01-12T09:00:00+01:00" },
      end: { dateTime: "2026-01-12T09:30:00+01:00" },
    },
    "Europe/Rome"
  );
  assert.ok(e);
  assert.equal(e?.serieId, "evt4");
  assert.equal(e?.dataInizio, "2026-01-12T09:00");
});
