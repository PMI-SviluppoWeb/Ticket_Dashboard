import { getTursoClient } from "./turso-client";
import {
  CONFIG_SLA_DEFAULT,
  inScadenza,
  minutiLavorativiTra,
  normalizzaConfigSla,
  valutaSla,
  type ConfigSla,
} from "./sla";
import type { Priorita } from "./types";

// ===========================================================================
// Escalation dei ticket prioritari assegnati.
//
// Un ticket preso in carico con priorità alta non deve restare fermo oltre il
// tempo di risoluzione SLA. Un loop (nel worker) controlla i ticket IN_CORSO
// assegnati e, quando sono vicini o oltre la scadenza, crea una notifica
// SOLO per l'operatore assegnato. La deduplica evita il ripetersi ogni ciclo:
// stesso ticket + stesso destinatario al massimo una volta ogni N ore.
//
// Perché non passa da lib/db.ts: questo modulo gira anche nel worker, che è un
// processo Node separato dove "server-only" lancerebbe un errore. Usa quindi il
// client Turso condiviso, come lib/caselle-worker.ts.
//
// La soglia non è inventata qui: è la scadenza di RISOLUZIONE già configurata
// in Admin → SLA. Abbassando quei minuti, l'escalation parte prima.
// ===========================================================================

const PRIORITA_VALIDE: Priorita[] = ["ALTA", "MEDIA", "BASSA"];
const PRIORITA_DEFAULT: Priorita[] = ["ALTA"];
const INTERVALLO_DEFAULT_MS = 15 * 60_000;
const RIPETI_ORE_DEFAULT = 12;
// Preavviso: un ticket "in scadenza" entro questa finestra viene già segnalato.
const FINESTRA_PREAVVISO_MIN = 120;

export function prioritaEscalation(): Priorita[] {
  const raw = (process.env.ESCALATION_PRIORITA ?? "").trim();
  if (!raw) return PRIORITA_DEFAULT;
  const valori = raw
    .split(",")
    .map((v) => v.trim().toUpperCase())
    .filter((v): v is Priorita => PRIORITA_VALIDE.includes(v as Priorita));
  return valori.length > 0 ? Array.from(new Set(valori)) : PRIORITA_DEFAULT;
}

export function intervalloEscalationMs(): number {
  const n = Number(process.env.ESCALATION_POLL_INTERVAL_MS);
  return Number.isFinite(n) && n >= 60_000 ? Math.floor(n) : INTERVALLO_DEFAULT_MS;
}

function ripetiOre(): number {
  const n = Number(process.env.ESCALATION_RIPETI_ORE);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : RIPETI_ORE_DEFAULT;
}

function formattaMinuti(minuti: number): string {
  if (minuti < 60) return `${minuti} min`;
  const ore = Math.floor(minuti / 60);
  const resto = minuti % 60;
  return resto > 0 ? `${ore}h ${resto}m` : `${ore}h`;
}

// Le date del ticket convivono in due formati (ISO strutturato e "gg/mm/aaaa,
// hh:mm" storico). Il calcolo SLA deve funzionare con entrambi.
function dataMs(valore: string | null | undefined): number | null {
  if (!valore) return null;
  const iso = Date.parse(valore);
  if (Number.isFinite(iso)) return iso;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(\d{1,2}):(\d{2}))?/.exec(valore);
  if (!m) return null;
  const [, giorno, mese, anno, ora = "0", minuto = "0"] = m;
  return new Date(
    Number(anno),
    Number(mese) - 1,
    Number(giorno),
    Number(ora),
    Number(minuto)
  ).getTime();
}

interface RigaEscalation {
  id: string;
  numero: string;
  cliente: string;
  sommario_problema: string;
  priorita: Priorita;
  stato: string;
  creato_il: string | null;
  data_creazione: string;
  preso_in_carico_il: string | null;
  data_inizio_lavoro: string | null;
  chiuso_il: string | null;
  data_chiusura: string | null;
  operatore_id: string | null;
  operatore_nome: string | null;
}

export interface EsitoEscalation {
  valutati: number;
  candidati: number;
  notifiche: number;
}

async function leggiConfigSla(): Promise<ConfigSla> {
  try {
    const res = await getTursoClient().execute({
      sql: `SELECT valore FROM impostazioni WHERE chiave = 'sla_config'`,
      args: [],
    });
    const valore = res.rows[0]?.valore;
    if (!valore) return CONFIG_SLA_DEFAULT;
    return normalizzaConfigSla(JSON.parse(String(valore)));
  } catch {
    return CONFIG_SLA_DEFAULT;
  }
}

