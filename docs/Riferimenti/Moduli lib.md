---
title: Moduli lib
aliases: []
tags:
  - auto
  - riferimento
  - moduli
aggiornato: 2026-12-29
commit: 1442ea2
---


> [!info] Nota generata automaticamente
> Fonte: codice del repository. Non modificare a mano: viene riscritta da `npm run docs:riferimenti`.


Moduli server/client di `lib/` (115). La descrizione e' il primo commento del file, non una sintesi redazionale.

| File | Descrizione dal codice |
| --- | --- |
| `lib/agenti-contesto.ts` | =========================================================================== Memoria conversazionale e contesto per gli agenti.  Modulo PURO (nessun import server-only/db): le funzioni sono testabili e vengono usate da lib/agenti.ts per costruire il prompt… |
| `lib/agenti-tools-def.ts` | Definizioni dei gruppi di strumenti "dati dell'app" — dati PURI, senza import di server: condiviso da lib/agenti-tools.ts (esecutore server) e dalla pagina /admin/agenti (checkbox in UI). Ogni gruppo corrisponde a uno o piu' tool reali in… |
| `lib/agenti-tools.ts` | =========================================================================== Strumenti "dati dell'app" per il loop agentico IN-APP.  Il modello (OpenRouter) richiama questi tool con function calling; la ESECUZIONE avviene qui, dentro la nostra app, sul… |
| `lib/agenti.ts` | Accesso dati e invocazione degli agenti AI.  Un agente = system prompt + modello + (opzionale) strumenti "dati dell'app". L'esecuzione è sincrona e viene loggata integralmente in agenti_esecuzioni (input, output, stato, durata, token, trace) — quel log è… |
| `lib/ai-provider.ts` | =========================================================================== Provider AI parametrico per l'esecuzione degli agenti.  Due backend con lo STESSO formato di risposta (OpenAI Chat Completions):   - "hermes"    → Hermes Agent (API server… |
| `lib/allegati-client.ts` | — |
| `lib/allegati-file.ts` | — |
| `lib/allegati-inbox.ts` | Salva gli allegati di un'email parcheggiata in coda (Da verificare / Ignorate): il file va in uploads/, i metadati in allegati_inbox. Verranno spostati in allegati_messaggi quando la conversazione diventa un ticket. |
| `lib/allegati-ticket.ts` | — |
| `lib/allegati.ts` | Tipi di allegato ammessi e regole di visualizzazione.  Il MIME NON si prende mai dal client: un file .html dichiarato "image/png" verrebbe servito come immagine, ma alcuni browser lo annusano comunque come HTML ed eseguono lo script. Qui il tipo si deriva… |
| `lib/api-cache.ts` | =========================================================================== Cache delle risposte GET, in memoria di scheda.  Perche' esiste: ogni pagina fa la propria `fetch` in `useEffect`, e tornare su una pagina gia' visitata significa rifare il giro… |
| `lib/arca-clienti.ts` | =========================================================================== Scrittura anagrafica cliente sulla API pubblica Arca.  La sync automatica fa Arca → app. Questo modulo fa il verso opposto, su richiesta esplicita dell'admin: un cliente presente… |
| `lib/arca-config.ts` | =========================================================================== Configurazione dell'integrazione Arca per i rapportini (documento V05).  La creazione avviene tramite la **API pubblica Arca** (header X-Api-Key): niente utente web ne' sessione.… |
| `lib/arca-rapportini-client.ts` | =========================================================================== Client per la creazione del rapportino (documento V05) tramite la **API pubblica Arca** (header X-Api-Key), senza utente web ne' sessione.  Flusso verificato:   1) GET… |
| `lib/arca-rapportini-payload.ts` | =========================================================================== Costruzione del payload CreateDocEng e lettura della risposta Arca.  Funzioni PURE: nessun accesso a env, DB o rete. Cosi' si possono testare senza credenziali e senza toccare… |
| `lib/arca-rapportini.ts` | =========================================================================== Invio del rapportino ad Arca (documento V05) tramite la API pubblica (X-Api-Key): POST dbo_DOTes + POST dbo_DORig. Numerazione, esercizio e totali li gestisce Arca (trigger).… |
| `lib/attivita.ts` | =========================================================================== ATTENZIONE — QUESTO MODULO E' IL PUNTO DI AGGANCIO DELLA SINCRONIZZAZIONE VERSO GOOGLE CALENDAR.  insertAttivita / updateAttivita / deleteAttivita chiamano la sincronizzazione e… |
| `lib/auth.ts` | PBKDF2: 600k iterazioni (OWASP 2024) per gli hash nuovi. Gli hash storici (100k) restano validi e vengono ricalcolati automaticamente al primo login riuscito, senza richiedere un reset password a nessuno. |
| `lib/autoconfig.ts` | =========================================================================== Auto-scoperta impostazioni IMAP/SMTP da un semplice indirizzo email (stile Outlook/Thunderbird): l'utente non inserisce mai host e porte.  Pipeline a cascata, in ordine:   1.… |
| `lib/cache.ts` | =========================================================================== Memo in-process per i dati di CONFIGURAZIONE.  Non e' la cache delle risposte HTTP (quella sta in `lib/api-cache.ts`): qui si evita di ripetere la stessa query al database quando… |
| `lib/calendar-oauth.ts` | =========================================================================== OAuth 2.0 (PKCE) per collegare il calendario Google di un operatore.  Riusa il client OAuth delle caselle Gmail (stesse GOOGLE_GMAIL_CLIENT_ID/SECRET) e il pattern state + PKCE con… |
| `lib/calendari-sorgente.ts` | =========================================================================== CRUD dei calendari esterni collegati.  Tipi supportati:  - "ics": feed iCal, URL segreto cifrato in `feed_url_cifrato`;  - "google_service_account": Google Calendar API, con il… |
| `lib/calendario-form.ts` | =========================================================================== Ponte tra EventoCalendario, il form completo e il popover compatto. Funzioni pure: niente fetch, niente React.… |
| `lib/calendario-griglia.ts` | =========================================================================== Matematica della griglia oraria: nessun React, nessun DOM.  Gli orari del calendario sono stringhe naive "YYYY-MM-DDTHH:mm" (ora di parete di Roma), non istanti UTC. Per sommare… |
| `lib/calendario-worker.ts` | Import periodico dei calendari esterni (feed ICS). Gira nello stesso processo degli altri worker (un loop in piu'), dentro il servizio `worker` di docker-compose: separato dal web, non un container aggiuntivo.  Un feed rotto o una sorgente disattivata non… |
| `lib/calendario.ts` | Funzioni pure di supporto al calendario: nessun accesso al DB, nessuna libreria di date. Tutto con Date nativo. |
| `lib/caselle-worker.ts` | Lettura caselle email per l'IMAP worker (processo separato da Next).  Questo modulo NON importa lib/db.ts (server-only esploderebbe fuori da Next) ne lib/caselle.ts (che a sua volta importa db): usa direttamente il client Turso condiviso di… |
| `lib/caselle.ts` | Accesso dati per le caselle email multi-account.  Ogni riga = un account IMAP+SMTP pollato dall'IMAP worker e usato per le risposte. Le password viaggiano solo cifrate (lib/cifratura.ts): qui le funzioni di lettura "grezza" sono private e le API espongono… |
| `lib/chiavi-api-regole.ts` | Regole pure dell'isolamento per credenziale delle API macchina.  Modulo SENZA dipendenze (niente server-only, niente DB) cosi' le regole di sicurezza sono testabili direttamente. La logica applicativa in lib/chiavi-api.ts importa da qui. |
| `lib/chiavi-api.ts` | =========================================================================== Chiavi API macchina (bot WhatsApp su Hermes).  Nel DB vive SOLO l'hash SHA-256 della chiave: il valore in chiaro viene restituito una volta sola alla creazione. La chiave… |
| `lib/cifratura.ts` | Crittografia AES-256-GCM per le password delle caselle email.  Le credenziali STANNO nel DB (scelta esplicita: configurazione completa dall'applicazione), ma cifrate con una chiave che vive solo in env (ENCRYPTION_KEY): senza quella chiave i valori sono… |
| `lib/clienti-commerciale.ts` | — |
| `lib/clienti-contatti.ts` | Corrispondenze locali contatto email -> anagrafica Arca. Non viene mai scritto nulla sul database Arca: tutto vive in clienti_contatti / tickets. |
| `lib/clienti-telefoni.ts` | Corrispondenze locali numero di telefono -> anagrafica Arca. Stesso pattern di lib/clienti-contatti.ts per le email: nessuna scrittura su Arca. |
| `lib/clienti.ts` | Gli id cliente sono eterogenei: le righe seed sono 'CLI-001'...'CLI-005', quelle sincronizzate da Arca sono stringhe numeriche. Vanno sempre trattati come TEXT opaco, mai parsati. |
| `lib/contatti.ts` | Contatti del cliente dentro un ticket.  Due modi per riempire email/telefono: il campo dedicato oppure il testo libero (contatto, descrizione). L'agente vocale arriva spuro dal centralino e butta tutto in `contatto`, quindi prima dei campi si prova sempre… |
| `lib/csv.ts` | Serializzazione di una cella CSV. Modulo puro (niente DB, niente "server-only") cosi' e' testabile direttamente. |
| `lib/dashboard.ts` | =========================================================================== La home in una richiesta.  La dashboard mostra ticket, task, progetti (solo conteggio) e tempo. Sono poche SELECT indipendenti dentro UN `db.batchRead`, quindi UNA richiesta HTTP.… |
| `lib/db.ts` | Client condiviso con l'IMAP worker: la creazione vive in lib/turso-client.ts (senza "server-only"), qui resta solo l'inoltro. |
| `lib/desktop-bridge.ts` | Ponte verso il client Electron. Nel browser `window.ticketDesktop` non esiste: tutte le funzioni restano innocue e l'app web continua a funzionare.  La logica pura sta qui e non nel componente: cosi' il calcolo delle notifiche "nuove" e' testabile senza DOM. |
| `lib/desktop-release-parse.ts` | Legge il manifest generato da electron-builder senza dipendere da un parser YAML: i campi che servono sono di primo livello e le url stanno in `files`. |
| `lib/desktop-release.ts` | Stessa cartella servita da /api/desktop/updates/[file]: qui leggiamo il manifest per mostrare nell'app versione, data, peso e link dell'installer. |
| `lib/direzione.ts` | =========================================================================== Direzione: la vista "oggi" dell'admin.  Non esiste un tracking di sessione: la presenza e' INFERITA.  - voce tempo aperta        -> "al lavoro" (e mostra su cosa)  - ultima azione… |
| `lib/durata.ts` | =========================================================================== Tempi del progetto e del cronometro.  I progetti non hanno un tempo proprio memorizzato: il tempo reale arriva dalle voci di `voci_tempo` (task, ticket, tempo generico) e, per lo… |
| `lib/email-body.ts` | Pulizia e interpretazione del corpo delle email.  Le email in arrivo vengono salvate integrali: contengono spesso la cronologia citata, le intestazioni di risposta/inoltro e — per le email in uscita — l'intero template HTML del sistema. Qui si isola il… |
| `lib/email-classifier.ts` | Triage delle email in arrivo.  Ordine delle decisioni (dalla piu' economica alla piu' costosa):   1. regole sugli header e sul mittente (gratis, deterministiche);   2. modello, con output JSON validato qui (l'AI non puo' inventare esiti);   3. fallback… |
| `lib/email-headers.ts` | Funzioni pure per gli header di threading (niente DB): testabili da sole. |
| `lib/email-ignorati-config.ts` | Legge le righe valide salvate (indirizzi e @domini). Fail-open: una configurazione illeggibile non fa ignorare email a caso. |
| `lib/email-ignorati.ts` | Elenco dei mittenti da ignorare per la creazione dei ticket (es. report automatici del server). Stesso formato dei mittenti interni: indirizzi completi oppure domini con "@" davanti. Modulo puro, testabile. |
| `lib/email-interni-config.ts` | Regole effettive:  - tutte le caselle ABILITATE (assistenza@..., svilupoweb@...) sono sempre    interne;  - piu' gli indirizzi/domini extra configurati dall'admin. |
| `lib/email-interni.ts` | Riconoscimento dei mittenti interni: le email inviate dalle nostre caselle non devono creare ticket.  Modulo puro (niente DB) cosi' e' testabile: la configurazione arriva da lib/email-interni-config.ts. |
| `lib/email-log.ts` | Un'email inviata è attività del ticket: la fa risalire nella dashboard ordinata per ultima attività. Non blocca il log se il touch fallisce. |
| `lib/email-templates.ts` | Ogni valore che arriva dal DB o dall'input utente passa da qui. Senza, un ticket con "<script>" nel sommario (o un allegato chiamato "<img onerror=...>") verrebbe eseguito nel client di posta del cliente. |
| `lib/email.ts` | Timeout comuni: senza, un SMTP che non risponde lascia appesa la richiesta HTTP che sta aspettando l'invio (es. il cambio di stato di un ticket): il default di sistema di nodemailer e' di 2 minuti, troppo per una richiesta utente. |
| `lib/escalation.ts` | =========================================================================== Escalation dei ticket prioritari assegnati.  Un ticket preso in carico con priorità alta non deve restare fermo oltre il tempo di risoluzione SLA. Un loop (nel worker) controlla i… |
| `lib/esterni.ts` | Ricerca cliente per numero di telefono per l'API macchina (bot WhatsApp). Restituisce SOLO l'anagrafica che corrisponde a quel numero: il bot non deve poter enumerare i clienti. |
| `lib/etichette.ts` | =========================================================================== ETICHETTE PERSONALIZZATE DEL CALENDARIO.  Due tabelle: `etichette` (anagrafica nome+colore) e `attivita_etichette` (assegnazione N:N). Le scritture sulla pivot qui NON passano da… |
| `lib/eventi-esterni.ts` | =========================================================================== Lettura degli eventi importati dai calendari esterni, proiettati nella stessa forma di `EventoCalendario` usata dal calendario interno.  Gli eventi esterni sono SEMPRE read-only:… |
| `lib/gmail-oauth.ts` | =========================================================================== OAuth 2.0 (PKCE) + Gmail API per il collegamento account Gmail delle caselle.  Zero-configuration per l'utente: nessuna porta, nessun server, nessuna password. L'utente clicca,… |
| `lib/gmail-worker.ts` | Worker di polling Gmail via OAuth 2.0 + Gmail API (affianca l'IMAP worker: le caselle IMAP restano pollate da lib/imap-worker.ts, quelle Gmail qui).  Stesso flusso di consegna: ogni email scaricata viene POSTata al webhook /api/hooks/email (dedup,… |
| `lib/google-calendar-import.ts` | =========================================================================== Client Google Calendar per l'IMPORT (Fase 2), usato anche dal worker.  PERCHE' UN SECONDO CLIENT: lib/google-calendar.ts ha `import "server-only"`, che nel worker (tsx, fuori da… |
| `lib/google-calendar.ts` | =========================================================================== Client HTTP verso Google Calendar. Autenticazione con service account (RS256).  REGOLA DI MANUTENZIONE — in questo file non si chiama MAI `fetch` direttamente: ogni chiamata passa… |
| `lib/google-evento.ts` | Funzioni PURE per la sincronizzazione Google Calendar: nessun accesso al DB, nessuna rete, nessuna libreria di date. Sono il pezzo verificabile senza credenziali, ed e' qui che vive tutta la logica delicata sui fusi. |
| `lib/google-sync.ts` | =========================================================================== Orchestrazione della sincronizzazione App -> Google.  Principio: queste funzioni NON LANCIANO MAI verso il chiamante. Google non e' la fonte di verita' e non deve mai far fallire… |
| `lib/health.ts` | Logica pura della salute del sistema: nessuna dipendenza da DB, server-only o Node, cosi' e' testabile e riusabile sia dall'API sia dagli script worker. |
| `lib/http-guard.ts` | Guard sul corpo delle richieste PUBBLICHE (senza sessione).  Next.js App Router non impone un limite alla dimensione di `request.json()`: un POST con un body enorme viene letto e parsato in memoria prima che qualsiasi controllo applicativo (rate limit,… |
| `lib/ics.ts` | =========================================================================== Parser ICS/iCal PURO per l'import dei calendari esterni (Fase 1).  Nessun accesso al DB, nessuna rete, nessuna dipendenza esterna: si importa nei test e nel worker. L'output e'… |
| `lib/imap-worker.ts` | Timeout della POST al webhook. Il triage AI può essere lento, ma un'email non deve bloccare il poll per sempre: oltre questo limite l'UID resta da ritentare al ciclo successivo. Il resto della casella continua. |
| `lib/import-calendario.ts` | =========================================================================== Import dei calendari esterni (sola lettura).  Tipi supportati:  - "ics": feed iCal lungo (snapshot completo);  - "google_service_account": Google Calendar API, con o senza… |
| `lib/impostazioni.ts` | Store chiave/valore generico per la configurazione modificabile a runtime.  Non contiene SEGRETI: le credenziali Google stanno in variabili d'ambiente (il DB e' Turso, remoto e condiviso). Qui solo dati non sensibili. |
| `lib/inbox-thread.ts` | Se per qualche motivo la riga non e' nel gruppo (es. storico), non perderla: la si aggiunge in coda. |
| `lib/knowledge-links.ts` | — |
| `lib/knowledge.ts` | — |
| `lib/nav.ts` | =========================================================================== Navigazione ad AREE, non a singole pagine.  Prima la rail aveva una voce per ogni schermata (11 da admin): due icone Mail identiche, due "dashboard", due icone tempo e un overflow… |
| `lib/notifications.ts` | destinatario_id NULL = notifica per tutti gli operatori autenticati. Valorizzato = solo per quell'operatore. categoria: sistema \| ticket \| menzione \| messaggio \| richiesta_contatto. Se non indicata si deduce dal ticket (le vecchie chiamate continuano a… |
| `lib/operatore-client.ts` | =========================================================================== L'operatore della sessione, chiesto una volta sola.  Prima ogni pagina lo chiedeva due volte (la Sidebar nel layout e la pagina stessa), e alcune anche di piu': due richieste HTTP… |
| `lib/persone.ts` | =========================================================================== Le persone che condividono un progetto o una task.  Modulo PURO: lo importa il server (lib/attivita.ts, lib/progetti.ts) e lo importano i Client Component (card del progetto,… |
| `lib/preferenze-client.ts` | Preferenze leggere della UI (es. ordinamento liste): localStorage come sorgente principale, cookie come fallback persistente (utile in Electron o se lo storage locale viene svuotato tra un avvio e l'altro). |
| `lib/progetti.ts` | Coercizione esplicita: la barra di avanzamento fa aritmetica su questo valore, e un NULL (nessuna attivita' completata) deve valere 0, non NaN. |
| `lib/progetto-card.ts` | =========================================================================== Dati di presentazione delle card della lista Progetti.  Modulo PURO: nessun accesso al database, nessun import di server-only. Il motivo e' concreto: app/progetti/page.tsx e' un… |
| `lib/proposte-schema.ts` | Valida e normalizza il payload della proposta. Con `richiediCliente` (usato all'approvazione) il cliente e' obbligatorio; alla creazione puo' mancare. |
| `lib/proposte.ts` | Se assente l'utente e' admin e vede tutto. |
| `lib/questionari-schema.ts` | Schema FISSO del questionario cliente (Fase 1). Le domande vivono qui, cosi' il form pubblico e la validazione server usano la stessa definizione. In una fase successiva questi elenchi potranno diventare template salvati. |
| `lib/questionari.ts` | — |
| `lib/rapportini.ts` | =========================================================================== Rapportini di chiusura ticket.  Un rapportino e' generato alla chiusura del ticket e contiene:  - i dati del CLIENTE (snapshot: non un join, cosi' il documento non cambia    se… |
| `lib/redirect.ts` | Il parametro ?redirect= arriva dall'esterno (URL del middleware o link forgiato): accettiamo SOLO path interni. Senza questo controllo, ?redirect=https://evil.example porta via l'utente appena fa login. Regole:  - deve iniziare con "/" (niente URL… |
| `lib/registrazione.ts` | Validazione condivisa tra registrazione pubblica e creazione operatori da admin. Funzioni pure, senza accesso al DB: coperte da lib/__tests__. |
| `lib/registro.ts` | Registro unico delle mutazioni. Ogni scrittura "di business" (ticket, note, ore, agenti, API macchina) lascia una riga: chi, cosa, su quale entita'.  Regola: il registro non deve MAI far fallire l'operazione principale. Se la scrittura del registro… |
| `lib/report-ore.ts` | =========================================================================== Report ore (fatturazione agenzia).  Risponde a "quante ore su questo cliente a ottobre?": le voci di tempo (voci_tempo) vengono agganciate al cliente attraverso i due bersagli… |
| `lib/richieste-contatto-core.ts` | Predicato stretto per i soli ticket creati dal fallback del webhook Retell: tutti i campi descrittivi sono "Generico" e il canale e' il telefono. Un ticket reale puo' avere modulo "Generico", ma non tutti i campi vuoti. |
| `lib/richieste-contatto.ts` | — |
| `lib/sla-config.ts` | — |
| `lib/sla.ts` | =========================================================================== SLA: obiettivi in MINUTI LAVORATIVI, calcolati sull'orario d'ufficio.  Modulo puro (niente DB) cosi' i conti sono testabili: un errore qui sposta le scadenze di ore o di giorni.… |
| `lib/sync-worker.ts` | Sync periodica delle anagrafiche clienti dall'ERP (Arca). Gira nello stesso processo degli altri worker (un loop in piu'), dentro il servizio `worker` di docker-compose: separato dal web, non un container aggiuntivo.  Se la sorgente non e' configurata, il… |
| `lib/sync/config.ts` | ────────────────────────────────────────────────────────────── MODIFICA QUI I CAMPI SEGUENTI: ────────────────────────────────────────────────────────────── |
| `lib/sync/db.ts` | Lettura lazy delle env: gli import vengono hoistati prima di dotenv.config(), quindi non leggere process.env a livello di modulo. |
| `lib/sync/filtri.ts` | Regole per distinguere clienti e fornitori nella tabella Arca CF.  L'API `dbo_CF` restituisce sia i clienti sia i fornitori, con due flag booleani indipendenti (`cliente`, `fornitore`). L'app deve importare SOLO le anagrafiche cliente: un record con… |
| `lib/sync/sources/api-source.ts` | Solo le anagrafiche CLIENTE, già arricchite con i contatti. |
| `lib/sync/sources/sql-server-source.ts` | Costruisce la lista campi da selectare |
| `lib/sync/sync-clienti.ts` | Fornitori restituiti da Arca ma esclusi dall'import (solo clienti). |
| `lib/task-local.ts` | =========================================================================== Stato LOCALE della board delle task: sezioni, sottoattivita' e commenti.  Questi dati non hanno ancora una tabella sul database: vivono nello stato del componente e si perdono al… |
| `lib/telefoni.ts` | Normalizzazione condivisa dei numeri di telefono. Modulo puro: lo usano l'app (mappatura numero -> anagrafica) e i test senza DB. |
| `lib/tempi.ts` | =========================================================================== Voci di tempo (cronometro).  Regole del modulo:  - UNA sola voce in corso per operatore. Non e' un vincolo del DB (un indice   parziale non e' portabile su tutte le versioni di… |
| `lib/tempo.ts` | =========================================================================== Fuso orario dell'applicazione (Europe/Rome).  Il server in produzione gira in UTC, mentre gli orari di ufficio, i confini di giornata, le date "naive" del calendario e le stringhe… |
| `lib/threading.ts` | Threading delle email: agganciare una risposta al ticket giusto.  Ordine di fiducia:   1. header In-Reply-To / References -> un Message-ID che abbiamo inviato      (email_log) o ricevuto (email_inbox). Se l'id diretto non ha un ticket,      si risale la… |
| `lib/ticket-urgenti.ts` | — |
| `lib/tickets.ts` | Senza i due testi lunghi (descrizione, note): le liste non li mostrano, e trasportarli costa quanto il resto della riga moltiplicato. Il dettaglio usa ROW_FIELDS. |
| `lib/tracking.ts` | Tracciamento pubblico del ticket.  Ogni ticket ha un token casuale (tracking_token) che diventa il link inviato al cliente nelle email: /traccia/<token>. Il token e' una capability: chi lo possiede vede la scheda pubblica del ticket, quindi trattarlo come… |
| `lib/turso-client.ts` | Client Turso condiviso tra l'app Next (lib/db.ts) e l'IMAP worker.  Questo modulo NON importa "server-only": il worker e' un processo Node separato (tsx) dove l'import lancerebbe un errore a runtime. La riga "server-only" vive solo in lib/db.ts, che e' la… |
| `lib/types.ts` | Allegato arrivato per email, legato al messaggio del ticket. Il file vive in uploads/ e si scarica dalla route del ticket, non da /api/uploads (che serve gli allegati delle note tecniche). |
| `lib/useAllegatiBozza.ts` | Bozza di allegati per composer (email/nota interna): i file vengono caricati subito come temporanei e collegati al messaggio/email solo al salvataggio. |
| `lib/useDebounce.ts` | =========================================================================== Debounce di un valore.  Si usa sulla ricerca: senza, ogni carattere digitato e' una richiesta HTTP e quindi una scansione `LIKE '%...%'` sul database remoto. 250 ms e' lo stesso… |
| `lib/usePolling.ts` | =========================================================================== Polling che sa quando smettere.  Un `setInterval` che continua a scheda nascosta chiede al database anche mentre nessuno guarda: con un DB remoto e' traffico (e CPU) buttato. Qui… |
| `lib/worker-heartbeat.ts` | Scrittura del battito del worker. Questo modulo NON importa "server-only": gira sia nel processo Next sia nel worker tsx, come lib/turso-client.ts.  La tabella viene creata qui al primo battito: il worker parte prima che il web abbia inizializzato lo… |
| `lib/worker-intervals.ts` | =========================================================================== Intervalli di polling del worker, modificabili dall'app.  I valori vivono nella tabella `impostazioni` (chiave `worker_polling`) e sono letti dal worker a ogni ciclo: una modifica… |
