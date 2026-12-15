import test from "node:test";
import assert from "node:assert/strict";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import {
  arrotondaQta,
  postCreateDocument,
  qtaPerDefaultRiga,
} from "../arca-rapportini-client";
import type { ArcaDocumento } from "../arca-rapportini-payload";

const documento: ArcaDocumento = {
  cd_do: "V05",
  cd_cf: "C001750",
  datadoc: "2026-11-30T00:00:00",
  notepiede: "RAP-1",
  set_dorig: [{ cd_ar: "INT", qta: 1, noteriga: "Intervento" }],
};

const defaultsTesta = {
  cd_do: "V05",
  cd_cf: "C001750",
  datadoc: "2026-11-30T00:00:00",
  cd_ls_1: "LVEND  ",
  cd_ls_2: "LIST1  ",
  cd_vl: "EUR",
  cambio: 1,
  esecutivo: true,
};

const defaultsRiga = {
  cd_ar: "INT",
  cd_armisura: "HR",
  fattoretoum1: 1,
  cd_cgconto: "07010101004 ",
  cd_aliquota: "22 ",
  cd_ls_1: "LVEND  ",
  cd_ls_2: "LIST1  ",
  cd_vl: "EUR",
  cambio: 1,
  id_lsarticolo: 1894,
  decimali: 2,
  decimaliprzun: 3,
  prezzo: 80,
  descrizione: "Intervento Tecnico",
};

interface Registrazione {
  metodo: string;
  url: string;
  body: string;
}

