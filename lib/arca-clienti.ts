import { arcaConfig } from "./arca-config";
import { normalizzaPartitaIva } from "./sync/filtri";
import type { Cliente } from "./types";

// ===========================================================================
// Scrittura anagrafica cliente sulla API pubblica Arca.
//
// La sync automatica fa Arca → app. Questo modulo fa il verso opposto, su
// richiesta esplicita dell'admin: un cliente presente SOLO nel database locale
// (es. CLI-001) viene creato in Arca; un cliente già sincronizzato viene
// aggiornato (PATCH). Il codice cliente si prende da dbo_UnusedCodes_CFCli(),
// così Arca assegna un Cxxxxxx libero e il record nasce come cliente.
//
// Il contatto (email/telefono) vive in dbo_CFContatto, non in dbo_CF: viene
// creato solo se il cliente non ne ha già uno, per non duplicarlo.
// ===========================================================================

export interface EsitoArcaCliente {
  ok: boolean;
  cd_cf?: string;
  id_cf?: string | number;
  // Operazione riuscita ma con un dettaglio da mostrare (es. contatto non
  // creato perché Arca lo ha rifiutato).
  avviso?: string;
  errore?: string;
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

function testo(valore: unknown): string {
  return valore === null || valore === undefined ? "" : String(valore).trim();
}

function messaggioErrore(testoRisposta: string, fallback: string): string {
  if (!testoRisposta) return fallback;
  try {
    const j = JSON.parse(testoRisposta) as Record<string, unknown>;
    const parti: string[] = [];
    if (typeof j.title === "string") parti.push(j.title);
    if (typeof j.detail === "string") parti.push(j.detail);
    if (j.errors && typeof j.errors === "object") {
      parti.push(JSON.stringify(j.errors));
    }
    return (parti.join(" - ") || testoRisposta).slice(0, 800);
  } catch {
    return testoRisposta.slice(0, 800);
  }
}

async function richiesta(
  path: string,
  init: { method: string; body?: unknown }
): Promise<{ status: number; body: unknown }> {
  const cfg = arcaConfig();
  if (!cfg.apiBaseUrl || !cfg.apiKey) {
    throw new Error("Arca non configurata: mancano ARCA_API_BASE_URL o ARCA_API_KEY.");
  }

  const base = cfg.apiBaseUrl.replace(/\/+$/, "");
  const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

  try {
    const res = await fetch(url, {
      method: init.method,
      headers: {
        "X-Api-Key": cfg.apiKey,
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      cache: "no-store",
      signal: controller.signal,
    });
    const testoRisposta = await res.text().catch(() => "");
    let body: unknown = null;
    if (testoRisposta) {
      try {
        body = JSON.parse(testoRisposta);
      } catch {
        body = null;
      }
    }
    if (!res.ok) {
      throw new ArcaApiError(
        res.status,
        messaggioErrore(testoRisposta, res.statusText || `HTTP ${res.status}`)
      );
    }
    return { status: res.status, body };
  } catch (err) {
    if (err instanceof ArcaApiError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Arca non ha risposto entro ${cfg.timeoutMs} ms.`);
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

// Campi di dbo_CF valorizzabili dal nostro Cliente. `cliente`/`fornitore` non
// sono nel contratto POST/Patch: il tipo si determina dal codice Cxxxxxx
// assegnato da dbo_UnusedCodes_CFCli().
function campiCliente(cliente: Cliente): Record<string, unknown> {
  const body: Record<string, unknown> = {
    descrizione: testo(cliente.ragione_sociale).slice(0, 80),
  };
  if (cliente.indirizzo) body.indirizzo = testo(cliente.indirizzo).slice(0, 80);
  if (cliente.citta) body.localita = testo(cliente.citta).slice(0, 60);
  if (cliente.cap) body.cap = testo(cliente.cap).slice(0, 10);

  const provincia = testo(cliente.provincia).toUpperCase();
  if (provincia.length === 2) {
    // Arca ha un CHECK che lega nazione e provincia: vanno valorizzate
    // insieme, oppure entrambe lasciate vuote.
    body.cd_provincia = provincia;
    body.cd_nazione = "IT";
  }

  const piva = normalizzaPartitaIva(cliente.partita_iva);
  if (piva) body.partitaiva = piva.slice(0, 17);

  if (cliente.note) body.note_cf = cliente.note;
  return body;
}

async function codiceClienteLibero(): Promise<string | null> {
  const res = await richiesta(
    "/dbo_UnusedCodes_CFCli()?$top=1&$select=cd_cf",
    { method: "GET" }
  );
  const primo = primoOggetto(res.body);
  const codice = testo(primo?.cd_cf);
  return codice || null;
}

interface ContattoArca {
  id_cfcontatto?: number;
  id_cfcontattotipo?: number;
  nome?: string;
  email?: string;
  cellulare?: string;
  cellulare2?: string;
  telefono?: string;
  sequenza?: number;
}

async function contattiCliente(cdCf: string): Promise<ContattoArca[]> {
  const filtro = encodeURIComponent(`cd_cf eq '${cdCf}'`);
  const res = await richiesta(
    `/dbo_CFContatto?$filter=${filtro}` +
      "&$select=id_cfcontatto,id_cfcontattotipo,nome,email,cellulare,cellulare2,telefono,sequenza",
    { method: "GET" }
  );
  const body = res.body as
    | { value?: ContattoArca[] }
    | ContattoArca[]
    | null;
  if (Array.isArray(body)) return body;
  if (body && Array.isArray(body.value)) return body.value;
  return [];
}

// Il contatto è opzionale e vive in dbo_CFContatto. Arca crea da sola un
// contatto "Aziendale": non lo sovrascriviamo, ma:
//   - se un contatto ha già la stessa email/telefono, non facciamo nulla;
//   - se c'è un contatto "Persona Fisica" (tipo 1), lo aggiorniamo;
//   - altrimenti ne creiamo uno nuovo con sequenza successiva.
async function assicuraContatto(
  cdCf: string,
  cliente: Cliente
): Promise<string | null> {
  const email = testo(cliente.email);
  const telefono = testo(cliente.telefono);
  const nome = testo(cliente.nome_contatto) || testo(cliente.ragione_sociale);
  if (!email && !telefono) return null;

  try {
    const contatti = await contattiCliente(cdCf);
    const emailLower = email.toLowerCase();
    const telCifre = telefono.replace(/\D/g, "");
    const giaPresente = contatti.some((c) => {
      if (email && testo(c.email).toLowerCase() === emailLower) return true;
      if (!telCifre) return false;
      return [c.cellulare, c.cellulare2, c.telefono].some(
        (v) => testo(v).replace(/\D/g, "") === telCifre
      );
    });
    if (giaPresente) return null;

    const isCellulare = /^3\d{8,}$/.test(telCifre);
    const recapiti: Record<string, unknown> = {};
    if (email) recapiti.email = email.slice(0, 100);
    if (telefono) {
      if (isCellulare) recapiti.cellulare = telefono.slice(0, 20);
      else recapiti.telefono = telefono.slice(0, 20);
    }
    const corpo: Record<string, unknown> = {
      nome: nome.slice(0, 80),
      cognome: "",
      ...recapiti,
    };

    const referente = contatti.find(
      (c) => Number(c.id_cfcontattotipo) === 1
    );
    if (referente?.id_cfcontatto !== undefined) {
      await richiesta(
        `/dbo_CFContatto('${encodeURIComponent(cdCf)}',${Number(
          referente.id_cfcontatto
        )})`,
        { method: "PATCH", body: corpo }
      );
      return null;
    }

    const sequenza =
      Math.max(0, ...contatti.map((c) => Number(c.sequenza) || 0)) + 1;
    await richiesta("/dbo_CFContatto", {
      method: "POST",
      body: {
        cd_cf: cdCf,
        id_cfcontattotipo: 1,
        nome: nome.slice(0, 80),
        cognome: "",
        sequenza,
        ...recapiti,
      },
    });
    return null;
  } catch (err) {
    // Il cliente esiste già in Arca: un contatto rifiutato non annulla
    // l'operazione, ma lo segnaliamo all'operatore.
    return err instanceof Error ? err.message : "Contatto non creato.";
  }
}

export async function inviaClienteArca(
  cliente: Cliente
): Promise<EsitoArcaCliente> {
  const cdCfEsistente = testo(cliente.arca_cd_cf);

  try {
    if (cdCfEsistente) {
      // Aggiorna l'anagrafica già collegata (PATCH sulla chiave cd_cf).
      await richiesta(`/dbo_CF('${encodeURIComponent(cdCfEsistente)}')`, {
        method: "PATCH",
        body: campiCliente(cliente),
      });
      const avviso = await assicuraContatto(cdCfEsistente, cliente);
      return { ok: true, cd_cf: cdCfEsistente, avviso: avviso ?? undefined };
    }

    const codice = await codiceClienteLibero();
    if (!codice) {
      return {
        ok: false,
        errore: "Arca non ha codici cliente liberi (dbo_UnusedCodes_CFCli).",
      };
    }

    const creazione = await richiesta("/dbo_CF", {
      method: "POST",
      body: { cd_cf: codice, ...campiCliente(cliente) },
    });
    const creato = primoOggetto(creazione.body);
    const cdCf = testo(creato?.cd_cf) || codice;
    const idCf = creato?.id_cf as string | number | undefined;
    const avviso = await assicuraContatto(cdCf, cliente);

    return { ok: true, cd_cf: cdCf, id_cf: idCf, avviso: avviso ?? undefined };
  } catch (err) {
    if (err instanceof ArcaApiError) {
      return {
        ok: false,
        errore: `Arca HTTP ${err.status}: ${err.dettaglio}`,
      };
    }
    return {
      ok: false,
      errore:
        err instanceof Error ? err.message : "Invio del cliente ad Arca non riuscito.",
    };
  }
}
