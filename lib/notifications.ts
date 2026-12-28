import { db } from "./db";

export interface Notification {
  id: string;
  titolo: string;
  messaggio: string;
  ticket_id: string | null;
  tipo: string;
  letta: boolean;
  data_creazione: string;
  destinatario_id: string | null;
  categoria: string | null;
  mittente_id: string | null;
  mittente_nome: string | null;
  thread_id: string | null;
  email_inbox_id: string | null;
  richiesta_contatto_id: string | null;
}

type Params = Record<string, string | number | boolean | null>;

// destinatario_id NULL = notifica per tutti gli operatori autenticati.
// Valorizzato = solo per quell'operatore.
// categoria: sistema | ticket | menzione | messaggio | richiesta_contatto.
// Se non indicata si deduce dal ticket (le vecchie chiamate continuano a funzionare).
export async function createNotification(data: {
  titolo: string;
  messaggio: string;
  ticket_id?: string;
  tipo?: string;
  destinatario_id?: string | null;
  categoria?: string;
  mittente_id?: string | null;
  mittente_nome?: string | null;
  thread_id?: string | null;
  email_inbox_id?: string | null;
  richiesta_contatto_id?: string | null;
}): Promise<Notification> {
  const id = crypto.randomUUID();
  const ts = new Date().toISOString();
  const categoria = data.categoria ?? (data.ticket_id ? "ticket" : "sistema");

  await db
    .prepare(
      `INSERT INTO notifications
         (id, titolo, messaggio, ticket_id, tipo, letta, data_creazione, destinatario_id,
          categoria, mittente_id, mittente_nome, thread_id, email_inbox_id,
          richiesta_contatto_id)
       VALUES
         (@id, @titolo, @messaggio, @ticket_id, @tipo, 0, @data_creazione, @destinatario_id,
          @categoria, @mittente_id, @mittente_nome, @thread_id, @email_inbox_id,
          @richiesta_contatto_id)`
    )
    .run({
      id,
      titolo: data.titolo,
      messaggio: data.messaggio,
      ticket_id: data.ticket_id ?? null,
      tipo: data.tipo ?? "info",
      data_creazione: ts,
      destinatario_id: data.destinatario_id ?? null,
      categoria,
      mittente_id: data.mittente_id ?? null,
      mittente_nome: data.mittente_nome ?? null,
      thread_id: data.thread_id ?? null,
      email_inbox_id: data.email_inbox_id ?? null,
      richiesta_contatto_id: data.richiesta_contatto_id ?? null,
    });

  return {
    id,
    titolo: data.titolo,
    messaggio: data.messaggio,
    ticket_id: data.ticket_id ?? null,
    tipo: data.tipo ?? "info",
    letta: false,
    data_creazione: ts,
    destinatario_id: data.destinatario_id ?? null,
    categoria,
    mittente_id: data.mittente_id ?? null,
    mittente_nome: data.mittente_nome ?? null,
    thread_id: data.thread_id ?? null,
    email_inbox_id: data.email_inbox_id ?? null,
    richiesta_contatto_id: data.richiesta_contatto_id ?? null,
  };
}

// Una notifica e' "letta" per un operatore se esiste la riga in
// notifications_lette. La colonna notifications.letta non e' piu' consultata:
// era globale e rendeva la lettura di uno valida per tutti.
const SELEZIONE = `
  SELECT n.id, n.titolo, n.messaggio, n.ticket_id, n.tipo, n.data_creazione,
         n.destinatario_id, n.categoria, n.mittente_id, n.mittente_nome, n.thread_id,
         n.email_inbox_id, n.richiesta_contatto_id,
         (l.notification_id IS NOT NULL) AS letta
  FROM notifications n
  LEFT JOIN notifications_lette l
    ON l.notification_id = n.id AND l.operatore_id = @operatore_id
`;

export type TicketScope = "nuovi" | "assegnati" | "team";

export interface FiltriNotifiche {
  operatoreId: string;
  solo_non_lette?: boolean;
  categoria?: string;
  ticket_id?: string;
  thread_id?: string;
  // Include i messaggi inviati dall'operatore (usato dalla pagina Notifiche).
  // La campanella resta sul default: solo ricevuti + broadcast.
  includi_inviati?: boolean;
  // Solo per categoria "ticket": "nuovi" = notifiche di nuovi ticket arrivati,
  // "assegnati" = ticket assegnati all'operatore, "team" = tutti i ticket del team.
  ticket_scope?: TicketScope;
  operatore_nome?: string;
  limit?: number;
  offset?: number;
}

