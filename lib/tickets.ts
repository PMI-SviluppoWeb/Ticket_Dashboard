import { db, type BatchStatement } from "./db";
import { invalidaMemo } from "./cache";
import { completaContatti, EMAIL_PLACEHOLDER } from "./contatti";
import { registra } from "./registro";
import { getConfigSla } from "./sla-config";
import { inScadenza, valutaSla } from "./sla";
import { dataOraMs, formattaDataOraItaliana } from "./tempo";
import { memo } from "./cache";
import { totaleMinutiTicket } from "./tempi";
import { join } from "path";
import { unlink } from "fs/promises";
import type {
  Allegato,
  AllegatoEmail,
  Message,
  Priorita,
  StatoTicket,
  Stats,
  TechnicalNote,
  Ticket,
  TicketInput,
  TicketListResult,
  TicketListRow,
  TicketRow,
  TicketUpdate,
} from "./types";

export const STATI: StatoTicket[] = ["NUOVO", "IN_CORSO", "RISOLTO", "CHIUSO"];
export const PRIORITA: Priorita[] = ["BASSA", "MEDIA", "ALTA"];

const ROW_FIELDS = `
  id, numero, cliente, contatto, telefono, telefono_chiamante, email, modulo_software, sommario_problema,
  descrizione_dettagliata, priorita, stato, note, operatore,
  data_creazione, data_aggiornamento, data_chiusura,
  data_inizio_lavoro, tempo_stimato_minuti, tempo_effettivo_minuti, data_scadenza,
  operatore_id, cliente_id, creato_il, aggiornato_il, chiuso_il, preso_in_carico_il,
  canale, eliminato_il, created_by_key_id
`;

// Senza i due testi lunghi (descrizione, note): le liste non li mostrano, e
// trasportarli costa quanto il resto della riga moltiplicato. Il dettaglio usa
// ROW_FIELDS.
const ROW_FIELDS_LIST = `
  id, numero, cliente, contatto, telefono, telefono_chiamante, email, modulo_software, sommario_problema,
  priorita, stato, operatore,
  data_creazione, data_aggiornamento, data_chiusura,
  data_inizio_lavoro, tempo_stimato_minuti, tempo_effettivo_minuti, data_scadenza,
  operatore_id, cliente_id, creato_il, aggiornato_il, chiuso_il, preso_in_carico_il,
  canale, eliminato_il, created_by_key_id
`;

function now(): string {
  // Ora di Roma esplicita: il processo in Docker gira in UTC.
  return formattaDataOraItaliana(new Date());
}

// Segna il ticket come "mosso" senza cambiare stato/campi: è ciò che fa
// risalire il ticket nella dashboard ordinata per ultima attività. Non deve
// mai far fallire l'operazione principale (una mail o una nota): l'errore
// resta nel log.
export async function touchTicket(ticketId: string): Promise<void> {
  try {
    const ts = now();
    await db
      .prepare(
        `UPDATE tickets SET data_aggiornamento = @ts, aggiornato_il = @iso WHERE id = @id`
      )
      .run({ id: ticketId, ts, iso: new Date().toISOString() });
  } catch (err) {
    console.error("touchTicket fallito:", ticketId, err);
  }
}

export async function createTicket(input: TicketInput): Promise<TicketRow> {
  const id = input.id ?? crypto.randomUUID();
  const ts = now();
  const creatoIso = input.creato_il ?? new Date().toISOString();
  const canale = input.canale ?? "manuale";

  // Se il ticket nasce già assegnato (es. email con operatore di casella),
  // valorizziamo anche il nome legacy e la tabella degli assegnatari.
  let operatoreNome: string | null = null;
  if (input.operatore_id) {
    const riga = await db
      .prepare(`SELECT nome FROM operatori WHERE id = ?`)
      .get(input.operatore_id);
    operatoreNome = riga?.nome ? String(riga.nome) : null;
  }

  // Numero generato dal SERVER da un contatore atomico in `impostazioni`.
  // Prima era `Date.now()`: due ticket creati nello stesso millisecondo
  // collidevano sul vincolo UNIQUE e il secondo andava perso.
  // Il primo statement incrementa il contatore; l'INSERT lo legge nella
  // stessa transazione (db.batch e' transazionale), quindi non c'e' finestra
  // di corsa tra due creazioni concorrenti.
  const statements: BatchStatement[] = [
    {
      // Il contatore deve superare anche il massimo numero già presente:
      // un ticket creato fuori dal contatore (script/import/manuale) lo
      // lascerebbe indietro e il prossimo INSERT andrebbe in conflitto su
      // `numero` (UNIQUE), facendo fallire la creazione del ticket.
      sql: `UPDATE impostazioni
            SET valore = CAST(MAX(
                  CAST(valore AS INTEGER) + 1,
                  COALESCE((
                    SELECT MAX(CAST(substr(numero, 6) AS INTEGER)) FROM tickets
                  ), 0) + 1
                ) AS TEXT),
                data_aggiornamento = @ts
            WHERE chiave = 'contatore_ticket'`,
      params: { ts: creatoIso },
    },
    {
      sql: `INSERT INTO tickets (
              id, numero, cliente, contatto, telefono, telefono_chiamante, email, modulo_software, sommario_problema,
              descrizione_dettagliata, priorita, stato, note, operatore,
              data_creazione, data_aggiornamento, data_chiusura,
              canale, operatore_id, cliente_id, creato_il, aggiornato_il, chiuso_il, preso_in_carico_il,
              created_by_key_id, data_scadenza
            ) VALUES (
              @id,
              COALESCE(@numero, 'TICK-' || printf('%06d', COALESCE(
                (SELECT CAST(valore AS INTEGER) FROM impostazioni WHERE chiave = 'contatore_ticket'), 0))),
              @cliente, @contatto, @telefono, @telefono_chiamante, @email, @modulo_software, @sommario_problema,
              @descrizione_dettagliata, @priorita, 'NUOVO', @note, @operatore,
              @data_creazione, @data_aggiornamento, NULL,
              @canale, @operatore_id, @cliente_id, @creato_il, @creato_il, NULL, NULL,
              @created_by_key_id, @data_scadenza
            )`,
      params: {
        id,
        numero: input.numero ?? null,
        cliente: input.cliente,
        contatto: input.contatto,
        telefono: input.telefono ?? null,
        telefono_chiamante: input.telefono_chiamante ?? null,
        email: input.email ?? null,
        modulo_software: input.modulo_software,
        sommario_problema: input.sommario_problema,
        descrizione_dettagliata: input.descrizione_dettagliata,
        priorita: input.priorita,
        note: input.note ?? null,
        operatore: operatoreNome,
        data_creazione: ts,
        data_aggiornamento: ts,
        canale,
        operatore_id: input.operatore_id ?? null,
        cliente_id: input.cliente_id ?? null,
        created_by_key_id: input.created_by_key_id ?? null,
        creato_il: creatoIso,
        data_scadenza: input.data_scadenza ?? null,
      },
    },
    ...(input.operatore_id
      ? [
          {
            sql: `INSERT OR IGNORE INTO ticket_assegnatari (ticket_id, operatore_id, data_creazione)
                  VALUES (@ticket_id, @operatore_id, @data_creazione)`,
            params: {
              ticket_id: id,
              operatore_id: input.operatore_id,
              data_creazione: creatoIso,
            },
          },
        ]
      : []),
    ...(input.messaggi ?? []).map((m) => ({
      sql: `INSERT INTO messages (id, ticket_id, ruolo, contenuto, data_creazione, email_message_id)
            VALUES (@id, @ticketId, @ruolo, @contenuto, @data_creazione, @email_message_id)`,
      params: {
        id: m.id ?? crypto.randomUUID(),
        ticketId: id,
        ruolo: m.ruolo,
        contenuto: m.contenuto,
        data_creazione: m.data_creazione ?? ts,
        email_message_id: m.email_message_id ?? null,
      },
    })),
    // Storico: il ticket nasce in NUOVO. Una riga anche per la creazione
    // semplifica il calcolo "tempo alla presa in carico" (parte da qui).
    {
      sql: `INSERT INTO tickets_storico_stati (id, ticket_id, da_stato, a_stato, operatore_id, operatore, data)
            VALUES (@id, @ticket_id, NULL, 'NUOVO', @operatore_id, NULL, @data)`,
      params: {
        id: crypto.randomUUID(),
        ticket_id: id,
        operatore_id: input.operatore_id ?? null,
        data: creatoIso,
      },
    },
  ];
  await db.batch(statements);
  // L'elenco dei moduli (usato dai filtri) e' memorizzato per 60 s: senza
  // questa riga un ticket creato con un modulo nuovo non comparirebbe nel
  // filtro fino alla scadenza.
  invalidaMemo("moduli");

  await registra({
    operatoreId: input.operatore_id ?? null,
    origine: canale === "manuale" || canale === "telefono" ? "utente" : "sistema",
    azione: "ticket.creato",
    entita: "ticket",
    entitaId: id,
    dettagli: { canale, cliente: input.cliente, priorita: input.priorita },
  });

  return (await getTicket(id))!;
}

