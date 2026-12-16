import assert from "node:assert/strict";
import test from "node:test";
import {
  aggiungiGiorniChiave,
  chiaveGiornoRoma,
  dataLocaleRoma,
  dataOraMs,
  formattaDataOraItaliana,
  giornoDopoRomaIso,
  inizioGiornoRomaIso,
  isoLocaleRoma,
  meseCorrenteRoma,
  partiRoma,
  romaWallMs,
  ultimiGiorniRoma,
} from "../tempo";

// Questi test usano sempre istanti UTC espliciti ("Z"): l'esito non deve
// dipendere dal fuso del processo (in produzione il container gira in UTC).
test("partiRoma converte un istante UTC nell'ora di parete di Roma", () => {
  assert.deepEqual(partiRoma(new Date("2026-01-15T08:30:00.000Z")), {
    anno: 2026,
    mese: 1,
    giorno: 15,
    ore: 9,
    minuti: 30,
    secondi: 0,
  });
  // Ora legale: UTC+2.
  assert.deepEqual(partiRoma(new Date("2026-07-15T07:00:00.000Z")), {
    anno: 2026,
    mese: 7,
    giorno: 15,
    ore: 9,
    minuti: 0,
    secondi: 0,
  });
});

test("chiaveGiornoRoma usa il giorno di Roma, non quello UTC", () => {
  assert.equal(chiaveGiornoRoma(new Date("2026-01-15T23:30:00.000Z")), "2026-01-16");
  assert.equal(chiaveGiornoRoma(new Date("2026-07-15T22:30:00.000Z")), "2026-07-16");
  assert.equal(chiaveGiornoRoma(new Date("2026-07-15T21:59:00.000Z")), "2026-07-15");
});

test("formattaDataOraItaliana usa l'ora di Roma in inverno e in estate", () => {
  assert.equal(
    formattaDataOraItaliana(new Date("2026-01-15T08:30:00.000Z")),
    "15/01/2026, 09:30"
  );
  assert.equal(
    formattaDataOraItaliana(new Date("2026-07-15T12:34:00.000Z")),
    "15/07/2026, 14:34"
  );
});

test("romaWallMs converte l'ora di parete di Roma in UTC, anche a mezzanotte", () => {
  assert.equal(romaWallMs(2026, 1, 15, 9, 30), Date.parse("2026-01-15T08:30:00.000Z"));
  assert.equal(romaWallMs(2026, 7, 15, 9, 0), Date.parse("2026-07-15T07:00:00.000Z"));
  assert.equal(romaWallMs(2026, 1, 15, 0, 0), Date.parse("2026-01-14T23:00:00.000Z"));
  assert.equal(romaWallMs(2026, 7, 15, 0, 0), Date.parse("2026-07-14T22:00:00.000Z"));
});

test("confini di giornata Roma corretti nei giorni di cambio ora", () => {
  // 29 marzo 2026: ora legale (UTC+2), mezzanotte = 28/03 23:00Z.
  assert.equal(inizioGiornoRomaIso("2026-03-29"), "2026-03-28T23:00:00.000Z");
  // 25 ottobre 2026: ora solare (UTC+1), mezzanotte = 24/10 22:00Z.
  assert.equal(inizioGiornoRomaIso("2026-10-25"), "2026-10-24T22:00:00.000Z");
  assert.equal(giornoDopoRomaIso("2026-03-29"), "2026-03-29T22:00:00.000Z");
  assert.equal(giornoDopoRomaIso("2026-10-25"), "2026-10-25T23:00:00.000Z");
});

test("isoLocaleRoma e dataLocaleRoma leggono l'ora di Roma", () => {
  assert.equal(
    isoLocaleRoma(new Date("2026-07-15T07:05:00.000Z")),
    "2026-07-15T09:05"
  );
  assert.equal(dataLocaleRoma("2026-01-15T23:30:00.000Z"), "2026-01-16");
  assert.equal(dataLocaleRoma("2026-07-15T07:00:00+02:00"), "2026-07-15");
});

test("dataOraMs interpreta correttamente ISO con fuso, ISO naive e storico italiano", () => {
  assert.equal(dataOraMs("2026-01-15T08:30:00.000Z"), Date.parse("2026-01-15T08:30:00.000Z"));
  // ISO naive = ora di parete a Roma.
  assert.equal(dataOraMs("2026-07-15T09:30"), Date.parse("2026-07-15T07:30:00.000Z"));
  // Storico italiano = ora di parete a Roma.
  assert.equal(dataOraMs("15/01/2026, 09:30"), Date.parse("2026-01-15T08:30:00.000Z"));
  assert.equal(dataOraMs("15/07/2026, 09:30"), Date.parse("2026-07-15T07:30:00.000Z"));
  assert.equal(dataOraMs("non-data"), null);
});

test("meseCorrenteRoma e ultimiGiorniRoma seguono il calendario di Roma", () => {
  // 31 gennaio 23:30 UTC = 1 febbraio 00:30 a Roma.
  assert.deepEqual(meseCorrenteRoma(new Date("2026-01-31T23:30:00.000Z")), {
    da: "2026-02-01",
    a: "2026-02-28",
  });
  assert.equal(aggiungiGiorniChiave("2026-03-01", -1), "2026-02-28");
  assert.deepEqual(ultimiGiorniRoma(Date.parse("2026-01-01T00:30:00.000Z"), 3), [
    "2025-12-30",
    "2025-12-31",
    "2026-01-01",
  ]);
});
