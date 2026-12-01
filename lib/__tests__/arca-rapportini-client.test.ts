import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { postCreateDocument } from "../arca-rapportini-client";
import type { ArcaDocumento } from "../arca-rapportini-payload";

const documento: ArcaDocumento = {
  cd_do: "V05",
  cd_cf: "C001579",
  datadoc: "2026-11-24T00:00:00",
  notepiede: "RAP-1",
  set_dorig: [{ cd_ar: "INT", qta: 1.5, noteriga: "Intervento" }],
};

async function withServer(
  handler: (req: IncomingMessage, res: ServerResponse, body: string) => void,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => handler(req, res, body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function config(baseUrl: string, retries = 0) {
  return {
    baseUrl,
    user: "mock",
    password: "mock",
    createDocPath: "/factory/api_internal/dotes/CreateDocuments",
    timeoutMs: 2_000,
    retries,
  };
}

test("CreateDocEng: invia Basic auth, payload e legge la risposta", async () => {
  let ricevuto = "";
  let auth = "";
  await withServer(
    (req, res, body) => {
      auth = String(req.headers.authorization ?? "");
      ricevuto = body;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify([
          {
            id_dotesnew: 999,
            errorCount: 0,
            errorList: [],
            data: { numerodoc: "    52    ", esanno: "2026" },
          },
        ])
      );
    },
    async (baseUrl) => {
      const esito = await postCreateDocument(config(baseUrl), documento);
      assert.equal(esito.ok, true);
      assert.equal(esito.risposta?.idDotes, "999");
      assert.equal(esito.risposta?.numeroDoc, "52");
    }
  );
  assert.equal(
    auth,
    `Basic ${Buffer.from("mock:mock", "utf8").toString("base64")}`
  );
  const json = JSON.parse(ricevuto);
  assert.equal(json.newdocs[0].cd_do, "V05");
  assert.equal(json.newdocs[0].set_dorig[0].cd_ar, "INT");
});

test("CreateDocEng: 401 non viene ritentato", async () => {
  let richieste = 0;
  await withServer(
    (_req, res) => {
      richieste += 1;
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
    },
    async (baseUrl) => {
      const esito = await postCreateDocument(config(baseUrl, 2), documento);
      assert.equal(esito.ok, false);
      assert.match(esito.errore ?? "", /credenziali/i);
    }
  );
  assert.equal(richieste, 1);
});

test("CreateDocEng: 500 viene ritentato, poi successo", async () => {
  let richieste = 0;
  await withServer(
    (_req, res) => {
      richieste += 1;
      if (richieste === 1) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("errore temporaneo");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify([
          { id_dotesnew: 1000, errorCount: 0, errorList: [], data: { numerodoc: "53" } },
        ])
      );
    },
    async (baseUrl) => {
      const esito = await postCreateDocument(config(baseUrl, 2), documento);
      assert.equal(esito.ok, true);
      assert.equal(esito.risposta?.numeroDoc, "53");
    }
  );
  assert.equal(richieste, 2);
});

test("CreateDocEng: handshake ArcadyaSessionId e invio col cookie", async () => {
  let richieste = 0;
  let cookieSeconda = "";
  await withServer(
    (req, res) => {
      richieste += 1;
      if (richieste === 1) {
        res.writeHead(200, {
          "Content-Type": "text/plain",
          "Set-Cookie": "ArcadyaSessionId=abc123; path=/",
        });
        res.end("Authorized.");
        return;
      }
      cookieSeconda = String(req.headers.cookie ?? "");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify([
          {
            id_dotesnew: 1234,
            errorCount: 0,
            errorList: [],
            data: { numerodoc: "60" },
          },
        ])
      );
    },
    async (baseUrl) => {
      const esito = await postCreateDocument(config(baseUrl), documento);
      assert.equal(esito.ok, true);
      assert.equal(esito.risposta?.numeroDoc, "60");
    }
  );
  assert.equal(richieste, 2);
  assert.match(cookieSeconda, /ArcadyaSessionId=abc123/);
});

test("CreateDocEng: Authorized anche col cookie produce errore chiaro", async () => {
  let richieste = 0;
  await withServer(
    (_req, res) => {
      richieste += 1;
      res.writeHead(200, {
        "Content-Type": "text/plain",
        "Set-Cookie": "ArcadyaSessionId=xyz; path=/",
      });
      res.end("Authorized.");
    },
    async (baseUrl) => {
      const esito = await postCreateDocument(config(baseUrl), documento);
      assert.equal(esito.ok, false);
      assert.match(esito.errore ?? "", /percorso|sessione/i);
    }
  );
  assert.equal(richieste, 2);
});

test("CreateDocEng: errorCount > 0 non viene ritentato", async () => {
  let richieste = 0;
  await withServer(
    (_req, res) => {
      richieste += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify([
          {
            id_dotesnew: null,
            errorCount: 1,
            errorList: ["Il campo Cd_CF e' obbligatorio"],
            data: {},
          },
        ])
      );
    },
    async (baseUrl) => {
      const esito = await postCreateDocument(config(baseUrl, 2), documento);
      assert.equal(esito.ok, false);
      assert.match(esito.errore ?? "", /Cd_CF/);
    }
  );
  assert.equal(richieste, 1);
});
