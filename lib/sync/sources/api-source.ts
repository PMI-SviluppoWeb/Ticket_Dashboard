import { syncConfig } from "../config";
import { isClienteCf, isFornitoreSoloCf } from "../filtri";

export interface ClienteFromApi {
  [key: string]: unknown;
}

export interface EsitoFetchClientiApi {
  // Solo le anagrafiche CLIENTE, già arricchite con i contatti.
  clienti: ClienteFromApi[];
  // id_cf dei fornitori puri: servono a disattivare quelli eventualmente
  // importati da una sync precedente (prima del filtro).
  fornitoriIds: string[];
  totaleClienti: number;
  totaleFornitori: number;
}

// L'API espone la tabella CF completa (clienti + fornitori). Con OData
// filtriamo server-side: sul campo `cliente` importiamo, su solo-fornitore
// recuperiamo gli id da disattivare.
const FILTRO_CLIENTI = "cliente eq true";
const FILTRO_FORNITORI_SOLO = "fornitore eq true and cliente eq false";
const SELECT_FORNITORI = "id_cf,cd_cf";
// Campi dei contatti che servono davvero alla scheda cliente.
const SELECT_CONTATTI = "cd_cf,nome,cognome,cellulare,cellulare2,email";

// Pagina OData: il server regge bene 500 record per richiesta e riduce i
// round-trip su tabelle grandi.
const PAGE_SIZE = 500;
const MAX_PAGINE = 200;

/**
 * Estrae l'array di record da una risposta OData o standard.
 * Formati supportati:
 * - OData: { "@odata.context": ..., "value": [...] }
 * - Array diretto: [...]
 * - Oggetto con proprietà "data": { data: [...] }
 * - OData vuoto: { "value": "" }
 */
function extractRecords(data: unknown): ClienteFromApi[] {
  if (Array.isArray(data)) return data as ClienteFromApi[];

  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;

    if (Array.isArray(obj.value)) return obj.value as ClienteFromApi[];
    if (typeof obj.value === "string" && obj.value.trim() === "") return [];
    if (Array.isArray(obj.data)) return obj.data as ClienteFromApi[];

    const arrayKeys = Object.keys(obj).filter((k) => Array.isArray(obj[k]));
    if (arrayKeys.length > 0) return obj[arrayKeys[0]] as ClienteFromApi[];
  }

  throw new Error("Formato risposta API non riconosciuto");
}

interface OpzioniOData {
  filter?: string;
  select?: string;
}

// Scarica TUTTE le pagine di un endpoint OData ($top/$skip/$count). Si ferma
// quando una pagina è più corta del richiesto o quando ha già raccolto il
// totale dichiarato da `@odata.count`.
async function fetchODataPaginato(
  endpoint: string,
  apiKey: string,
  opzioni: OpzioniOData = {}
): Promise<ClienteFromApi[]> {
  const baseUrl = process.env.ARCA_API_BASE_URL || "http://srv2022/PMISOFTWARE/api";
  const records: ClienteFromApi[] = [];
  let skip = 0;
  let totale: number | null = null;

  for (let pagina = 0; pagina < MAX_PAGINE; pagina++) {
    const parti = [`$top=${PAGE_SIZE}`, `$skip=${skip}`, "$count=true"];
    if (opzioni.filter) parti.push(`$filter=${encodeURIComponent(opzioni.filter)}`);
    if (opzioni.select) parti.push(`$select=${encodeURIComponent(opzioni.select)}`);
    const url = `${baseUrl}${endpoint}?${parti.join("&")}`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    });
    if (!response.ok) {
      throw new Error(
        `API error su ${endpoint}: ${response.status} ${response.statusText}`
      );
    }

    const data = JSON.parse(await response.text()) as Record<string, unknown>;
    const count = data["@odata.count"];
    if (totale === null && typeof count === "number") totale = count;

    const blocco = extractRecords(data);
    records.push(...blocco);
    if (blocco.length < PAGE_SIZE) break;

    skip += PAGE_SIZE;
    if (totale !== null && records.length >= totale) break;
  }

  return records;
}

/** Normalizza un telefono: rimuove tutto tranne cifre (gestisce . / spazi). */
function normalizePhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, "");
  return digits.length >= 6 ? digits : null;
}

function idCf(record: ClienteFromApi): string {
  return record.id_cf !== undefined && record.id_cf !== null
    ? String(record.id_cf).trim()
    : "";
}