// Filtro sulle notifiche dei ticket: per "assegnati" include i ticket assegnati
// all'operatore (per id o, per i dati storici, per nome); per "nuovi" solo le
// notifiche di tipo nuovo_ticket; per "team" tutti i ticket non eliminati.
// In tutti i casi esclude le azioni fatte dall'operatore stesso.
function condizioneTicketScope(scope: TicketScope): string {
  const assegnazione =
    scope === "assegnati"
      ? `AND (
           t.operatore_id = @operatore_id
           OR EXISTS (
             SELECT 1 FROM ticket_assegnatari ta
             WHERE ta.ticket_id = t.id AND ta.operatore_id = @operatore_id
           )
           OR (
             t.operatore_id IS NULL
             AND TRIM(COALESCE(@operatore_nome, '')) <> ''
             AND lower(trim(COALESCE(t.operatore, ''))) = lower(trim(@operatore_nome))
           )
         )`
      : "";
  const soloNuovi = scope === "nuovi" ? "AND n.tipo = 'nuovo_ticket'" : "";
  return `(
    n.ticket_id IS NOT NULL
    ${soloNuovi}
    AND EXISTS (
      SELECT 1 FROM tickets t
      WHERE t.id = n.ticket_id AND t.eliminato_il IS NULL
      ${assegnazione}
    )
    AND (n.mittente_id IS NULL OR n.mittente_id <> @operatore_id)
  )`;
}

function condizioniNotifiche(f: FiltriNotifiche): { sql: string; params: Params } {
  const perTicket = Boolean(f.ticket_scope && f.categoria === "ticket");
  const visibilita = perTicket
    ? condizioneTicketScope(f.ticket_scope as TicketScope)
    : f.includi_inviati
      ? "(n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id OR n.mittente_id = @operatore_id)"
      : "(n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id)";
  const condizioni = [visibilita];
  const params: Params = { operatore_id: f.operatoreId };
  if (perTicket && f.ticket_scope === "assegnati") {
    params.operatore_nome = f.operatore_nome ?? "";
  }

  if (f.solo_non_lette) condizioni.push("l.notification_id IS NULL");
  // Nella vista "Non lette" i messaggi scritti da te non devono comparire:
  // non hanno senso come aggiornamenti da leggere.
  if (f.solo_non_lette && f.includi_inviati) {
    condizioni.push("(n.mittente_id IS NULL OR n.mittente_id <> @operatore_id)");
  }
  if (f.categoria) {
    condizioni.push("n.categoria = @categoria");
    params.categoria = f.categoria;
  }
  if (f.ticket_id) {
    condizioni.push("n.ticket_id = @ticket_id");
    params.ticket_id = f.ticket_id;
  }
  if (f.thread_id) {
    condizioni.push("n.thread_id = @thread_id");
    params.thread_id = f.thread_id;
  }

  return { sql: condizioni.join(" AND "), params };
}

export async function listNotifications(opts: FiltriNotifiche): Promise<Notification[]> {
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;
  const { sql, params } = condizioniNotifiche(opts);
  const rows = await db
    .prepare(
      `${SELEZIONE}
       WHERE ${sql}
       ORDER BY n.data_creazione DESC
       LIMIT @limit OFFSET @offset`
    )
    .all({ ...params, limit, offset });
  return rows.map((r) => ({
    ...r,
    letta: !!r.letta || (r.mittente_id != null && String(r.mittente_id) === opts.operatoreId),
  })) as unknown as Notification[];
}

