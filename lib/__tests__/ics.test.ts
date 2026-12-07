import assert from "node:assert/strict";
import test from "node:test";
import { parseIcs } from "../ics";

// Il parser ICS decide cosa entra nel calendario dal mondo esterno: fusi,
// ricorrenze e "tutto il giorno" sono i tre punti in cui un errore produce
// eventi visibilmente sbagliati (un'ora di scarto, il giorno prima, doppioni).

function ics(vevent: string): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//test//IT",
    "BEGIN:VEVENT",
    vevent,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

test("evento singolo con TZID: ora di parete invariata a Roma", () => {
  const out = parseIcs(
    ics(
      [
        "UID:uno@test",
        "SUMMARY:Corso",
        "DTSTART;TZID=Europe/Rome:20260115T093000",
        "DTEND;TZID=Europe/Rome:20260115T110000",
      ].join("\r\n")
    )
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].inizio, "2026-01-15T09:30");
  assert.equal(out[0].fine, "2026-01-15T11:00");
  assert.equal(out[0].tuttoIlGiorno, false);
});

test("evento UTC convertito in ora di Roma (ora legale)", () => {
  const out = parseIcs(
    ics(
      [
        "UID:utc@test",
        "SUMMARY:Call",
        "DTSTART:20260701T120000Z",
        "DTEND:20260701T130000Z",
      ].join("\r\n")
    )
  );
  assert.equal(out.length, 1);
  // Luglio: Europe/Rome e' UTC+2.
  assert.equal(out[0].inizio, "2026-07-01T14:00");
  assert.equal(out[0].fine, "2026-07-01T15:00");
  assert.ok(out[0].inizioUtc?.endsWith("Z"));
});

test("evento tutto il giorno singolo occupa la giornata", () => {
  const out = parseIcs(
    ics(
      [
        "UID:all@test",
        "SUMMARY:Festivo",
        "DTSTART;VALUE=DATE:20260425",
        "DTEND;VALUE=DATE:20260426",
      ].join("\r\n")
    )
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].tuttoIlGiorno, true);
  assert.equal(out[0].inizio, "2026-04-25T00:00");
  assert.equal(out[0].fine, "2026-04-25T23:59");
  assert.equal(out[0].inizioUtc, null);
});

test("evento tutto il giorno su piu' giorni (DTEND esclusiva)", () => {
  const out = parseIcs(
    ics(
      [
        "UID:multi@test",
        "SUMMARY:Ferie",
        "DTSTART;VALUE=DATE:20260110",
        "DTEND;VALUE=DATE:20260113",
      ].join("\r\n")
    )
  );
  assert.equal(out.length, 1);
  assert.equal(out[0].inizio, "2026-01-10T00:00");
  assert.equal(out[0].fine, "2026-01-12T23:59");
});

test("RRULE settimanale con COUNT produce N occorrenze", () => {
  const out = parseIcs(
    ics(
      [
        "UID:weekly@test",
        "SUMMARY:Standup",
        "DTSTART;TZID=Europe/Rome:20260105T090000",
        "DTEND;TZID=Europe/Rome:20260105T093000",
        "RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=3",
      ].join("\r\n")
    )
  );
  assert.equal(out.length, 3);
  assert.deepEqual(
    out.map((e) => e.inizio),
    ["2026-01-05T09:00", "2026-01-12T09:00", "2026-01-19T09:00"]
  );
});

test("EXDATE esclude l'occorrenza indicata", () => {
  const out = parseIcs(
    ics(
      [
        "UID:ex@test",
        "SUMMARY:Meeting",
        "DTSTART;TZID=Europe/Rome:20260105T090000",
        "DTEND;TZID=Europe/Rome:20260105T093000",
        "RRULE:FREQ=DAILY;COUNT=3",
        "EXDATE;TZID=Europe/Rome:20260106T090000",
      ].join("\r\n")
    )
  );
  assert.equal(out.length, 2);
  assert.deepEqual(
    out.map((e) => e.inizio),
    ["2026-01-05T09:00", "2026-01-07T09:00"]
  );
});

test("la finestra taglia le ricorrenze fuori intervallo", () => {
  const out = parseIcs(
    ics(
      [
        "UID:window@test",
        "SUMMARY:Quotidiano",
        "DTSTART;TZID=Europe/Rome:20260101T080000",
        "DTEND;TZID=Europe/Rome:20260101T083000",
        "RRULE:FREQ=DAILY;COUNT=30",
      ].join("\r\n")
    ),
    { dal: "2026-01-10T00:00", al: "2026-01-12T23:59" }
  );
  assert.deepEqual(
    out.map((e) => e.inizio),
    ["2026-01-10T08:00", "2026-01-11T08:00", "2026-01-12T08:00"]
  );
});
