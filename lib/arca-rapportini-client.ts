import type {
  ArcaDocumento,
  ArcaRiga,
  ArcaRisposta,
} from "./arca-rapportini-payload";

// ===========================================================================
// Client per la creazione del rapportino (documento V05) tramite la **API
// pubblica Arca** (header X-Api-Key), senza utente web ne' sessione.
//
// Flusso verificato:
//   1) GET  dbo_DOTes_Defaults(...)  -> default della testa documento
//   2) POST dbo_DOTes                -> testa creata (numero, esercizio, tipo)
//   3) GET  dbo_dorig_defaults?...   -> default riga (IVA, conto merce, UM...)
//   4) POST dbo_DORig                -> riga; i trigger calcolano DOTotali
//
// In caso di errore dopo la creazione della testa, il client cancella le righe
// e la testa create, per non lasciare documenti a meta'.
// ===========================================================================

export interface ArcaApiConfig {
  apiBaseUrl: string;
  apiKey: string;
  timeoutMs: number;
}

export interface EsitoHttpArca {
  ok: boolean;
  risposta?: ArcaRisposta;
  errore?: string;
  httpStatus?: number;
}

class ArcaApiError extends Error {
  constructor(
    readonly status: number,
    readonly dettaglio: string
  ) {
    super(dettaglio);
    this.name = "ArcaApiError";
  }
}

function tronca(testo: string, max = 800): string {
  const pulito = testo.replace(/\s+/g, " ").trim();
  return pulito.length > max ? `${pulito.slice(0, max - 1)}…` : pulito;
}