// Conteggio delle non lette per l'operatore. I messaggi inviati da lui non
// contano (altrimenti il badge crescerebbe scrivendo).
export async function getUnreadCount(
  operatoreId: string,
  opts: { categoria?: string } = {}
): Promise<number> {
  const condizioni = [
    "(n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id)",
    "(n.mittente_id IS NULL OR n.mittente_id <> @operatore_id)",
    "l.notification_id IS NULL",
  ];
  const params: Params = { operatore_id: operatoreId };
  if (opts.categoria) {
    condizioni.push("n.categoria = @categoria");
    params.categoria = opts.categoria;
  }
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n
       FROM notifications n
       LEFT JOIN notifications_lette l
         ON l.notification_id = n.id AND l.operatore_id = @operatore_id
       WHERE ${condizioni.join(" AND ")}`
    )
    .get(params);
  return (row?.n as number) ?? 0;
}

// Elenco e conteggio in UNA richiesta al DB. La campanella li chiede sempre
// insieme, e separatamente erano due viaggi di rete ogni volta.
export async function listNotificationsConConteggio(opts: FiltriNotifiche): Promise<{
  notifications: Notification[];
  count: number;
}> {
  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;
  const elenco = condizioniNotifiche(opts);

  const nonLette = condizioniNotifiche({ ...opts, solo_non_lette: true, includi_inviati: false });
  // Esclude i messaggi scritti dall'operatore anche dal conteggio.
  const condCount = `${nonLette.sql} AND (n.mittente_id IS NULL OR n.mittente_id <> @operatore_id)`;

  const [rows, conteggio] = await db.batchRead([
    {
      sql: `${SELEZIONE}
       WHERE ${elenco.sql}
       ORDER BY n.data_creazione DESC
       LIMIT @limit OFFSET @offset`,
      params: { ...elenco.params, limit, offset },
    },
    {
      sql: `SELECT COUNT(*) AS n
       FROM notifications n
       LEFT JOIN notifications_lette l
         ON l.notification_id = n.id AND l.operatore_id = @operatore_id
       WHERE ${condCount}`,
      params: { ...nonLette.params, operatore_id: opts.operatoreId },
    },
  ]);

  return {
    notifications: rows.map((r) => ({
      ...r,
      letta: !!r.letta || (r.mittente_id != null && String(r.mittente_id) === opts.operatoreId),
    })) as unknown as Notification[],
    count: (conteggio[0]?.n as number) ?? 0,
  };
}

export async function markAsRead(id: string, operatoreId: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO notifications_lette (notification_id, operatore_id, data)
       VALUES (@notification_id, @operatore_id, @data)
       ON CONFLICT (notification_id, operatore_id) DO NOTHING`
    )
    .run({
      notification_id: id,
      operatore_id: operatoreId,
      data: new Date().toISOString(),
    });
}

export async function markAllAsRead(
  operatoreId: string,
  opts: { categoria?: string; ticket_id?: string } = {}
): Promise<void> {
  const condizioni = [
    "(n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id)",
  ];
  const params: Params = { operatore_id: operatoreId, data: new Date().toISOString() };
  if (opts.categoria) {
    condizioni.push("n.categoria = @categoria");
    params.categoria = opts.categoria;
  }
  if (opts.ticket_id) {
    condizioni.push("n.ticket_id = @ticket_id");
    params.ticket_id = opts.ticket_id;
  }

  await db
    .prepare(
      `INSERT INTO notifications_lette (notification_id, operatore_id, data)
       SELECT n.id, @operatore_id, @data
       FROM notifications n
       WHERE ${condizioni.join(" AND ")}
         AND NOT EXISTS (
           SELECT 1 FROM notifications_lette l
           WHERE l.notification_id = n.id AND l.operatore_id = @operatore_id
         )`
    )
    .run(params);
}

