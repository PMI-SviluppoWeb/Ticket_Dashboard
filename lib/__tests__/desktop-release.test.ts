import assert from "node:assert/strict";
import test from "node:test";
import { analizzaLatestYml } from "../desktop-release-parse";

const MANIFEST = `version: 1.0.3
files:
  - url: Ticket-Dashboard-Setup-1.0.3.exe
    sha512: abc
    size: 81443008
path: Ticket-Dashboard-Setup-1.0.3.exe
sha512: abc
releaseDate: '2026-12-10T09:30:00.000Z'
`;

test("legge versione, installer e data dal manifest", () => {
  assert.deepEqual(analizzaLatestYml(MANIFEST), {
    versione: "1.0.3",
    nomeFile: "Ticket-Dashboard-Setup-1.0.3.exe",
    dataRilascio: "2026-12-10T09:30:00.000Z",
  });
});

test("usa la url di files se path manca", () => {
  const senzaPath = MANIFEST.replace(
    /^path:.*$/m,
    ""
  );
  assert.equal(
    analizzaLatestYml(senzaPath)?.nomeFile,
    "Ticket-Dashboard-Setup-1.0.3.exe"
  );
});

test("rifiuta manifest senza versione o con installer non ammesso", () => {
  assert.equal(analizzaLatestYml(MANIFEST.replace(/^version:.*$/m, "")), null);
  assert.equal(
    analizzaLatestYml(
      MANIFEST.replaceAll(
        "Ticket-Dashboard-Setup-1.0.3.exe",
        "..\\malware.exe"
      )
    ),
    null
  );
});
