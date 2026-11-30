import {
  interpretaRispostaArca,
  messaggioErroriArca,
  type ArcaDocumento,
  type ArcaRisposta,
} from "./arca-rapportini-payload";

// ===========================================================================
// Client HTTP per CreateDocEng (documento V05).
//
// Modulo SENZA `server-only` e senza DB: riceve la configurazione e il payload
// gia' costruiti. Cosi' e' testabile con un server HTTP mock, senza credenziali
// Arca e senza toccare il database.
// ===========================================================================

export interface ArcaHttpConfig {
  baseUrl: string;
  user: string;
  password: string;
  createDocPath: string;
  timeoutMs: number;
  retries: number;
}

export interface EsitoHttpArca {
  ok: boolean;
  risposta?: ArcaRisposta;
  errore?: string;
  httpStatus?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function tronca(testo: string, max: number): string {
  const pulito = testo.replace(/\s+/g, " ").trim();
  return pulito.length > max ? `${pulito.slice(0, max - 1)}…` : pulito;
}

export async function postCreateDocument(
  cfg: ArcaHttpConfig,
  documento: ArcaDocumento
): Promise<EsitoHttpArca> {
  const path = cfg.createDocPath.startsWith("/")
    ? cfg.createDocPath
    : `/${cfg.createDocPath}`;
  const url = `${cfg.baseUrl.replace(/\/+$/, "")}${path}`;
  const authorization = `Basic ${Buffer.from(
    `${cfg.user}:${cfg.password}`,
    "utf8"
  ).toString("base64")}`;

  let ultimoErrore = "";
  let ultimoStatus: number | undefined;

  for (let tentativo = 0; tentativo <= cfg.retries; tentativo++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
    let res: Response;

    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: authorization,
        },
        body: JSON.stringify({ newdocs: [documento] }),
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (err) {
      const messaggio =
        err instanceof Error && err.name === "AbortError"
          ? `Arca non ha risposto entro ${cfg.timeoutMs} ms.`
          : err instanceof Error
            ? err.message
            : "Errore di rete.";
      ultimoErrore = `Arca non raggiungibile: ${messaggio}`;
      if (tentativo < cfg.retries) {
        await sleep(500 * (tentativo + 1));
        continue;
      }
      break;
    } finally {
      clearTimeout(timer);
    }

    ultimoStatus = res.status;
    const testo = await res.text().catch(() => "");

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          httpStatus: res.status,
          errore:
            `Arca ha rifiutato le credenziali (HTTP ${res.status}). ` +
            "Verifica ARCA_WEB_USER/PASSWORD e il modulo LicF_Web_Documenti.",
        };
      }
      ultimoErrore = `Arca HTTP ${res.status}: ${
        tronca(testo, 400) || res.statusText
      }`;
      if (res.status >= 500 || res.status === 429) {
        if (tentativo < cfg.retries) {
          await sleep(500 * (tentativo + 1));
          continue;
        }
      }
      return { ok: false, httpStatus: res.status, errore: ultimoErrore };
    }

    let json: unknown;
    try {
      json = JSON.parse(testo);
    } catch {
      ultimoErrore = `Risposta Arca non JSON (HTTP ${res.status}): ${tronca(
        testo,
        300
      )}`;
      if (tentativo < cfg.retries) {
        await sleep(500 * (tentativo + 1));
        continue;
      }
      break;
    }

    const risposta = interpretaRispostaArca(json);
    if (!risposta.ok) {
      return {
        ok: false,
        httpStatus: res.status,
        risposta,
        errore: messaggioErroriArca(risposta),
      };
    }
    return { ok: true, httpStatus: res.status, risposta };
  }

  return {
    ok: false,
    httpStatus: ultimoStatus,
    errore: ultimoErrore || "Invio ad Arca non riuscito.",
  };
}