export async function markThreadAsRead(threadId: string, operatoreId: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO notifications_lette (notification_id, operatore_id, data)
       SELECT n.id, @operatore_id, @data
       FROM notifications n
       WHERE n.thread_id = @thread_id
         AND (n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id OR n.mittente_id = @operatore_id)
         AND NOT EXISTS (
           SELECT 1 FROM notifications_lette l
           WHERE l.notification_id = n.id AND l.operatore_id = @operatore_id
         )`
    )
    .run({ thread_id: threadId, operatore_id: operatoreId, data: new Date().toISOString() });
}

// Thread completo in ordine cronologico (messaggi tra operatori).
export async function getThread(threadId: string, operatoreId: string): Promise<Notification[]> {
  const rows = await db
    .prepare(
      `${SELEZIONE}
       WHERE n.thread_id = @thread_id
         AND (n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id OR n.mittente_id = @operatore_id)
       ORDER BY n.data_creazione ASC`
    )
    .all({ thread_id: threadId, operatore_id: operatoreId });
  return rows.map((r) => ({
    ...r,
    letta: !!r.letta || (r.mittente_id != null && String(r.mittente_id) === operatoreId),
  })) as unknown as Notification[];
}

export async function listaAdminAttivi(): Promise<string[]> {
  const rows = await db
    .prepare(`SELECT id FROM operatori WHERE ruolo = 'admin' AND attivo = 1`)
    .all();
  return rows.map((r) => String(r.id));
}

// Destinatari di una notifica di triage email: operatori con accesso alla
// casella + admin attivi. Se non c'e' nessuno si usa il broadcast (NULL).
export async function destinatariEmailCasella(
  casellaId: string | null
): Promise<Array<string | null>> {
  const ids = new Set<string>(await listaAdminAttivi());
  if (casellaId) {
    const rows = await db
      .prepare(`SELECT operatore_id FROM caselle_operatori WHERE casella_id = ?`)
      .all(casellaId);
    for (const r of rows) {
      if (r.operatore_id) ids.add(String(r.operatore_id));
    }
  }
  return ids.size > 0 ? Array.from(ids) : [null];
}

export async function operatoriAttivi(ids: string[]): Promise<string[]> {
  const unici = Array.from(new Set(ids)).filter(Boolean);
  if (unici.length === 0) return [];
  const segnaposto = unici.map((_, i) => `@id${i}`).join(", ");
  const params = Object.fromEntries(unici.map((id, i) => [`id${i}`, id]));
  const rows = await db
    .prepare(`SELECT id FROM operatori WHERE id IN (${segnaposto}) AND attivo = 1`)
    .all(params);
  return rows.map((r) => String(r.id));
}

// Notifica le menzioni di una nota/messaggio. Gli id arrivano dal picker
// (affidabili); si esclude l'autore e si valida che l'operatore sia attivo.
export async function notificaMenzioni(opts: {
  menzioni: string[];
  autoreId: string;
  autoreNome: string;
  ticketId: string;
  ticketNumero: string;
  testo: string;
}): Promise<void> {
  const ids = (await operatoriAttivi(opts.menzioni)).filter((id) => id !== opts.autoreId);
  for (const id of ids) {
    await createNotification({
      titolo: `Ti hanno menzionato in ${opts.ticketNumero}`,
      messaggio: opts.testo.slice(0, 500),
      ticket_id: opts.ticketId,
      tipo: "menzione",
      categoria: "menzione",
      destinatario_id: id,
      mittente_id: opts.autoreId,
      mittente_nome: opts.autoreNome,
    });
  }
}

// ---------------------------------------------------------------------------
// Centro notifiche
// ---------------------------------------------------------------------------

export interface ConteggiNotifiche {
  totale: number;
  sistema: number;
  ticket: number;
  menzione: number;
  messaggio: number;
  richiesta_contatto: number;
}

// Un solo conteggio per tutte le card della pagina Notifiche. Esclude i
// messaggi scritti dall'operatore (non sono "da leggere") e rispetta la
// visibilit� per destinatario.
export async function conteggiNotifiche(
  operatoreId: string
): Promise<ConteggiNotifiche> {
  const row = await db
    .prepare(
      `SELECT
         COUNT(*) AS totale,
         SUM(CASE WHEN n.categoria = 'sistema'   THEN 1 ELSE 0 END) AS sistema,
         SUM(CASE WHEN n.categoria = 'ticket'    THEN 1 ELSE 0 END) AS ticket,
         SUM(CASE WHEN n.categoria = 'menzione'  THEN 1 ELSE 0 END) AS menzione,
         SUM(CASE WHEN n.categoria = 'messaggio' THEN 1 ELSE 0 END) AS messaggio,
         SUM(CASE WHEN n.categoria = 'richiesta_contatto' THEN 1 ELSE 0 END) AS richiesta_contatto
       FROM notifications n
       LEFT JOIN notifications_lette l
         ON l.notification_id = n.id AND l.operatore_id = @operatore_id
       WHERE (n.destinatario_id IS NULL OR n.destinatario_id = @operatore_id)
         AND (n.mittente_id IS NULL OR n.mittente_id <> @operatore_id)
         AND l.notification_id IS NULL`
    )
    .get({ operatore_id: operatoreId });
  return {
    totale: Number(row?.totale ?? 0),
    sistema: Number(row?.sistema ?? 0),
    ticket: Number(row?.ticket ?? 0),
    menzione: Number(row?.menzione ?? 0),
    messaggio: Number(row?.messaggio ?? 0),
    richiesta_contatto: Number(row?.richiesta_contatto ?? 0),
  };
}

// Conteggio non lette delle sole notifiche ticket, filtrate per scope.
export async function conteggioTicketNonLetteScoped(
  operatoreId: string,
  operatoreNome: string,
  scope: TicketScope
): Promise<number> {
  const params: Params = { operatore_id: operatoreId };
  if (scope === "assegnati") params.operatore_nome = operatoreNome;
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n
       FROM notifications n
       LEFT JOIN notifications_lette l
         ON l.notification_id = n.id AND l.operatore_id = @operatore_id
       WHERE n.categoria = 'ticket'
         AND ${condizioneTicketScope(scope)}
         AND l.notification_id IS NULL`
    )
    .get(params);
  return Number(row?.n ?? 0);
}