export async function eseguiEscalation(adessoMs: number = Date.now()): Promise<EsitoEscalation> {
  const client = getTursoClient();
  const cfg = await leggiConfigSla();
  const priorita = prioritaEscalation();

  const res = await client.execute({
    sql: `SELECT t.id, t.numero, t.cliente, t.sommario_problema, t.priorita, t.stato,
                 t.creato_il, t.data_creazione, t.preso_in_carico_il, t.data_inizio_lavoro,
                 t.chiuso_il, t.data_chiusura,
                 COALESCE(
                   t.operatore_id,
                   (SELECT o.id FROM operatori o WHERE o.nome = t.operatore LIMIT 1)
                 ) AS operatore_id,
                 COALESCE(
                   t.operatore,
                   (SELECT o.nome FROM operatori o WHERE o.id = t.operatore_id LIMIT 1)
                 ) AS operatore_nome
          FROM tickets t
          WHERE t.stato = 'IN_CORSO'
            AND t.eliminato_il IS NULL
            AND t.priorita IN (SELECT value FROM json_each(@priorita))
            AND (t.operatore_id IS NOT NULL OR t.operatore IS NOT NULL)`,
    args: { priorita: JSON.stringify(priorita) },
  });
  const righe = res.rows as unknown as RigaEscalation[];

  interface Candidato {
    id: string;
    destinatarioId: string;
    titolo: string;
    messaggio: string;
  }

  const candidati: Candidato[] = [];

  for (const r of righe) {
    if (!r.operatore_id) continue;

    const creato = dataMs(r.creato_il) ?? dataMs(r.data_creazione);
    if (creato === null) continue;
    const preso = dataMs(r.preso_in_carico_il) ?? dataMs(r.data_inizio_lavoro);
    const chiuso = dataMs(r.chiuso_il) ?? dataMs(r.data_chiusura);

    const esito = valutaSla(
      {
        id: r.id,
        numero: r.numero,
        priorita: r.priorita,
        stato: r.stato,
        creatoIl: new Date(creato).toISOString(),
        presoIl: preso !== null ? new Date(preso).toISOString() : null,
        chiusoIl: chiuso !== null ? new Date(chiuso).toISOString() : null,
      },
      cfg,
      adessoMs
    );
    if (!esito) continue;

    const scaduto = esito.risoluzioneScaduta;
    const vicino = inScadenza(esito, adessoMs, FINESTRA_PREAVVISO_MIN);
    if (!scaduto && !vicino) continue;

    const oltreMinuti =
      scaduto && esito.scadenzaRisoluzione !== null
        ? Math.max(
            0,
            minutiLavorativiTra(esito.scadenzaRisoluzione, adessoMs, cfg)
          )
        : null;

    const statoTesto = scaduto
      ? `SLA di risoluzione superato${oltreMinuti ? ` di ${formattaMinuti(oltreMinuti)}` : ""}`
      : `SLA di risoluzione in scadenza (entro ${FINESTRA_PREAVVISO_MIN} min)`;
    const operatore = r.operatore_nome ? ` Assegnato a ${r.operatore_nome}.` : "";

    candidati.push({
      id: r.id,
      destinatarioId: r.operatore_id,
      titolo: scaduto
        ? `Ticket ${r.priorita} oltre SLA`
        : `Ticket ${r.priorita} in scadenza`,
      messaggio:
        `${r.numero} · ${r.cliente}: ${r.sommario_problema}. ` +
        `${statoTesto}.${operatore}`,
    });
  }

  if (candidati.length === 0) {
    return { valutati: righe.length, candidati: 0, notifiche: 0 };
  }

  // Deduplica in UNA query: quali ticket hanno già ricevuto una notifica di
  // escalation (per lo stesso destinatario) nella finestra di ripetizione.
  const cutoff = new Date(adessoMs - ripetiOre() * 3_600_000).toISOString();
  const recentiRes = await client.execute({
    sql: `SELECT ticket_id, destinatario_id FROM notifications
          WHERE tipo = 'escalation_ticket'
            AND data_creazione >= @cutoff
            AND ticket_id IN (SELECT value FROM json_each(@ids))`,
    args: {
      cutoff,
      ids: JSON.stringify(Array.from(new Set(candidati.map((c) => c.id)))),
    },
  });
  const giaNotificati = new Set(
    (recentiRes.rows as unknown as { ticket_id: string; destinatario_id: string | null }[]).map(
      (r) => `${r.ticket_id}:${r.destinatario_id}`
    )
  );

  let notifiche = 0;
  for (const c of candidati) {
    if (giaNotificati.has(`${c.id}:${c.destinatarioId}`)) continue;
    await client.execute({
      sql: `INSERT INTO notifications
              (id, titolo, messaggio, ticket_id, tipo, letta, data_creazione, destinatario_id)
            VALUES
              (@id, @titolo, @messaggio, @ticket_id, 'escalation_ticket', 0, @data_creazione, @destinatario_id)`,
      args: {
        id: crypto.randomUUID(),
        titolo: c.titolo,
        messaggio: c.messaggio,
        ticket_id: c.id,
        data_creazione: new Date(adessoMs).toISOString(),
        destinatario_id: c.destinatarioId,
      },
    });
    notifiche += 1;
  }

  if (notifiche > 0) {
    try {
      await client.execute({
        sql: `INSERT INTO registro_attivita
                (id, operatore_id, origine, azione, entita, entita_id, dettagli, data)
              VALUES
                (@id, NULL, 'sistema', 'ticket.escalation', 'ticket', NULL, @dettagli, @data)`,
        args: {
          id: crypto.randomUUID(),
          dettagli: JSON.stringify({
            notifiche,
            candidati: candidati.length,
            priorita,
          }),
          data: new Date(adessoMs).toISOString(),
        },
      });
    } catch {
      /* il registro non deve mai bloccare l'escalation */
    }
  }

  return { valutati: righe.length, candidati: candidati.length, notifiche };
}

// Loop periodico nel processo worker. Come gli altri worker: primo giro
// immediato, poi setInterval. Un errore non ferma il loop.
export async function startEscalationWorker(): Promise<void> {
  const ogniMs = intervalloEscalationMs();

  const esegui = async () => {
    try {
      const esito = await eseguiEscalation();
      if (esito.notifiche > 0) {
        console.log(
          `[escalation] ${esito.notifiche} notifiche su ${esito.candidati} ticket candidati (${esito.valutati} valutati).`
        );
      }
    } catch (err) {
      console.error("[escalation] Controllo non riuscito (riprovo al prossimo ciclo):", err);
    }
  };

  await esegui();
  console.log(
    `[escalation] Prossimo controllo tra ${Math.round(ogniMs / 60000)} minuti.`
  );
  setInterval(() => {
    void esegui();
  }, ogniMs);
}