function url(cfg: ArcaApiConfig, path: string): string {
  const base = cfg.apiBaseUrl.replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

function conZ(datadoc: string): string {
  return /Z$/i.test(datadoc) ? datadoc : `${datadoc}Z`;
}

function messaggioErrore(testo: string, fallback: string): string {
  if (!testo) return fallback;
  try {
    const j = JSON.parse(testo) as Record<string, unknown>;
    const parti: string[] = [];
    if (typeof j.title === "string") parti.push(j.title);
    if (typeof j.detail === "string") parti.push(j.detail);
    if (j.errors && typeof j.errors === "object") {
      parti.push(JSON.stringify(j.errors));
    }
    return tronca(parti.join(" — ") || testo);
  } catch {
    return tronca(testo);
  }
}

async function richiesta(
  cfg: ArcaApiConfig,
  path: string,
  init: { method: string; body?: unknown }
): Promise<{ status: number; body: unknown; testo: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  try {
    const res = await fetch(url(cfg, path), {
      method: init.method,
      headers: {
        "X-Api-Key": cfg.apiKey,
        Accept: "application/json",
        ...(init.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      cache: "no-store",
      signal: controller.signal,
    });
    const testo = await res.text().catch(() => "");
    let body: unknown = null;
    if (testo) {
      try {
        body = JSON.parse(testo);
      } catch {
        body = null;
      }
    }
    if (!res.ok) {
      throw new ArcaApiError(
        res.status,
        messaggioErrore(testo, res.statusText || `HTTP ${res.status}`)
      );
    }
    return { status: res.status, body, testo };
  } catch (err) {
    if (err instanceof ArcaApiError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(
        `Arca non ha risposto entro ${cfg.timeoutMs} ms. Verifica la latenza ` +
          "e aumenta ARCA_WEB_TIMEOUT_MS (max 60000)."
      );
    }
    throw err instanceof Error ? err : new Error("Errore di rete verso Arca.");
  } finally {
    clearTimeout(timer);
  }
}

function primoOggetto(body: unknown): Record<string, unknown> | null {
  if (Array.isArray(body)) {
    const primo = body[0];
    return primo && typeof primo === "object"
      ? (primo as Record<string, unknown>)
      : null;
  }
  if (body && typeof body === "object") {
    const obj = body as Record<string, unknown>;
    if (Array.isArray(obj.value)) {
      const primo = obj.value[0];
      return primo && typeof primo === "object"
        ? (primo as Record<string, unknown>)
        : null;
    }
    return obj;
  }
  return null;
}

function testoDa(valore: unknown): string {
  return valore === null || valore === undefined ? "" : String(valore).trim();
}

function numeroDa(valore: unknown, fallback: number): number {
  const n = Number(valore);
  return Number.isFinite(n) ? n : fallback;
}

// Il parametro Qta di dbo_dorig_defaults e' un intero (int32) lato Arca:
// passare 0.17 fa fallire la GET con HTTP 400. La quantita' frazionaria vera
// va poi scritta nel campo qta di dbo_DORig (decimal 18,8).
export function qtaPerDefaultRiga(qta: number): number {
  const n = Number.isFinite(qta) ? qta : 1;
  return Math.max(1, Math.round(n));
}

export function arrotondaQta(qta: number, decimali: number): number {
  const d = Math.min(8, Math.max(0, Math.trunc(Number.isFinite(decimali) ? decimali : 2)));
  const fattore = 10 ** d;
  return Math.round(qta * fattore) / fattore;
}

export async function postCreateDocument(
  cfg: ArcaApiConfig,
  documento: ArcaDocumento
): Promise<EsitoHttpArca> {
  try {
    // 1) Default della testa documento.
    const pathDefault =
      "/dbo_DOTes_Defaults(" +
      `Cd_Do='${encodeURIComponent(documento.cd_do)}',` +
      `Cd_CF='${encodeURIComponent(documento.cd_cf)}',` +
      `DataDoc=${conZ(documento.datadoc)})`;
    const def = await richiesta(cfg, pathDefault, { method: "GET" });
    const defaults = primoOggetto(def.body);
    if (!defaults) {
      return {
        ok: false,
        httpStatus: def.status,
        errore:
          "Arca non ha restituito i default della testa documento (dbo_DOTes_Defaults).",
      };
    }

    const testa: Record<string, unknown> = {};
    for (const [chiave, valore] of Object.entries(defaults)) {
      if (!chiave.startsWith("@")) testa[chiave] = valore;
    }
    testa.cd_do = documento.cd_do;
    testa.cd_cf = documento.cd_cf;
    testa.datadoc = documento.datadoc;
    testa.notepiede = documento.notepiede ?? "";

    // 2) Testa documento: Arca assegna numero, esercizio e tipo.
    const creazione = await richiesta(cfg, "/dbo_DOTes", {
      method: "POST",
      body: testa,
    });
    const creato = primoOggetto(creazione.body);
    const idDotes = creato?.id_dotes;
    if (idDotes === null || idDotes === undefined) {
      return {
        ok: false,
        httpStatus: creazione.status,
        errore:
          "Arca non ha restituito id_dotes dopo la creazione della testa documento.",
      };
    }

    const ls1 = testoDa(creato?.cd_ls_1 ?? testa.cd_ls_1);
    const ls2 = testoDa(creato?.cd_ls_2 ?? testa.cd_ls_2);
    const vl = testoDa(creato?.cd_vl ?? testa.cd_vl) || "EUR";
    const cambio = numeroDa(creato?.cambio ?? testa.cambio, 1);

    const righeCreate: number[] = [];
    try {
      let riga = 0;
      for (const voce of documento.set_dorig as ArcaRiga[]) {
        riga += 1;
        const query =
          "/dbo_dorig_defaults?" +
          `Cd_DO=${encodeURIComponent(documento.cd_do)}` +
          `&Cd_CF=${encodeURIComponent(documento.cd_cf)}` +
          `&DataDoc=${encodeURIComponent(conZ(documento.datadoc))}` +
          `&Cd_LS_1=${encodeURIComponent(ls1)}` +
          `&Cd_LS_2=${encodeURIComponent(ls2)}` +
          `&Cd_VL=${encodeURIComponent(vl)}` +
          `&Cambio=${cambio}` +
          `&Cd_AR=${encodeURIComponent(voce.cd_ar ?? "")}` +
          `&Qta=${qtaPerDefaultRiga(voce.qta)}`;
        const defRiga = await richiesta(cfg, query, { method: "GET" });
        const dr = primoOggetto(defRiga.body);
        if (!dr) {
          throw new Error(
            `Arca non ha restituito i default della riga ${riga} (dbo_dorig_defaults).`
          );
        }

        const cdAliquota = testoDa(dr.cd_aliquota);
        const cdCgConto = testoDa(dr.cd_cgconto);
        if (!cdAliquota || !cdCgConto) {
          throw new Error(
            `Default riga ${riga} incompleti: mancano codice IVA o conto merce.`
          );
        }

        const prezzo = numeroDa(voce.prezzounitariov ?? dr.prezzo, 0);
        const decimali = numeroDa(dr.decimali, 2);
        const qtaRiga = arrotondaQta(numeroDa(voce.qta, 0), decimali);
        if (qtaRiga <= 0) {
          throw new Error(
            `Quantità non valida per la riga ${riga}: dopo l'arrotondamento a ${decimali} decimali il valore è zero.`
          );
        }
        const corpoRiga: Record<string, unknown> = {
          id_dotes: idDotes,
          cd_do: documento.cd_do,
          cd_cf: documento.cd_cf,
          datadoc: documento.datadoc,
          cd_ar: voce.cd_ar ?? testoDa(dr.cd_ar),
          qta: qtaRiga,
          cd_armisura: testoDa(dr.cd_armisura),
          fattoretoum1: numeroDa(dr.fattoretoum1, 1),
          cd_cgconto: cdCgConto,
          cd_aliquota: cdAliquota,
          cd_ls_1: testoDa(dr.cd_ls_1) || ls1,
          cd_ls_2: testoDa(dr.cd_ls_2) || ls2,
          cd_vl: testoDa(dr.cd_vl) || vl,
          cambio: numeroDa(dr.cambio, cambio),
          id_lsarticolo: dr.id_lsarticolo ?? null,
          decimali,
          decimaliprzun: numeroDa(dr.decimaliprzun, 3),
          prezzounitariov: prezzo,
          prezzoaddizionalev: 0,
          scontoriga: "",
          scontoaddizionale: "",
          provvigioneriga_1: "",
          provvigioneriga_2: "",
          tipopc: "",
          tiporigarif: "",
          noteriga: voce.noteriga ?? "",
          descrizione: voce.descrizione ?? testoDa(dr.descrizione),
          contabile: true,
          esecutivo: true,
          importiivati: false,
          omaggio: 1,
          riga,
        };

        const creata = await richiesta(cfg, "/dbo_DORig", {
          method: "POST",
          body: corpoRiga,
        });
        const linea = primoOggetto(creata.body);
        if (linea?.id_dorig !== null && linea?.id_dorig !== undefined) {
          righeCreate.push(Number(linea.id_dorig));
        }
      }
    } catch (err) {
      // Rollback: elimina solo cio' che abbiamo creato noi.
      for (const idRiga of righeCreate) {
        await richiesta(cfg, `/dbo_DORig(${idRiga})`, {
          method: "DELETE",
        }).catch(() => undefined);
      }
      await richiesta(cfg, `/dbo_DOTes/(${idDotes})`, {
        method: "DELETE",
      }).catch(() => undefined);
      throw err;
    }

    return {
      ok: true,
      httpStatus: creazione.status,
      risposta: {
        ok: true,
        idDotes: String(idDotes),
        numeroDoc: testoDa(creato?.numerodoc),
        esercizio: testoDa(creato?.esanno ?? creato?.cd_mgesercizio),
        errorCount: 0,
        errori: [],
      },
    };
  } catch (err) {
    if (err instanceof ArcaApiError) {
      return {
        ok: false,
        httpStatus: err.status,
        errore: `Arca HTTP ${err.status}: ${err.dettaglio}`,
      };
    }
    return {
      ok: false,
      errore: err instanceof Error ? err.message : "Invio ad Arca non riuscito.",
    };
  }
}