export interface ThreadMessaggio {
  id: string;
  titolo: string;
  ultimo_messaggio: string;
  ultimo_mittente_nome: string | null;
  data_ultimo: string;
  non_letti: number;
  controparte_nome: string | null;
  broadcast: boolean;
}

async function nomiOperatori(ids: string[]): Promise<Map<string, string>> {
  const unici = Array.from(new Set(ids.filter(Boolean)));
  if (unici.length === 0) return new Map();
  const segnaposto = unici.map((_, i) => `@id${i}`).join(", ");
  const params = Object.fromEntries(unici.map((id, i) => [`id${i}`, id]));
  const rows = await db
    .prepare(`SELECT id, nome FROM operatori WHERE id IN (${segnaposto})`)
    .all(params);
  return new Map(rows.map((r) => [String(r.id), String(r.nome)]));
}

// Riepilogo delle conversazioni interne: una riga per thread, con l'ultimo
// messaggio, quanti non letti e la controparte. Il pannello Chat della pagina
// notifiche usa questo elenco; il thread completo resta /api/messaggi/[id].
export async function listThreadsMessaggi(
  operatoreId: string,
  limit = 50
): Promise<ThreadMessaggio[]> {
  const messaggi = await listNotifications({
    operatoreId,
    categoria: "messaggio",
    includi_inviati: true,
    limit: 500,
  });

  const gruppi = new Map<string, Notification[]>();
  const idsPersone = new Set<string>();
  for (const m of messaggi) {
    if (!m.thread_id) continue;
    const lista = gruppi.get(m.thread_id);
    if (lista) lista.push(m);
    else gruppi.set(m.thread_id, [m]);
    if (m.mittente_id) idsPersone.add(m.mittente_id);
    if (m.destinatario_id) idsPersone.add(m.destinatario_id);
  }

  const nomi = await nomiOperatori(Array.from(idsPersone));
  const threads: ThreadMessaggio[] = [];

  for (const [threadId, lista] of Array.from(gruppi.entries())) {
    // listNotifications ordina DESC: il primo � l'ultimo messaggio.
    const ultimo = lista[0];
    const nonLetti = lista.filter(
      (m) => !m.letta && m.mittente_id !== operatoreId
    ).length;
    const broadcast = lista.some((m) => m.destinatario_id === null);

    let controparte: string | null = null;
    if (broadcast) {
      const autore = lista.find(
        (m) => m.mittente_id && m.mittente_id !== operatoreId
      );
      controparte = autore?.mittente_nome ?? "Comunicato";
    } else {
      const altro = lista.find(
        (m) => m.mittente_id && m.mittente_id !== operatoreId
      );
      const idAltro =
        altro?.mittente_id ??
        (ultimo.mittente_id === operatoreId
          ? ultimo.destinatario_id
          : ultimo.mittente_id);
      controparte = idAltro
        ? nomi.get(idAltro) ?? altro?.mittente_nome ?? null
        : null;
    }

    threads.push({
      id: threadId,
      titolo: ultimo.titolo,
      ultimo_messaggio: ultimo.messaggio,
      ultimo_mittente_nome: ultimo.mittente_nome,
      data_ultimo: ultimo.data_creazione,
      non_letti: nonLetti,
      controparte_nome: controparte,
      broadcast,
    });
  }

  threads.sort((a, b) => Date.parse(b.data_ultimo) - Date.parse(a.data_ultimo));
  return threads.slice(0, limit);
}