export async function insertMessage(
  ticketId: string,
  m: Pick<Message, "ruolo" | "contenuto"> & {
    id?: string;
    data_creazione?: string;
    // Message-ID dell'email in ingresso a cui il messaggio corrisponde.
    email_message_id?: string | null;
  }
): Promise<string> {
  const id = m.id ?? crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO messages (id, ticket_id, ruolo, contenuto, data_creazione, email_message_id)
       VALUES (@id, @ticketId, @ruolo, @contenuto, @data_creazione, @email_message_id)`
    )
    .run({
      id,
      ticketId,
      ruolo: m.ruolo,
      contenuto: m.contenuto,
      data_creazione: m.data_creazione ?? now(),
      email_message_id: m.email_message_id ?? null,
    });
  await touchTicket(ticketId);
  return id;
}

export function dataIsoSql(col: string): string {
  return `(CASE WHEN ${col} LIKE '__/__/____, __:__'
    THEN substr(${col},7,4)||'-'||substr(${col},4,2)||'-'
         ||substr(${col},1,2)||'T'||substr(${col},13,5)
    ELSE ${col} END)`;
}

export async function listTickets(opts: {
  stato?: StatoTicket | "TUTTI";
  // Quando true, stato "TUTTI" include anche i ticket CHIUSO (default: li
  // esclude, per la vista operativa).
  includiChiusi?: boolean;
  priorita?: Priorita | "TUTTE";
  q?: string;
  modulo?: string;
  operatore?: string;
  // Operatore che guarda la lista: serve al badge "aggiornato" (notifiche
  // non lette del ticket). È opzionale per i chiamanti interni.
  operatoreId?: string;
  // Mostra solo i ticket con una risposta cliente non letta dall'operatore.
  soloRisposteCliente?: boolean;
  pagina?: number;
  paginaSize?: number;
  ordina?: string;
}): Promise<TicketListResult> {
  const pagina = Math.max(1, opts.pagina ?? 1);
  const paginaSize = Math.min(100, Math.max(1, opts.paginaSize ?? 25));

  const where: string[] = ["eliminato_il IS NULL"];
  const params: Record<string, string | number> = {};

  if (opts.stato && opts.stato !== "TUTTI") {
    where.push("stato = @stato");
    params.stato = opts.stato;
  } else if (!opts.includiChiusi) {
    // When showing all tickets, exclude closed ones (they go in the dedicated section)
    where.push("stato IN ('NUOVO','IN_CORSO','RISOLTO')");
  }
  if (opts.priorita && opts.priorita !== "TUTTE") {
    where.push("priorita = @priorita");
    params.priorita = opts.priorita;
  }
  if (opts.modulo) {
    where.push("modulo_software = @modulo");
    params.modulo = opts.modulo;
  }
  
  // Assegnatari multipli: il ticket e' "mio" se sono tra gli assegnatari
  // (ticket_assegnatari) oppure, per i dati non ancora migrati, se la colonna
  // storica `operatore` coincide con il mio nome.
  const mioPerNome = `(
    operatore = @operatore
    OR EXISTS (
      SELECT 1 FROM ticket_assegnatari ta
      JOIN operatori o ON o.id = ta.operatore_id
      WHERE ta.ticket_id = tickets.id
        AND lower(trim(o.nome)) = lower(trim(@operatore))
    )
  )`;
  const nonAssegnato = `(
    NOT EXISTS (SELECT 1 FROM ticket_assegnatari ta WHERE ta.ticket_id = tickets.id)
    AND TRIM(COALESCE(operatore, '')) = ''
  )`;
  const assegnato = `(
    EXISTS (SELECT 1 FROM ticket_assegnatari ta WHERE ta.ticket_id = tickets.id)
    OR TRIM(COALESCE(operatore, '')) <> ''
  )`;
  if (opts.operatore === "__UNASSIGNED__") {
    where.push(nonAssegnato);
  } else if (opts.operatore === "__ASSEGNATI__") {
    // Ticket presi in carico da chiunque nel team: la dashboard li mostra
    // con il toggle "Del team" per permettere ad altri operatori di aprire
    // il ticket e partecipare senza aspettare un invito.
    where.push(assegnato);
  } else if (opts.operatore?.startsWith("__ASSEGNATI_ALTRI__:")) {
    // Ticket presi in carico da altri operatori: esclude i miei (gia' nella
    // colonna "I miei ticket") e alimenta la vista "Assegnati ad altri".
    const operatorName = opts.operatore.slice("__ASSEGNATI_ALTRI__:".length);
    where.push(`(${assegnato} AND NOT ${mioPerNome})`);
    params.operatore = operatorName;
  } else if (opts.operatore?.startsWith("__MY_AND_UNASSIGNED__:")) {
    const operatorName = opts.operatore.replace("__MY_AND_UNASSIGNED__:", "");
    where.push(`(${mioPerNome} OR (${nonAssegnato} AND stato = 'NUOVO'))`);
    params.operatore = operatorName;
  } else if (opts.operatore) {
    where.push(mioPerNome);
    params.operatore = opts.operatore;
  }
  
  const q = opts.q?.trim();
  if (q) {
    where.push(`(
      cliente LIKE @q OR contatto LIKE @q OR modulo_software LIKE @q
      OR sommario_problema LIKE @q OR descrizione_dettagliata LIKE @q OR numero LIKE @q
    )`);
    params.q = `%${q}%`;
  }

  const whereSqlBase = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  // Risposta del cliente = notifica non letta generata dall'ingresso di una
  // email/risposta cliente (aggiornamento_ticket / riapertura). Gli
  // aggiornamenti fatti dagli operatori usano tipo ticket_aggiornato e non
  // devono accendere questo badge.
  const rispostaClienteSql = `
    EXISTS (
      SELECT 1 FROM notifications n
      LEFT JOIN notifications_lette l
        ON l.notification_id = n.id AND l.operatore_id = @operatore_id
      WHERE n.ticket_id = tickets.id
        AND n.tipo IN ('aggiornamento_ticket', 'riapertura')
        AND (n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id)
        AND (n.mittente_id IS NULL OR n.mittente_id <> @operatore_id)
        AND l.notification_id IS NULL
    )`;
  const soloRisposteCliente = Boolean(opts.soloRisposteCliente && opts.operatoreId);
  if (soloRisposteCliente) {
    where.push(rispostaClienteSql);
    params.operatore_id = opts.operatoreId as string;
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

  const dataCreazione = dataIsoSql("data_creazione");
  const dataAttivita = `COALESCE(${dataIsoSql("aggiornato_il")}, ${dataIsoSql("data_creazione")})`;
  const order =
    opts.ordina === "data_asc"
      ? `${dataCreazione} ASC, rowid ASC`
      : opts.ordina === "priorita"
        ? `CASE priorita WHEN 'ALTA' THEN 0 WHEN 'MEDIA' THEN 1 ELSE 2 END, ${dataCreazione} DESC, rowid DESC`
        : opts.ordina === "data_desc"
          ? `${dataCreazione} DESC, rowid DESC`
          : // Default: ultima attività (email/nota/stato più recente in cima).
            `${dataAttivita} DESC, rowid DESC`;

  // Badge "aggiornato": esiste una notifica non letta dell'operatore su quel
  // ticket. La subquery è correlata a `tickets.id`; l'indice su
  // notifications(ticket_id) la tiene economica.
  const selectAssegnatari = `,
    COALESCE((
      SELECT json_group_array(json_object('id', o.id, 'nome', o.nome))
      FROM ticket_assegnatari ta
      JOIN operatori o ON o.id = ta.operatore_id
      WHERE ta.ticket_id = tickets.id
    ), '[]') AS assegnatari_json`;
  const selectList = opts.operatoreId
    ? `${ROW_FIELDS_LIST},
       EXISTS (
         SELECT 1 FROM notifications n
         LEFT JOIN notifications_lette l
           ON l.notification_id = n.id AND l.operatore_id = @operatore_id
         WHERE n.ticket_id = tickets.id
           AND (n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id)
           AND (n.mittente_id IS NULL OR n.mittente_id <> @operatore_id)
           AND l.notification_id IS NULL
       ) AS ha_aggiornamento,
       ${rispostaClienteSql} AS ha_risposta_cliente,
       (
         SELECT MAX(n.data_creazione) FROM notifications n
         LEFT JOIN notifications_lette l
           ON l.notification_id = n.id AND l.operatore_id = @operatore_id
         WHERE n.ticket_id = tickets.id
           AND n.tipo IN ('aggiornamento_ticket', 'riapertura')
           AND (n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id)
           AND (n.mittente_id IS NULL OR n.mittente_id <> @operatore_id)
           AND l.notification_id IS NULL
       ) AS ultima_risposta_cliente_il${selectAssegnatari}`
    : `${ROW_FIELDS_LIST}${selectAssegnatari}`;

  const paramsLista: Record<string, string | number> = {
    ...params,
    limit: paginaSize,
    offset: (pagina - 1) * paginaSize,
  };
  if (opts.operatoreId) paramsLista.operatore_id = opts.operatoreId;

  // Conteggio e pagina nella STESSA richiesta al DB: con un DB remoto due
  // `Promise.all` sono ancora due viaggi di rete, solo sovrapposti.
  const queryLista: BatchStatement[] = [
    { sql: `SELECT COUNT(*) AS n FROM tickets ${whereSql}`, params },
    {
      sql: `SELECT ${selectList} FROM tickets ${whereSql}
         ORDER BY ${order} LIMIT @limit OFFSET @offset`,
      params: paramsLista,
    },
  ];
  if (opts.operatoreId) {
    queryLista.push({
      sql: `SELECT COUNT(*) AS n FROM tickets ${whereSqlBase}${whereSqlBase ? " AND" : " WHERE"} ${rispostaClienteSql}`,
      params: { ...params, operatore_id: opts.operatoreId },
    });
  }
  const [countRows, rows, risposteRows] = await db.batchRead(queryLista);
  const totale = (countRows[0]?.n as number) ?? 0;
  const risposteClienteNonLette = opts.operatoreId
    ? ((risposteRows?.[0]?.n as number) ?? 0)
    : 0;
  const tickets = (
    rows as unknown as Array<
      TicketListRow & {
        ha_aggiornamento?: unknown;
        ha_risposta_cliente?: unknown;
        ultima_risposta_cliente_il?: unknown;
        assegnatari_json?: string | null;
      }
    >
  ).map((r) => {
    let assegnatari: TicketListRow["assegnatari"] = [];
    try {
      const parsed = JSON.parse(r.assegnatari_json ?? "[]");
      if (Array.isArray(parsed)) {
        assegnatari = parsed
          .filter((a) => a && typeof a.id === "string" && typeof a.nome === "string")
          .map((a) => ({ id: String(a.id), nome: String(a.nome) }));
      }
    } catch {
      assegnatari = [];
    }
    const {
      assegnatari_json: _ignorato,
      ha_aggiornamento: _haAggiornamento,
      ha_risposta_cliente: _haRispostaCliente,
      ultima_risposta_cliente_il: _ultimaRisposta,
      ...resto
    } = r;
    return opts.operatoreId
      ? {
          ...resto,
          ha_aggiornamento: Boolean(r.ha_aggiornamento),
          ha_risposta_cliente: Boolean(r.ha_risposta_cliente),
          ultima_risposta_cliente_il: r.ultima_risposta_cliente_il
            ? String(r.ultima_risposta_cliente_il)
            : null,
          assegnatari,
        }
      : { ...resto, assegnatari };
  });

  // Evidenza SLA calcolata lato server: la tabella non deve conoscere
  // orario d'ufficio e festivi. La configurazione e' memoizzata 60s.
  const config = await memo("sla_config", 60_000, getConfigSla);
  const adesso = Date.now();
  const arricchiti = tickets.map((t) => {
    const esito = valutaSla(
      {
        id: t.id,
        numero: t.numero,
        priorita: t.priorita,
        stato: t.stato,
        creatoIl: t.creato_il ?? null,
        presoIl: t.preso_in_carico_il ?? null,
        chiusoIl: t.chiuso_il ?? null,
      },
      config,
      adesso
    );
    const evidenza: "scaduto" | "in_scadenza" | null = esito
      ? esito.presaScaduta || esito.risoluzioneScaduta
        ? "scaduto"
        : inScadenza(esito, adesso)
          ? "in_scadenza"
          : null
      : null;
    return { ...t, sla_evidenza: evidenza };
  });

  return {
    tickets: arricchiti,
    totale,
    pagina,
    paginaSize,
    risposte_cliente_non_lette: risposteClienteNonLette,
  };
}

export async function getTicket(id: string): Promise<Ticket | null> {
  // Riga + messaggi + note in UNA richiesta. Gli allegati si prendono con una
  // sottoquery su `note_tecnica_id`, cosi' anche loro stanno nello stesso
  // batch: non serve sapere gli id delle note prima (era il motivo per cui
  // erano una quarta richiesta).
  const [righe, messaggi, noteTecniche, allegati, allegatiEmail, allegatiFileMessaggi, assegnatari] = await db.batchRead([
    { sql: `SELECT ${ROW_FIELDS} FROM tickets WHERE id = ?`, params: [id] },
    {
      // Il LEFT JOIN su email_inbox porta oggetto/mittente/data reale per le
      // email ricevute, senza duplicare il contenuto in messages.
      sql: `SELECT m.id, m.ruolo, m.contenuto, m.data_creazione, m.email_message_id,
                   i.subject AS email_oggetto,
                   i.from_email AS email_da,
                   i.from_nome AS email_da_nome,
                   i.data_creazione AS email_data
       FROM messages m
       LEFT JOIN email_inbox i ON i.message_id = m.email_message_id
       WHERE m.ticket_id = ?
       ORDER BY ${dataIsoSql("m.data_creazione")} ASC, m.rowid ASC`,
      params: [id],
    },
    {
      sql: `SELECT id, ticket_id, titolo, problema, soluzione, operatore, data_creazione
       FROM technical_notes WHERE ticket_id = ? ORDER BY ${dataIsoSql("data_creazione")} ASC, rowid ASC`,
      params: [id],
    },
    {
      sql: `SELECT id, note_tecnica_id, ticket_id, nome_file, nome_originale, dimensione, tipo_mime, data_creazione
       FROM allegati
       WHERE note_tecnica_id IN (SELECT id FROM technical_notes WHERE ticket_id = ?)
       ORDER BY ${dataIsoSql("data_creazione")} ASC, rowid ASC`,
      params: [id],
    },
    {
      sql: `SELECT id, messaggio_id, nome_originale, dimensione, tipo_mime
       FROM allegati_messaggi WHERE ticket_id = ? ORDER BY data_creazione ASC`,
      params: [id],
    },
    {
      sql: `SELECT id, entita_id AS messaggio_id, nome_originale, dimensione, tipo_mime
       FROM allegati_file
       WHERE entita_tipo = 'messaggio'
         AND entita_id IN (SELECT id FROM messages WHERE ticket_id = ?)
       ORDER BY data_creazione ASC`,
      params: [id],
    },
    {
      sql: `SELECT o.id, o.nome
       FROM ticket_assegnatari ta
       JOIN operatori o ON o.id = ta.operatore_id
       WHERE ta.ticket_id = ?
       ORDER BY lower(o.nome) ASC`,
      params: [id],
    },
  ]);

  const row = righe[0];
  if (!row) return null;

  const perNota = new Map<string, Allegato[]>();
  for (const a of allegati as unknown as Allegato[]) {
    const lista = perNota.get(a.note_tecnica_id);
    if (lista) lista.push(a);
    else perNota.set(a.note_tecnica_id, [a]);
  }
  for (const note of noteTecniche as unknown as TechnicalNote[]) {
    note.allegati = perNota.get(note.id) ?? [];
  }

  const perMessaggio = new Map<string, AllegatoEmail[]>();
  const tuttiAllegatiMessaggio = [
    ...(allegatiEmail as unknown as AllegatoEmail[]),
    ...(allegatiFileMessaggi as unknown as AllegatoEmail[]).map((a) => ({
      ...a,
      dimensione: Number(a.dimensione),
    })),
  ];
  for (const a of tuttiAllegatiMessaggio) {
    const lista = perMessaggio.get(a.messaggio_id);
    if (lista) lista.push(a);
    else perMessaggio.set(a.messaggio_id, [a]);
  }
  const messaggiArricchiti = (messaggi as unknown as Message[]).map((m) => ({
    ...m,
    allegati_email: perMessaggio.get(m.id) ?? [],
  }));

  return {
    ...row,
    assegnatari: (assegnatari as unknown as Array<{ id: string; nome: string }>).map((a) => ({
      id: String(a.id),
      nome: String(a.nome),
    })),
    messaggi: messaggiArricchiti,
    note_tecniche: noteTecniche as unknown as TechnicalNote[],
  } as unknown as Ticket;
}

export async function getTicketByNumero(numero: string): Promise<TicketRow | null> {
  const row = await db
    .prepare(`SELECT ${ROW_FIELDS} FROM tickets WHERE numero = ?`)
    .get(numero);
  return (row as TicketRow | undefined) ?? null;
}

// ---------------------------------------------------------------------------
// Assegnatari multipli (tutti con lo stesso ruolo).
// La tabella ticket_assegnatari e' la fonte di verita'; tickets.operatore /
// operatore_id restano sincronizzati con il primo assegnatario per le query
// storiche e i template email.
// ---------------------------------------------------------------------------

export async function listAssegnatariTicket(
  ticketId: string
): Promise<Array<{ id: string; nome: string }>> {
  const rows = await db
    .prepare(
      `SELECT o.id, o.nome
       FROM ticket_assegnatari ta
       JOIN operatori o ON o.id = ta.operatore_id
       WHERE ta.ticket_id = ?
       ORDER BY lower(o.nome) ASC`
    )
    .all(ticketId);
  return (rows as unknown as Array<{ id: string; nome: string }>).map((r) => ({
    id: String(r.id),
    nome: String(r.nome),
  }));
}

async function risolviOperatoriAttivi(
  ids: string[]
): Promise<Array<{ id: string; nome: string }>> {
  const unici = Array.from(new Set(ids.filter((id) => typeof id === "string" && id.trim())));
  if (unici.length === 0) return [];
  const segnaposto = unici.map((_, i) => `@id${i}`).join(", ");
  const params = Object.fromEntries(unici.map((id, i) => [`id${i}`, id]));
  const rows = await db
    .prepare(`SELECT id, nome FROM operatori WHERE id IN (${segnaposto}) AND attivo = 1`)
    .all(params);
  const mappa = new Map(
    (rows as unknown as Array<{ id: string; nome: string }>).map((r) => [
      String(r.id),
      String(r.nome),
    ])
  );
  return unici
    .filter((id) => mappa.has(id))
    .map((id) => ({ id, nome: mappa.get(id) as string }));
}

export async function setAssegnatariTicket(
  ticketId: string,
  operatoreIds: string[]
): Promise<Array<{ id: string; nome: string }>> {
  const validi = await risolviOperatoriAttivi(operatoreIds);
  const primo = validi[0] ?? null;
  const ts = new Date().toISOString();

  const statements: BatchStatement[] = [
    {
      sql: `DELETE FROM ticket_assegnatari WHERE ticket_id = @ticket_id`,
      params: { ticket_id: ticketId },
    },
    ...validi.map((a) => ({
      sql: `INSERT INTO ticket_assegnatari (ticket_id, operatore_id, data_creazione)
            VALUES (@ticket_id, @operatore_id, @data_creazione)`,
      params: {
        ticket_id: ticketId,
        operatore_id: a.id,
        data_creazione: ts,
      },
    })),
    {
      sql: `UPDATE tickets
            SET operatore = @operatore, operatore_id = @operatore_id
            WHERE id = @ticket_id`,
      params: {
        ticket_id: ticketId,
        operatore: primo?.nome ?? null,
        operatore_id: primo?.id ?? null,
      },
    },
  ];
  await db.batch(statements);
  return validi;
}

export interface ContestoAggiornamento {
  operatoreId?: string | null;
  operatore?: string | null;
  origine?: "utente" | "agente" | "api" | "sistema";
}

// `existing` permette al chiamante che ha gia' letto il ticket (es. la route
// PATCH per validare e decidere le email) di evitare una seconda lettura:
// ogni lettura sono 3 round-trip verso il DB remoto.
export async function updateTicket(
  id: string,
  patch: TicketUpdate,
  existing?: Ticket | null,
  contesto: ContestoAggiornamento = {}
): Promise<Ticket | null> {
  const corrente = existing ?? (await getTicket(id));
  if (!corrente) return null;

  const next: TicketUpdate = { ...patch };
  if (patch.cliente_id !== undefined) next.cliente_id = patch.cliente_id || null;
  if (patch.note !== undefined) next.note = patch.note || null;
  if (patch.operatore !== undefined) next.operatore = patch.operatore || null;
  if (patch.telefono !== undefined) next.telefono = patch.telefono || null;
  // Email vuota -> placeholder, non NULL: la colonna e' NOT NULL su alcune
  // installazioni e il placeholder viene comunque trattato come "nessun
  // recapito" dall'interfaccia e dalle rotte di invio.
  if (patch.email !== undefined) next.email = patch.email || EMAIL_PLACEHOLDER;
  if (patch.data_scadenza !== undefined) next.data_scadenza = patch.data_scadenza || null;

  // Assegnatari multipli: se il chiamante passa l'insieme completo degli id,
  // il primo (in ordine di input) diventa il valore legacy in tickets.operatore.
  let assegnatariDaImpostare: Array<{ id: string; nome: string }> | null = null;
  const operatoreLegacyToccato =
    patch.operatore !== undefined && patch.assegnatari_ids === undefined;
  if (patch.assegnatari_ids !== undefined) {
    assegnatariDaImpostare = await risolviOperatoriAttivi(patch.assegnatari_ids);
    next.operatore = assegnatariDaImpostare[0]?.nome ?? null;
  }

  const ts = now();
  const tsIso = new Date().toISOString();
  const fields: string[] = [
    "data_aggiornamento = @data_aggiornamento",
    "aggiornato_il = @aggiornato_il",
    "creato_il = COALESCE(creato_il, @creato_il)",
  ];
  const params: Record<string, string | null> = {
    id,
    data_aggiornamento: ts,
    aggiornato_il: tsIso,
    creato_il: tsIso,
  };
  // Risolto solo se l'operatore viene toccato: serve al chiamante per sapere
  // a chi notificare l'assegnazione (il ticket restituito lo include).
  let nuovoOperatoreId: string | null | undefined;

  if (next.stato !== undefined) {
    fields.push("stato = @stato");
    params.stato = next.stato;
  }
  if (next.priorita !== undefined) {
    fields.push("priorita = @priorita");
    params.priorita = next.priorita;
  }
  if (next.note !== undefined) {
    fields.push("note = @note");
    params.note = next.note;
  }
  if (next.operatore !== undefined) {
    fields.push("operatore = @operatore");
    params.operatore = next.operatore;
    // Collegamento strutturato: si risolve il nome in id (esatto). Se il nome
    // non e' in anagrafica resta NULL; la colonna testuale resta comunque.
    let operatoreId: string | null = null;
    if (next.operatore) {
      const riga = await db
        .prepare(`SELECT id FROM operatori WHERE nome = ?`)
        .get(next.operatore);
      operatoreId = (riga?.id as string) ?? null;
    }
    fields.push("operatore_id = @operatore_id");
    params.operatore_id = operatoreId;
    nuovoOperatoreId = operatoreId;
  }
  if (next.cliente !== undefined) {
    fields.push("cliente = @cliente");
    params.cliente = next.cliente;
  }
  if (next.cliente_id !== undefined) {
    // Collegamento esplicito a un'anagrafica (es. dal pannello Cliente del
    // ticket): bypassa la ricerca per nome, che potrebbe essere ambigua.
    fields.push("cliente_id = @cliente_id");
    params.cliente_id = next.cliente_id;
  } else if (next.cliente !== undefined) {
    let clienteId: string | null = null;
    if (next.cliente) {
      const riga = await db
        .prepare(`SELECT id FROM clienti WHERE ragione_sociale = ?`)
        .get(next.cliente);
      clienteId = (riga?.id as string) ?? null;
    }
    fields.push("cliente_id = @cliente_id");
    params.cliente_id = clienteId;
  }
  if (next.contatto !== undefined) {
    fields.push("contatto = @contatto");
    params.contatto = next.contatto;
  }
  if (next.telefono !== undefined) {
    fields.push("telefono = @telefono");
    params.telefono = next.telefono;
  }
  if (next.email !== undefined) {
    fields.push("email = @email");
    params.email = next.email;
  }
  if (next.data_scadenza !== undefined) {
    fields.push("data_scadenza = @data_scadenza");
    params.data_scadenza = next.data_scadenza;
  }
  if (next.tempo_effettivo_minuti !== undefined) {
    fields.push("tempo_effettivo_minuti = @tempo_effettivo_minuti");
    params.tempo_effettivo_minuti = next.tempo_effettivo_minuti !== null ? String(next.tempo_effettivo_minuti) : null;
  }

  const finalStato = next.stato ?? corrente.stato;

  // Valori risultanti, ricostruiti in memoria per non rileggere il ticket:
  // la lettura finale era un altro giro di 3 round-trip.
  let dataChiusura = corrente.data_chiusura;
  let tempoStimato = corrente.tempo_stimato_minuti;
  let tempoEffettivo = next.tempo_effettivo_minuti !== undefined
    ? (next.tempo_effettivo_minuti ?? null)
    : corrente.tempo_effettivo_minuti;
  let dataInizioLavoro = corrente.data_inizio_lavoro;

  // Time tracking: set data_inizio_lavoro when transitioning to IN_CORSO
  if (finalStato === "IN_CORSO" && corrente.stato !== "IN_CORSO") {
    fields.push("data_inizio_lavoro = COALESCE(data_inizio_lavoro, @data_inizio_lavoro)");
    params.data_inizio_lavoro = ts;
    dataInizioLavoro = dataInizioLavoro ?? ts;
    // Base per il calcolo SLA della presa in carico.
    fields.push("preso_in_carico_il = COALESCE(preso_in_carico_il, @preso_in_carico_il)");
    params.preso_in_carico_il = tsIso;
  }

  // Time tracking: calculate tempo_stimato_minuti when closing
  if (finalStato === "CHIUSO" || finalStato === "RISOLTO") {
    fields.push("data_chiusura = COALESCE(data_chiusura, @data_chiusura)");
    params.data_chiusura = ts;
    dataChiusura = dataChiusura ?? ts;
    fields.push("chiuso_il = COALESCE(chiuso_il, @chiuso_il)");
    params.chiuso_il = tsIso;

    // Auto-calculate estimated time if not already set
    if (corrente.tempo_stimato_minuti === null && corrente.data_inizio_lavoro) {
      const inizioLavoro = corrente.data_inizio_lavoro;
      const startTime = parseItalianDate(inizioLavoro);
      const endTime = parseItalianDate(ts);
      if (startTime && endTime) {
        const diffMs = endTime - startTime;
        const diffMinuti = Math.max(1, Math.round(diffMs / 60000));
        fields.push("tempo_stimato_minuti = @tempo_stimato_minuti");
        params.tempo_stimato_minuti = String(diffMinuti);
        tempoStimato = diffMinuti;
      }
    }

    // Alla chiusura, se il tempo effettivo non e' stato inserito a mano,
    // usa la somma delle voci del cronometro (tutti gli operatori).
    if (
      finalStato === "CHIUSO" &&
      (next.tempo_effettivo_minuti === undefined || next.tempo_effettivo_minuti === null) &&
      (tempoEffettivo === null || tempoEffettivo === undefined)
    ) {
      const totaleVoci = await totaleMinutiTicket(id);
      if (totaleVoci > 0) {
        fields.push("tempo_effettivo_minuti = @tempo_effettivo_minuti");
        params.tempo_effettivo_minuti = String(totaleVoci);
        tempoEffettivo = totaleVoci;
      }
    }
  } else if (corrente.stato === "CHIUSO" || corrente.stato === "RISOLTO") {
    fields.push("data_chiusura = NULL");
    // Riapertura: la data di chiusura strutturata torna vuota, cosi' SLA e
    // tasso di riapertura non contano una chiusura che non c'e' piu'.
    fields.push("chiuso_il = NULL");
    // Clear time tracking fields when reopening
    fields.push("tempo_stimato_minuti = NULL");
    fields.push("tempo_effettivo_minuti = NULL");
    dataChiusura = null;
    tempoStimato = null;
    tempoEffettivo = null;
  }

  await db
    .prepare(`UPDATE tickets SET ${fields.join(", ")} WHERE id = @id`)
    .run(params);

  // Sincronizza la tabella degli assegnatari. Se il patch legacy toccava solo
  // `operatore`, l'insieme diventa quel singolo operatore (o vuoto).
  let assegnatariFinali: Array<{ id: string; nome: string }>;
  if (assegnatariDaImpostare !== null) {
    assegnatariFinali = await setAssegnatariTicket(id, patch.assegnatari_ids ?? []);
  } else if (operatoreLegacyToccato) {
    assegnatariFinali = await setAssegnatariTicket(
      id,
      params.operatore_id ? [String(params.operatore_id)] : []
    );
  } else {
    assegnatariFinali = corrente.assegnatari ?? (await listAssegnatariTicket(id));
  }

  // Storico stati: una riga per ogni transizione reale. E' la base di SLA
  // (tempo alla presa in carico/risoluzione) e del tasso di riapertura.
  const statoCambiato = next.stato !== undefined && next.stato !== corrente.stato;
  if (statoCambiato) {
    try {
      await db
        .prepare(
          `INSERT INTO tickets_storico_stati (id, ticket_id, da_stato, a_stato, operatore_id, operatore, data)
           VALUES (@id, @ticket_id, @da_stato, @a_stato, @operatore_id, @operatore, @data)`
        )
        .run({
          id: crypto.randomUUID(),
          ticket_id: id,
          da_stato: corrente.stato,
          a_stato: next.stato as string,
          operatore_id: contesto.operatoreId ?? null,
          operatore: contesto.operatore ?? next.operatore ?? null,
          data: tsIso,
        });
    } catch (err) {
      console.error("Storico stati non scritto:", id, err);
    }
  }

  await registra({
    operatoreId: contesto.operatoreId ?? null,
    origine: contesto.origine ?? "utente",
    azione: statoCambiato ? "ticket.stato_cambiato" : "ticket.aggiornato",
    entita: "ticket",
    entitaId: id,
    dettagli: statoCambiato
      ? { da: corrente.stato, a: next.stato, campi: Object.keys(patch) }
      : { campi: Object.keys(patch) },
  });

  return {
    ...corrente,
    ...next,
    ...(nuovoOperatoreId !== undefined ? { operatore_id: nuovoOperatoreId } : {}),
    data_aggiornamento: ts,
    aggiornato_il: tsIso,
    data_chiusura: dataChiusura,
    chiuso_il: dataChiusura ? tsIso : null,
    data_inizio_lavoro: dataInizioLavoro,
    tempo_stimato_minuti: tempoStimato,
    tempo_effettivo_minuti: tempoEffettivo,
    assegnatari: assegnatariFinali,
  } as Ticket;
}

// I recapiti possono arrivare tutti dentro il testo libero di `contatto`
// (e' il comportamento del server MCP del centralino, soprattutto quando non
// e' aggiornato): qui si estraggono, si mettono nelle colonne giuste e si
// salvano. Serve alla pagina del ticket per mostrare email e telefono e per
// abilitare l'invio della risposta al cliente.
export async function sanificaContatti(ticket: Ticket): Promise<Ticket> {
  const contatti = completaContatti(
    {
      contatto: ticket.contatto,
      email: ticket.email,
      telefono: ticket.telefono,
    },
    ticket.contatto,
    ticket.descrizione_dettagliata
  );

  // Il placeholder e' "nessuna email": confrontato con null non deve
  // sembrare un cambiamento, altrimenti si riscrive a ogni lettura.
  const emailCorrente =
    ticket.email && ticket.email !== EMAIL_PLACEHOLDER ? ticket.email : null;

  const invariato =
    contatti.contatto === ticket.contatto &&
    (contatti.email ?? null) === emailCorrente &&
    (contatti.telefono ?? null) === (ticket.telefono ?? null);
  if (invariato) return ticket;

  try {
    const aggiornato = await updateTicket(ticket.id, contatti, ticket, {
      origine: "sistema",
      operatore: ticket.operatore,
    });
    return aggiornato ?? ticket;
  } catch (err) {
    console.error("Sanifica contatti non riuscita:", ticket.id, err);
    return ticket;
  }
}

// Accetta ENTRAMBI i formati: "14/09/2026, 17:30" (quello scritto da `now()`) e
// ISO. Le date di parete sono ora di Roma, non del fuso del processo.
function parseItalianDate(dateStr: string): number | null {
  return dataOraMs(dateStr);
}

// Eliminazione definitiva. Le foreign key non sono applicate dal DB (attivarle
// su dati vivi sarebbe un rischio), quindi i figli si cancellano esplicitamente
// in un'unica transazione. I file su disco si rimuovono DOPO il DB: se un
// unlink fallisce resta un file orfano, non una riga che punta al nulla.
export async function deleteTicket(
  id: string,
  contesto: ContestoAggiornamento = {}
): Promise<boolean> {
  const ticket = await getTicket(id);
  if (!ticket) return false;

  // File su disco da rimuovere: allegati delle note tecniche E allegati
  // arrivati per email. Senza i secondi resterebbero orfani in uploads/.
  const [allegati, allegatiEmail, allegatiGenerici, allegatiTicket] = await Promise.all([
    db.prepare(`SELECT nome_file FROM allegati WHERE ticket_id = ?`).all(id),
    db.prepare(`SELECT nome_file FROM allegati_messaggi WHERE ticket_id = ?`).all(id),
    db.prepare(`SELECT nome_file FROM allegati_file WHERE ticket_id = ?`).all(id),
    db.prepare(`SELECT nome_file FROM allegati_ticket WHERE ticket_id = ?`).all(id),
  ]);

  const risultati = await db.batch([
    { sql: `DELETE FROM allegati WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM allegati_messaggi WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM allegati_file WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM allegati_ticket WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM technical_notes WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM messages WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM email_log WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM tickets_storico_stati WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM progetti_tickets WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM ticket_assegnatari WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM notifications WHERE ticket_id = @id`, params: { id } },
    // Il rapportino nasce dal ticket: senza il ticket non ha piu' il suo
    // riferimento operativo (i dati cliente restano comunque uno snapshot,
    // ma l'eliminazione definitiva del ticket elimina anche il documento).
    { sql: `DELETE FROM rapportini WHERE ticket_id = @id`, params: { id } },
    // La posta in arrivo e' un registro storico: si conserva la mail, si
    // azzera solo il collegamento al ticket che non esiste piu'.
    { sql: `UPDATE email_inbox SET ticket_id = NULL WHERE ticket_id = @id`, params: { id } },
    { sql: `DELETE FROM tickets WHERE id = @id`, params: { id } },
  ]);

  const ok = (risultati[risultati.length - 1]?.changes ?? 0) > 0;
  if (!ok) return false;

  const uploadsDir = join(process.cwd(), "uploads");
  const nomiFile = [...allegati, ...allegatiEmail, ...allegatiGenerici, ...allegatiTicket]
    .map((a) => (a.nome_file ? String(a.nome_file) : ""))
    .filter(Boolean);
  await Promise.all(
    nomiFile.map(async (nome) => {
      try {
        await unlink(join(uploadsDir, nome));
      } catch {
        /* file gia' assente */
      }
    })
  );

  await registra({
    operatoreId: contesto.operatoreId ?? null,
    origine: contesto.origine ?? "utente",
    azione: "ticket.eliminato",
    entita: "ticket",
    entitaId: id,
    dettagli: {
      numero: ticket.numero,
      cliente: ticket.cliente,
      allegati: allegati.length + allegatiEmail.length + allegatiGenerici.length + allegatiTicket.length,
    },
  });

  return true;
}

const NOTE_FIELDS = `id, ticket_id, titolo, problema, soluzione, operatore, data_creazione`;

async function getTechnicalNote(id: string): Promise<TechnicalNote | null> {
  const row = await db
    .prepare(`SELECT ${NOTE_FIELDS} FROM technical_notes WHERE id = ?`)
    .get(id);
  return (row as TechnicalNote | undefined) ?? null;
}

export async function insertTechnicalNote(
  ticketId: string,
  input: {
    titolo: string;
    problema: string;
    soluzione: string;
    operatore?: string | null;
  }
): Promise<TechnicalNote> {
  const id = crypto.randomUUID();
  const operatore = input.operatore || null;
  const data_creazione = now();
  await db
    .prepare(
      `INSERT INTO technical_notes (id, ticket_id, titolo, problema, soluzione, operatore, data_creazione)
       VALUES (@id, @ticketId, @titolo, @problema, @soluzione, @operatore, @data_creazione)`
    )
    .run({
      id,
      ticketId,
      titolo: input.titolo,
      problema: input.problema,
      soluzione: input.soluzione,
      operatore,
      data_creazione,
    });
  await touchTicket(ticketId);
  // La riga si ricostruisce da cio' che abbiamo appena scritto: rileggerla
  // costava un altro viaggio verso il DB remoto per riportare gli stessi valori.
  // `allegati` e' vuoto per costruzione (nessun upload puo' precedere la nota).
  return {
    id,
    ticket_id: ticketId,
    titolo: input.titolo,
    problema: input.problema,
    soluzione: input.soluzione,
    operatore,
    data_creazione,
    allegati: [],
  };
}

export async function updateTechnicalNote(
  id: string,
  patch: Partial<Pick<TechnicalNote, "titolo" | "problema" | "soluzione" | "operatore">>
): Promise<TechnicalNote | null> {
  const fields: string[] = [];
  const params: Record<string, string | null> = { id };

  if (patch.titolo !== undefined) {
    fields.push("titolo = @titolo");
    params.titolo = patch.titolo;
  }
  if (patch.problema !== undefined) {
    fields.push("problema = @problema");
    params.problema = patch.problema;
  }
  if (patch.soluzione !== undefined) {
    fields.push("soluzione = @soluzione");
    params.soluzione = patch.soluzione;
  }
  if (patch.operatore !== undefined) {
    fields.push("operatore = @operatore");
    params.operatore = patch.operatore || null;
  }

  if (fields.length === 0) return getTechnicalNote(id);
  await db
    .prepare(`UPDATE technical_notes SET ${fields.join(", ")} WHERE id = @id`)
    .run(params);
  return getTechnicalNote(id);
}

export async function deleteTechnicalNote(id: string): Promise<boolean> {
  const res = await db.prepare("DELETE FROM technical_notes WHERE id = ?").run(id);
  return res.changes > 0;
}

export async function getStats(): Promise<Stats> {
  const row = (await db
    .prepare(
      `SELECT
         COUNT(*) AS totale,
         SUM(CASE WHEN stato = 'NUOVO' THEN 1 ELSE 0 END) AS nuovi,
         SUM(CASE WHEN stato = 'IN_CORSO' THEN 1 ELSE 0 END) AS inCorso,
         SUM(CASE WHEN stato = 'RISOLTO' THEN 1 ELSE 0 END) AS risolti,
         SUM(CASE WHEN stato = 'CHIUSO' THEN 1 ELSE 0 END) AS chiusi,
         SUM(CASE WHEN priorita = 'ALTA' THEN 1 ELSE 0 END) AS prioritaAlta,
         SUM(CASE WHEN priorita = 'MEDIA' THEN 1 ELSE 0 END) AS prioritaMedia,
         SUM(CASE WHEN priorita = 'BASSA' THEN 1 ELSE 0 END) AS prioritaBassa
       FROM tickets`
    )
    .get()) as unknown as {
    totale: number;
    nuovi: number;
    inCorso: number;
    risolti: number;
    chiusi: number;
    prioritaAlta: number;
    prioritaMedia: number;
    prioritaBassa: number;
  };

  const aperti = (row.nuovi ?? 0) + (row.inCorso ?? 0);

  return {
    totale: row.totale ?? 0,
    nuovi: row.nuovi ?? 0,
    inCorso: row.inCorso ?? 0,
    risolti: row.risolti ?? 0,
    chiusi: row.chiusi ?? 0,
    prioritaAlta: row.prioritaAlta ?? 0,
    prioritaMedia: row.prioritaMedia ?? 0,
    prioritaBassa: row.prioritaBassa ?? 0,
    aperti,
  };
}

export async function getModuli(): Promise<string[]> {
  const rows = (await db
    .prepare(`SELECT DISTINCT modulo_software FROM tickets ORDER BY modulo_software ASC`)
    .all()) as unknown as { modulo_software: string }[];
  return rows.map((r) => r.modulo_software);
}