/**
 * Recupera SOLO i clienti dall'API Arca e unisce i dati contatto.
 *
 * Endpoint utilizzati:
 * - GET {base}/dbo_CF       (anagrafiche; qui filtro `cliente eq true`)
 * - GET {base}/dbo_CFContatto (contatti: cellulare, email, nome/cognome)
 *
 * Autenticazione: header x-api-key.
 */
export async function fetchClientiFromApi(): Promise<EsitoFetchClientiApi> {
  const apiKey = process.env.ARCA_API_KEY || "";
  if (!apiKey) {
    throw new Error("ARCA_API_KEY mancante: impossibile leggere l'anagrafica da Arca.");
  }

  const endpoint = syncConfig.api.endpoint;
  const contattiEndpoint = syncConfig.api.contattiEndpoint;

  let anagrafiche: ClienteFromApi[];
  let fornitoriIds: string[] = [];

  try {
    const [clienti, fornitori] = await Promise.all([
      fetchODataPaginato(endpoint, apiKey, { filter: FILTRO_CLIENTI }),
      fetchODataPaginato(endpoint, apiKey, {
        filter: FILTRO_FORNITORI_SOLO,
        select: SELECT_FORNITORI,
      }),
    ]);
    // Difesa in profondità: se l'API ignorasse il filtro, scartiamo comunque
    // i record non-cliente prima di toccare il database.
    anagrafiche = clienti.filter(isClienteCf);
    fornitoriIds = fornitori.map(idCf).filter(Boolean);
  } catch (err) {
    console.warn(
      "[sync-clienti] Filtro OData non disponibile, filtro lato client:",
      err instanceof Error ? err.message : err
    );
    const tutte = await fetchODataPaginato(endpoint, apiKey);
    anagrafiche = tutte.filter(isClienteCf);
    fornitoriIds = tutte.filter(isFornitoreSoloCf).map(idCf).filter(Boolean);
  }

  console.log(
    `[sync-clienti] Clienti da Arca: ${anagrafiche.length}, fornitori esclusi: ${fornitoriIds.length}`
  );

  // I contatti sono un arricchimento: se l'endpoint non risponde, la sync
  // procede comunque con l'anagrafica di base.
  let contatti: ClienteFromApi[] = [];
  try {
    contatti = await fetchODataPaginato(contattiEndpoint, apiKey, {
      select: SELECT_CONTATTI,
    });
  } catch (err) {
    console.warn(
      "[sync-clienti] Contatti non disponibili, sync senza email/telefono:",
      err instanceof Error ? err.message : err
    );
  }

  // Raggruppa contatti per cd_cf (la join con dbo_CF è su cd_cf, non su id_cf).
  const contattiByCf = new Map<string, ClienteFromApi[]>();
  for (const c of contatti) {
    const cf = c.cd_cf;
    if (cf === undefined || cf === null || String(cf).trim() === "") continue;
    const key = String(cf);
    if (!contattiByCf.has(key)) contattiByCf.set(key, []);
    contattiByCf.get(key)!.push(c);
  }

  // Unisci: priorità al contatto con cellulare, poi cellulare2, poi email.
  const clienti = anagrafiche.map((cf) => {
    const key =
      cf.cd_cf !== undefined && cf.cd_cf !== null ? String(cf.cd_cf) : null;
    const lista = key ? contattiByCf.get(key) || [] : [];

    const conCell = lista.find((c) => normalizePhone(c.cellulare));
    const conCell2 = !conCell
      ? lista.find((c) => normalizePhone(c.cellulare2))
      : undefined;
    const conEmail = lista.find((c) => c.email && String(c.email).trim());
    const preferred = conCell || conCell2 || conEmail || lista[0];

    const cellulare = conCell
      ? normalizePhone(conCell.cellulare)
      : conCell2
        ? normalizePhone(conCell2.cellulare2)
        : null;

    const email =
      preferred?.email && String(preferred.email).trim()
        ? String(preferred.email).trim()
        : null;

    let nomeContatto: string | null = null;
    if (preferred) {
      const nome = preferred.nome ? String(preferred.nome).trim() : "";
      const cognome = preferred.cognome ? String(preferred.cognome).trim() : "";
      const full = `${nome} ${cognome}`.trim();
      nomeContatto = full || null;
    }

    return {
      ...cf,
      telefono: cellulare,
      email:
        email ??
        (cf.email && String(cf.email).trim() ? String(cf.email).trim() : null),
      nome_contatto: nomeContatto,
    };
  });

  return {
    clienti,
    fornitoriIds,
    totaleClienti: anagrafiche.length,
    totaleFornitori: fornitoriIds.length,
  };
}
