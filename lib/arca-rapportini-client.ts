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
//
// Autenticazione: Basic, ma ArcaWeb esegue un handshake a due passi:
//   1) richiesta con Basic -> 200 "Authorized." + Set-Cookie ArcadyaSessionId
//   2) stessa richiesta con Basic + Cookie -> esegue il BIZ e risponde JSON
// Senza il cookie la risposta resta "Authorized." e il documento non viene
// creato. Il client gestisce l'handshake da solo.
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

interface RispostaHttp {
  res: Response;
  testo: string;
  cookie: string;
}

// La risposta "Authorized." indica che la sessione e' stata aperta ma il BIZ
// non ha ancora eseguito il documento: va ripetuta la richiesta col cookie.
function isHandshake(res: Response, testo: string): boolean {
  return res.status === 200 && /^authorized\.?$/i.test(testo.trim());
}

function leggiCookieSessione(res: Response): string {
  const headers = res.headers as Headers & { getSetCookie?: () => string[] };
  const voci =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : [res.headers.get("set-cookie") ?? ""];
  for (const voce of voci) {
    const match = /(?:^|[,\s])ArcadyaSessionId=([^;,\s]+)/i.exec(voce);
    if (match) return `ArcadyaSessionId=${match[1]}`;
  }
  return "";
}

async function chiamaArca(
  url: string,
  authorization: string,
  documento: ArcaDocumento,
  cookie: string,
  timeoutMs: number
): Promise<RispostaHttp> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: authorization,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: JSON.stringify({ newdocs: [documento] }),
      cache: "no-store",
      signal: controller.signal,
    });
    const testo = await res.text().catch(() => "");
    return { res, testo, cookie: leggiCookieSessione(res) };
  } finally {
    clearTimeout(timer);
  }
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
    let passo: RispostaHttp | undefined;

    try {
      passo = await chiamaArca(
        url,
        authorization,
        documento,
        "",
        cfg.timeoutMs
      );
      ultimoStatus = passo.res.status;

      if (isHandshake(passo.res, passo.testo)) {
        const sessione = passo.cookie;
        if (!sessione) {
          return {
            ok: false,
            httpStatus: passo.res.status,
            errore:
              "Arca ha risposto 'Authorized.' senza cookie di sessione " +
              "(ArcadyaSessionId): impossibile completare l'autenticazione.",
          };
        }

        passo = await chiamaArca(
          url,
          authorization,
          documento,
          sessione,
          cfg.timeoutMs
        );
        ultimoStatus = passo.res.status;

        if (isHandshake(passo.res, passo.testo)) {
          ultimoErrore =
            "Arca autentica ma non esegue la creazione: sessione non valida " +
            `o percorso API errato (${path}). Verifica ` +
            "ARCA_WEB_CREATE_DOC_PATH e il modulo LicF_Web_Documenti.";
          if (tentativo < cfg.retries) {
            await sleep(500 * (tentativo + 1));
            continue;
          }
          break;
        }
      }
    } catch (err) {
      const messaggio =
        err instanceof Error && err.name === "AbortError"
          ? `Arca non ha risposto entro ${cfg.timeoutMs} ms. ` +
            "ArcaWeb può essere lento: verifica la latenza e aumenta ARCA_WEB_TIMEOUT_MS (max 60000)."
          : err instanceof Error
            ? err.message
            : "Errore di rete.";
      ultimoErrore = `Arca non raggiungibile: ${messaggio}`;
      if (tentativo < cfg.retries) {
        await sleep(500 * (tentativo + 1));
        continue;
      }
      break;
    }

    if (!passo) break;

    const { res, testo } = passo;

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

    if (Array.isArray(json) && json.length === 0) {
      return {
        ok: false,
        httpStatus: res.status,
        errore:
          "Arca non ha creato il documento (risposta vuota): il modulo " +
          "LicF_Web_Documenti potrebbe non essere attivo per questo utente.",
      };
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