async function withServer(
  handler: (
    req: IncomingMessage,
    res: ServerResponse,
    body: string
  ) => void,
  fn: (baseUrl: string, richieste: Registrazione[]) => Promise<void>
): Promise<void> {
  const richieste: Registrazione[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      richieste.push({
        metodo: String(req.method ?? ""),
        url: String(req.url ?? ""),
        body,
      });
      handler(req, res, body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`, richieste);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function config(baseUrl: string) {
  return { apiBaseUrl: baseUrl, apiKey: "mock", timeoutMs: 2_000 };
}

function rispondiJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

test("API Arca: crea testa + riga e legge numero/esercizio", async () => {
  let testaInviata: Record<string, unknown> = {};
  let rigaInviata: Record<string, unknown> = {};

  await withServer(
    (req, res, body) => {
      const url = String(req.url ?? "");
      if (req.method === "GET" && url.includes("/dbo_DOTes_Defaults(")) {
        rispondiJson(res, 200, { value: [defaultsTesta] });
        return;
      }
      if (req.method === "POST" && url === "/dbo_DOTes") {
        testaInviata = JSON.parse(body) as Record<string, unknown>;
        rispondiJson(res, 200, [
          {
            id_dotes: 900,
            numerodoc: "    99    ",
            esanno: "2026",
            cd_ls_1: "LVEND  ",
            cd_ls_2: "LIST1  ",
            cd_vl: "EUR",
            cambio: 1,
          },
        ]);
        return;
      }
      if (req.method === "GET" && url.startsWith("/dbo_dorig_defaults?")) {
        rispondiJson(res, 200, defaultsRiga);
        return;
      }
      if (req.method === "POST" && url === "/dbo_DORig") {
        rigaInviata = JSON.parse(body) as Record<string, unknown>;
        rispondiJson(res, 201, { id_dorig: 901, id_dotes: 900 });
        return;
      }
      rispondiJson(res, 404, { detail: "non atteso" });
    },
    async (baseUrl, richieste) => {
      const esito = await postCreateDocument(config(baseUrl), documento);
      assert.equal(esito.ok, true);
      assert.equal(esito.risposta?.idDotes, "900");
      assert.equal(esito.risposta?.numeroDoc, "99");
      assert.equal(esito.risposta?.esercizio, "2026");

      assert.equal(testaInviata.notepiede, "RAP-1");
      assert.equal(testaInviata.cd_do, "V05");
      assert.equal(rigaInviata.id_dotes, 900);
      assert.equal(rigaInviata.cd_aliquota, "22");
      assert.equal(rigaInviata.cd_cgconto, "07010101004");
      assert.equal(rigaInviata.omaggio, 1);
      assert.equal(rigaInviata.prezzounitariov, 80);

      const defaultTesta = richieste.find((r) =>
        r.url.includes("/dbo_DOTes_Defaults(")
      );
      assert.ok(defaultTesta);
      assert.match(defaultTesta.url, /DataDoc=2026-11-30T00:00:00Z/);
    }
  );
});

test("API Arca: Qta frazionaria: default con intero, riga con decimali", async () => {
  let defaultRowUrl = "";
  let rigaInviata: Record<string, unknown> = {};
  const documentoFrazionario: ArcaDocumento = {
    ...documento,
    set_dorig: [{ cd_ar: "INT", qta: 0.166666, noteriga: "Intervento 10 min" }],
  };

  await withServer(
    (req, res, body) => {
      const url = String(req.url ?? "");
      if (req.method === "GET" && url.includes("/dbo_DOTes_Defaults(")) {
        rispondiJson(res, 200, { value: [defaultsTesta] });
        return;
      }
      if (req.method === "POST" && url === "/dbo_DOTes") {
        rispondiJson(res, 200, [
          { id_dotes: 900, numerodoc: "99", esanno: "2026" },
        ]);
        return;
      }
      if (req.method === "GET" && url.startsWith("/dbo_dorig_defaults?")) {
        defaultRowUrl = url;
        rispondiJson(res, 200, defaultsRiga);
        return;
      }
      if (req.method === "POST" && url === "/dbo_DORig") {
        rigaInviata = JSON.parse(body) as Record<string, unknown>;
        rispondiJson(res, 201, { id_dorig: 901, id_dotes: 900 });
        return;
      }
      rispondiJson(res, 404, { detail: "non atteso" });
    },
    async (baseUrl) => {
      const esito = await postCreateDocument(config(baseUrl), documentoFrazionario);
      assert.equal(esito.ok, true);
      assert.match(defaultRowUrl, /[?&]Qta=1(&|$)/);
      assert.doesNotMatch(defaultRowUrl, /Qta=0\./);
      assert.equal(rigaInviata.qta, 0.17);
      assert.equal(rigaInviata.decimali, 2);
    }
  );
});

test("API Arca: helper Qta arrotondata ai decimali della riga", () => {
  assert.equal(qtaPerDefaultRiga(0.17), 1);
  assert.equal(qtaPerDefaultRiga(2.5), 3);
  assert.equal(arrotondaQta(0.166666, 2), 0.17);
  assert.equal(arrotondaQta(2.5, 2), 2.5);
});

test("API Arca: errore sulla riga fa rollback della testa", async () => {
  let deleteTesta = "";
  await withServer(
    (req, res, body) => {
      const url = String(req.url ?? "");
      if (req.method === "GET" && url.includes("/dbo_DOTes_Defaults(")) {
        rispondiJson(res, 200, { value: [defaultsTesta] });
        return;
      }
      if (req.method === "POST" && url === "/dbo_DOTes") {
        rispondiJson(res, 200, [
          { id_dotes: 900, numerodoc: "99", esanno: "2026" },
        ]);
        return;
      }
      if (req.method === "GET" && url.startsWith("/dbo_dorig_defaults?")) {
        rispondiJson(res, 200, defaultsRiga);
        return;
      }
      if (req.method === "POST" && url === "/dbo_DORig") {
        rispondiJson(res, 500, {
          title: "Database error",
          detail: "Transazione terminata nel trigger.",
        });
        return;
      }
      if (req.method === "DELETE" && url.startsWith("/dbo_DOTes/(")) {
        deleteTesta = url;
        rispondiJson(res, 200, {});
        return;
      }
      rispondiJson(res, 404, { detail: "non atteso" });
    },
    async (baseUrl) => {
      const esito = await postCreateDocument(config(baseUrl), documento);
      assert.equal(esito.ok, false);
      assert.match(esito.errore ?? "", /Database error/);
    }
  );
  assert.match(deleteTesta, /\/dbo_DOTes\/\(900\)/);
});

test("API Arca: errore sulla testa non lascia nulla da cancellare", async () => {
  let deletes = 0;
  await withServer(
    (req, res) => {
      const url = String(req.url ?? "");
      if (req.method === "GET" && url.includes("/dbo_DOTes_Defaults(")) {
        rispondiJson(res, 200, { value: [defaultsTesta] });
        return;
      }
      if (req.method === "POST" && url === "/dbo_DOTes") {
        rispondiJson(res, 400, {
          title: "Database constraint violation",
          detail: "Vincolo violato.",
        });
        return;
      }
      if (req.method === "DELETE") deletes += 1;
      rispondiJson(res, 404, { detail: "non atteso" });
    },
    async (baseUrl) => {
      const esito = await postCreateDocument(config(baseUrl), documento);
      assert.equal(esito.ok, false);
      assert.match(esito.errore ?? "", /Vincolo violato/);
    }
  );
  assert.equal(deletes, 0);
});
