# Deploy con Docker

Stack: due container Docker dalla stessa immagine multi-stage:

- `ticket-dashboard` (web Next.js), porta **3001**;
- `ticket-worker` (IMAP/Gmail/sync clienti/calendari), nessuna porta.

Build locale avviata dal runner GitHub Actions dentro il container Proxmox
(vedi §4).

---

## 1. Verifica locale sul PC (prima di deployare)

### 1.1 Avviare il daemon Docker
Docker Desktop deve essere in esecuzione (altrimenti `docker info` fallisce con *"pipe not found"*).
1. Aprire **Docker Desktop** dal menu Start
2. Aspettare che l'icona in tray diventi animata/verde
3. Verificare:
```powershell
docker --version
docker info
```

### 1.2 Smoke test dell'engine
```powershell
docker run --rm hello-world     # test base: se esce "Hello from Docker!" funziona tutto
docker system df                # spazio occupato da immagini/volumi/container
```

### 1.3 Creare il file `.env` (obbligatorio)
Il `docker-compose.yml` dichiara `env_file: .env`: senza questo file il compose fallisce all'avvio.
```powershell
Copy-Item .env.docker.example .env
notepad .env                    # compilare con i valori reali
```
Suggerimento: molti valori sono già in `.env.local` (usato da `npm run dev`), basta unirli.

> ⚠️ `JWT_SECRET` e `WEBHOOK_SECRET` sono **obbligatori in produzione**: senza il
> primo le sessioni sono forgiabili, senza il secondo la rotta
> `/api/hooks/email` risponde 503 e nessuna email diventa ticket.
> `WEBHOOK_SECRET` deve essere lo stesso valore per l'app e per l'IMAP worker
> (entrambi leggono lo stesso `.env`).

### 1.4 Validare il compose senza eseguirlo
```powershell
docker compose config           # se non errori, il file è valido
```

### 1.5 Build e avvio
```powershell
docker compose up -d --build
docker compose ps               # ticket-dashboard e ticket-worker "healthy" dopo ~20s
docker compose logs -f ticket-dashboard
docker compose logs -f worker
```

### 1.6 Test funzionali
- `http://localhost:3001` → login e caricamento dashboard
- `http://localhost:3001/api/health` → `ok: true`, `worker.stato: "ok"`
- Nei log del **worker** cercare `IMAP` → il poll deve girare senza errori
- Inviare/registrare una email di test → deve comparire il ticket (webhook + worker)
- Caricare un allegato su un ticket → deve comparire nella cartella `uploads/`

### 1.7 Monitoraggio risorse (stesso comando da usare sul server)
```powershell
docker stats                    # RAM/CPU live (Ctrl+C per uscire)
docker compose logs ticket-dashboard | findstr Error
docker compose logs worker | findstr Error
```

> Nota: per un test solo-UI si può avviare `docker compose up -d --build
> ticket-dashboard`, ma senza il servizio `worker` le email non vengono
> processate e `/api/health` risponderà `503`.

---

## 2. Controlli importanti su `docker-compose.yml`

Questi punti sono critici per il funzionamento in produzione:

| # | Problema | Soluzione |
|---|----------|-----------|
| 1 | `uploads/` non montato → allegati persi ad ogni rebuild | volume `- ./uploads:/app/uploads` (più `./backups`) |
| 2 | Nessun limite RAM/CPU e nessuna rotazione dei log (i log su Windows mangiano disco) | `deploy.resources.limits` + `logging` con max-size |
| 3 | Il standalone di Next ascolta su `:3000`, ma la mappatura è `3001:3001` | `PORT=3001` + `HOSTNAME=0.0.0.0` in `environment` |
| 4 | `localhost`/`127.0.0.1` dentro il worker **non** è il web | healthcheck web su `127.0.0.1`; `WEBHOOK_URL` del worker su `http://ticket-dashboard:3001/api/hooks/email` |
| 5 | Worker morto invisibile | servizio `worker` separato + healthcheck sul battito |

Il `docker-compose.yml` reale è la fonte di verità; in sintesi:

- `ticket-dashboard`: web, porta `3001`, volumi `uploads/` e `backups/`,
  healthcheck `GET /api/health?scope=web`;
- `worker`: stesso image, `command: ["tsx", "scripts/start-worker-docker.ts"]`,
  healthcheck `tsx scripts/health-worker.ts`, limite 512 MB / 1 CPU;
- backup manuale: riusa il servizio `ticket-dashboard` (nessun servizio
  dedicato), `uptime-kuma` (profile `monitoring`) opzionale.

---

## 3. Setup sul server Windows

### 3.1 Prerequisiti
1. **Docker Desktop**: https://www.docker.com/products/docker-desktop/ (supporto WSL2 consigliato)
2. Riavviare il server dopo l'installazione
3. **Git**: https://git-scm.com/download/win

### 3.2 Limitare la RAM (passaggio CRITICO)
Senza limiti, Docker Desktop/WSL2 può allocare gran parte della RAM del server.

**a) Limite della VM WSL2** – creare/editare `C:\Users\<utente>\.wslconfig`:
```ini
[wsl2]
memory=3GB
processors=2
swap=1GB
```
(Applicare con `wsl --shutdown` e riavvio di Docker Desktop)

**b) Limite di Docker Desktop** – Settings → **Resources**:
- Memory limit = **2.5GB**
- Swap = **1GB**
- Apply & Restart

**c) Limite del container** – già imposto nel compose (`memory: 1G`).

Risultato atteso: app ~1GB max, Docker Desktop/WSL2 ~3GB, resto libero per Windows Server.

### 3.3 Deploy iniziale
```powershell
cd C:\Users\<utente>\Desktop
git clone https://github.com/<tuousername>/<repo>.git
cd <repo>
Copy-Item .env.docker.example .env
notepad .env
docker compose up -d --build
docker compose ps
```

**Nota SQL Server Windows Auth:** il container Linux NON supporta Windows Authentication.
Per la sync clienti usare SQL Server Authentication (utente/password) in `.env`.

### 3.4 Avvio automatico
- Docker Desktop → Settings → **Start Docker Desktop when you sign in** ✓
- I container hanno già `restart: unless-stopped` → si rialzano da soli dopo riavvio/reboot ✓

---

## 4. Auto-deploy con GitHub Actions (runner nel container)

### Flusso
1. `git push` da qualsiasi postazione
2. GitHub Actions esegue `.github/workflows/deploy.yml` sul **runner self-hosted**
   installato dentro il container LXC di Proxmox
3. Il job fa checkout, copia il `.env` da `/opt/secrets/` e esegue
   `docker compose up -d --build --wait` → **build + riavvio, zero intervento manuale**

### Perché non Watchtower / GHCR
Con il deploy avviene sul server stesso (`build:` locale), quindi non serve
pushare immagini su GHCR né un agente che le controlla ogni 5 minuti.
Watchtower è stato rimosso dal compose: se presente insieme al build locale,
scaricherebbe l'immagine GHCR vecchia sovrascrivendo quella appena costruita.

### Requisiti
1. Runner self-hosted registrato su entrambi i repo
   (GitHub → Settings → Actions → Runners) e avviato come servizio nel container
2. `cp <.env del progetto> /opt/secrets/ticket-dashboard.env` sul container
   (il workflow lo copia nel workspace ad ogni deploy; il `.env` del repo è
   gitignored, la copia fuori dal repo sopravvive anche a un checkout pulito)
3. Il workspace del runner usa `clean: false` per preservare `uploads/` tra i deploy

### Aggiornamento manuale (fallback)
```bash
git pull
docker compose up -d --build
```

---

## 5. Igiene disco e ottimizzazione spazio

- **Log rotation** nel compose (`logging: local, max-size 10m, max-file 3`) → max ~30MB di log per container
- **Prune delle immagini vecchie**: dopo ogni build `docker compose up -d --build` lascia l'immagine precedente come dangling → `docker image prune -f` (a mano o via Task Scheduler settimanale)
- **Build multi-stage** nel `Dockerfile` → in produzione servono solo `.next/standalone` + `scripts/`, non `node_modules` di sviluppo né `.next` completo
- **`.dockerignore`** esclude `node_modules`, `.next`, `data/`, `uploads/`, `docs/`, `screen/` → contesto di build leggero
- **Prune periodico** (opzionale) – Task Scheduler settimanale:
  ```powershell
  docker image prune -f; docker container prune -f
  ```
- **Posizione dei dati Docker**: Docker Desktop → Settings → Resources → Advanced → *Disk image location*, se il disco C è stretto spostarlo su un altro volume

---

## 6. Comandi utili

```powershell
# Log in tempo reale
docker compose logs -f ticket-dashboard
docker compose logs -f worker

# Log filtrati
docker compose logs worker | findstr IMAP
docker compose logs worker | findstr Error
docker compose logs ticket-dashboard | findstr Error

# Stato / risorse
docker compose ps
docker stats
curl http://127.0.0.1:3001/api/health

# Riavviare / fermare / ricostruire
docker compose restart ticket-dashboard
docker compose restart worker
docker compose down
docker compose up -d --build

# Debug: entrare nei container
docker exec -it ticket-dashboard sh
docker exec -it ticket-worker sh

# Pulizia disco
docker system df
docker image prune -a -f
```

---

## 7. Caselle email multiple (configurate dall'app)

Le caselle si collegano direttamente dall'applicazione: **Admin → Caselle
Email** (`/admin/email`).

> **Fallback legacy disattivato di default.** Le variabili `IMAP_HOST` /
> `IMAP_USER` / `IMAP_PASS` in `.env` NON vengono più pollate: prima bastava
> averle per far arrivare ticket da una casella "nascosta" anche senza caselle
> configurate nell'app. Se vuoi davvero pollare anche quella casella, imposta
> `IMAP_ENV_FALLBACK=true`. Per fermarla subito su una versione già in
> produzione, rimuovi (o svuota) `IMAP_HOST/IMAP_USER/IMAP_PASS` da `.env` e
> riavvia il container.

- Ogni casella ha IMAP + SMTP dello stesso account: i ticket nascono dalle
  mail in entrata e le risposte (autorisposta, notifiche, aggiornamenti)
  partono dallo stesso indirizzo che ha ricevuto il messaggio.
- La casella **predefinita** invia le email dei ticket creati manualmente.
- Le password sono cifrate nel database con `ENCRYPTION_KEY` (in `.env`):
  senza quella variabile il form resta disabilitato. **Non cambiarla** una
  volta salvate le caselle, altrimenti le password diventano illeggibili.
- Il worker rilegge l'elenco caselle a ogni ciclo di polling
  (`IMAP_POLL_INTERVAL_MS`, 5 minuti in produzione): le modifiche sono
  attive senza riavviare il container. Una casella nuova parte col
  high-water mark all'UID più alto esistente (non processa le mail vecchie).
- La verifica di connessione (IMAP + SMTP) è disponibile nel form e nella
  tabella, utile subito dopo il salvataggio.
- Il triage AI usa `EMAIL_TRIAGE_MODEL` (oppure `OPENROUTER_MODEL`). Se non
  sono impostati, il default è `openai/gpt-4o-mini`: senza un modello il
  triage ricadrebbe sulle sole euristiche e la posta promozionale rischierebbe
  di diventare ticket.

### Sospendere le email automatiche (test)

Per non inviare email ai clienti durante i test, imposta nel file segreti:

```env
EMAIL_AUTOMATICHE_DISATTIVATE=true
```

Poi ricrea il container. Vengono saltate **autorisposte, conferme e notifiche**
automatiche; le email inviate manualmente dall'operatore restano attive. Le
email saltate non vengono registrate come inviate in `email_log`.
Per riattivarle: rimuovi la variabile (o mettila a `false`) e ricrea il
container.

---

## 8. Integrazione Google Calendar

Il calendario condiviso dell'app può essere pubblicato su un calendario Google,
così il team lo vede da telefono e desktop senza aprire la dashboard.

**La sincronizzazione è a UNA DIREZIONE: dall'app verso Google.** L'app resta
l'unica fonte di verità; Google è in sola lettura per il team. Non esiste
sincronizzazione inversa né gestione dei conflitti: una modifica fatta a mano
su un evento Google viene sovrascritta al successivo salvataggio nell'app.

Gli eventi finiscono su Google **solo se l'attività ha una scadenza**. L'evento
**termina alla scadenza**: se l'attività ha anche un inizio, l'evento va da
inizio a scadenza; altrimenti parte un'ora prima (scadenza 17:30 → 16:30–17:30).

### 7.1 Creare l'account di servizio

Serve un account di servizio Google, non un OAuth utente: non richiede login
interattivi e non scade.

1. Su [console.cloud.google.com](https://console.cloud.google.com) crea un
   progetto (o riusane uno esistente).
2. **API e servizi → Libreria → Google Calendar API → Abilita**.
3. **IAM e amministrazione → Account di servizio → Crea account di servizio**
   (nome suggerito: `ticket-dashboard-sync`). Nessun ruolo IAM è necessario.
4. Sull'account appena creato: **Chiavi → Aggiungi chiave → Crea nuova chiave →
   JSON**. Si scarica un file contenente `client_email` e `private_key`.
5. Annota il `client_email`: ha la forma
   `ticket-dashboard-sync@tuo-progetto.iam.gserviceaccount.com`.

### 7.2 Condividere il calendario

6. In Google Calendar apri il calendario di destinazione e vai su
   **Impostazioni e condivisione → Condividi con utenti specifici → Aggiungi
   persone**, incolla il `client_email` e assegna il permesso
   **"Apporta modifiche"**. La notifica via email non è necessaria.
7. L'**ID calendario** è l'indirizzo del calendario (es. `info@azienda.it`)
   oppure, per un calendario secondario, l'id
   `...@group.calendar.google.com` che trovi in fondo a
   **Impostazioni e condivisione → Integra calendario → ID calendario**.

> ⚠️ **Su un account Gmail gratuito** non esiste la domain-wide delegation, e la
> condivisione manuale **non** fa comparire il calendario nell'elenco dei
> calendari dell'account di servizio. Per questo nel pannello di configurazione
> l'ID si può sempre scrivere a mano, e c'è il pulsante **Verifica accesso**.

### 7.3 Configurare l'applicazione

Aggiungi al file `.env`:

```env
GOOGLE_SERVICE_ACCOUNT_EMAIL=ticket-dashboard-sync@tuo-progetto.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEv...\n-----END PRIVATE KEY-----\n"
```

- La **chiave privata va su una riga sola**, con gli a-capo scritti come `\n`:
  `env_file` di docker-compose non supporta valori multi-riga. Il codice
  ripristina gli a-capo all'avvio.
- Queste variabili **non vanno mai committate**: la chiave firma token per conto
  dell'account di servizio, che ha accesso in scrittura al calendario. `.env` e
  `.env*.local` sono già in `.gitignore` e `.dockerignore`.
- Variabili opzionali, con default nel codice:
  `GOOGLE_OAUTH_TOKEN_URL`, `GOOGLE_CALENDAR_API_BASE` (per i test con uno stub
  locale) e `GOOGLE_DRY_RUN=true` (simula le chiamate senza toccare la rete).

Riavvia il container, poi apri **Calendario → pulsante «Google»**:

1. attiva **Sincronizzazione attiva**;
2. scegli se usare **un calendario per origine** (attività di progetto, eventi
   con cliente, eventi generici) oppure **tutti gli eventi su un solo
   calendario**;
3. per ogni riga incolla l'ID calendario e premi **Verifica accesso**;
4. salva, poi premi **Sincronizza ora**.

La prima sincronizzazione popola il calendario con le attività esistenti,
limitate alla finestra configurata (default: 30 giorni nel futuro). Il pulsante
può essere premuto più volte: elabora a blocchi di 200 e indica quanti elementi
restano.

### 7.4 Come funziona la sincronizzazione

- **Immediata**: creare, modificare o cancellare un'attività aggiorna subito
  Google. Se Google non risponde entro pochi secondi l'operazione nell'app
  riesce comunque, e la sincronizzazione viene riprovata: al salvataggio
  successivo, con **Riprova gli errori**, o con **Sincronizza ora**.
- **Rimozione della scadenza**: l'evento viene cancellato da Google.
- **Cambio di mappatura**: gli eventi già sincronizzati vengono rimossi dal
  calendario vecchio e ricreati nel nuovo alla prima **Sincronizza ora**.
- **Cancellazione di un progetto**: le sue attività vengono rimosse da Google.
  Oltre 25 attività la rimozione viene accodata e smaltita dalla
  sincronizzazione successiva.
- **Modifiche fatte a mano su Google**: se un evento viene cancellato su
  Google, viene ricreato alla modifica successiva nell'app; se viene
  modificato, la modifica viene sovrascritta. L'app è la fonte di verità.
- Lo stato di ogni attività è visibile come badge (verde = sincronizzata,
  rosso = errore, ambra = in attesa) nella pagina del progetto e come puntino
  colorato nei chip del calendario.

### 7.5 Diagnostica

| Sintomo | Causa / Fix |
|---|---|
| Il pannello dice "non configurata" | `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_PRIVATE_KEY` assenti o container non riavviato |
| `GOOGLE_PRIVATE_KEY non è una chiave PEM valida` | la chiave è su più righe: va messa su una riga sola con `\n` |
| "Il calendario non è condiviso con l'account di servizio" | manca la condivisione con il `client_email`, oppure l'ID è sbagliato |
| Elenco calendari vuoto | normale su Gmail gratuito: scrivi l'ID a mano |
| Tutte le attività in errore con "Nessun calendario configurato" | la mappatura è vuota: assegna un calendario a ogni origine |
| Errore "L'inizio è successivo alla scadenza" | l'attività ha `data_inizio` dopo `data_scadenza`: correggi le date nell'app |
| Gli eventi compaiono a un'ora sbagliata | controlla il campo **Fuso orario** nel pannello (default `Europe/Rome`) |

---

## 9. Collegamento account Gmail OAuth (senza password)

Le caselle Gmail si collegano con il **flusso OAuth 2.0 ufficiale di Google**
+ **Gmail API** (niente IMAP, niente password, niente porte): l'utente clicca
**"Collega il tuo account Gmail"** in `/admin/email`, accetta su Google, e
l'app memorizza il **Refresh Token cifrato** nel database. Un worker in
background (stesso processo dell'IMAP worker) controlla le caselle Gmail ogni
`GMAIL_POLL_INTERVAL_MS` (default 5 minuti) con
`users.messages.list?q=is:unread`, crea i ticket tramite il webhook esistente
e segna le email come lette. Le caselle IMAP non-Gmail continuano a
funzionare come prima.

### 9.1 Configurare Google Cloud Console

1. Su [console.cloud.google.com](https://console.cloud.google.com) crea un
   progetto (va bene anche quello del Calendar, §7.1).
2. **API e servizi → Libreria → Gmail API → Abilita**.
3. **API e servizi → Schermata di consenso OAuth**:
   - Utenti esterni → compila nome app e email di supporto.
   - In **Testing** aggiungi gli indirizzi Gmail degli admin come *utenti
     test*. ⚠️ In Testing i refresh token scadono dopo **7 giorni**: l'admin
     dovrà ricollegare l'account (stesso pulsante). Per token illimitati
     l'app va messa **In produzione** — lo scope `gmail.modify` è
     *restricted* e per utenti fuori dalla propria organizzazione Google
     richiede la verifica dell'app (per un team interno basta la lista
     utenti test).
   - Scope richiesto: `https://www.googleapis.com/auth/gmail.modify`
     (lettura, marcatura come letta e invio: un solo scope per tutto).
4. **Credenziali → Crea credenziali → ID client OAuth → Applicazione Web**:
   - **URI di reindirizzamento autorizzati** (uno per ambiente):
     - `http://localhost:3001/api/gmail/callback` (sviluppo)
     - `https://<dominio-produzione>/api/gmail/callback` (produzione)
5. Annota **Client ID** e **Client Secret**.

### 9.2 Configurare l'applicazione

Aggiungi al file `.env` (poi `docker compose up -d --build` per riavviare):

```env
GOOGLE_GMAIL_CLIENT_ID=xxxxx.apps.googleusercontent.com
GOOGLE_GMAIL_CLIENT_SECRET=GOCSPX-xxxxx
# Base pubblica dell'app: deve coincidere con l'URI registrato su Google
APP_BASE_URL=https://<dominio-produzione>
# Opzionale: intervallo di polling delle caselle Gmail (default 300000ms)
GMAIL_POLL_INTERVAL_MS=300000
```

- Il **Refresh Token** viene cifrato con `ENCRYPTION_KEY` (stessa cifratura
  delle password IMAP): senza quella chiave le caselle Gmail non sono
  decifrabili e vengono saltate dal worker con un errore in log.
- Non confondere con le variabili del Calendar (`GOOGLE_SERVICE_ACCOUNT_*`):
  sono flussi Google diversi, possono anche stare nello stesso progetto.

### 9.3 Collegare un account

1. `/admin/email` (solo admin) → **"Collega il tuo account Gmail"**.
2. Redirect alla schermata ufficiale di Google → accetta.
3. Ritorno su `/admin/email` con messaggio di successo: la casella compare
   con il badge **Gmail OAuth**, colonna IMAP/SMTP = "Gmail API".
4. Il worker la collegherà entro un ciclo di polling: le email non lette
   **arrivate dopo il collegamento** diventano ticket (quelle preesistenti
   non importano, il collegamento fa da high-water mark).

### 9.4 Diagnostica

| Sintomo | Causa / Fix |
|---|---|
| Il pulsante riporta errore di configurazione | manca `GOOGLE_GMAIL_CLIENT_ID`/`SECRET` in `.env` |
| `redirect_uri_mismatch` | l'URI registrato su Google non coincide con `<APP_BASE_URL>/api/gmail/callback` |
| `state_non_valido` al ritorno | cookie OAuth perso (diverso dominio/Secure): controlla `APP_BASE_URL` e che il sito sia su HTTPS |
| Nessuna email processata | `GMAIL_POLL_INTERVAL_MS` non ancora scaduto, oppure la casella è `Disabilitata`, oppure le email sono già state lette |
| `Accesso negato` in log | token revocato dall'utente: ricollega l'account dalla pagina caselle |
| Il pulsante non funziona in Testing dopo 7 giorni | limite Google delle app in Testing → mettere l'app "In produzione" o ricollegare |
| Invio risposte in errore | le caselle Gmail usano la Gmail API (scope `gmail.modify`): verifica il collegamento con "Verifica connessione" |

---

## 10. Hermes Agent (provider AI con memoria per gli agenti)

Gli agenti di `/admin/agenti` possono girare su **Hermes Agent** (Nous
Research) invece di andare diretti a OpenRouter: le richieste passano
dall'agent di Hermes, che aggiunge **memoria persistente** (ogni agente ha il
suo scope di memoria, continua tra le esecuzioni), **skills** e **tool**
al nostro prompt di sistema. Senza le variabili di questa sezione tutto
funziona come prima su OpenRouter — l'integrazione è **opzionale**.

### 10.1 Configurare Hermes (una tantum)

1. Installa Hermes se manca: <https://hermes-agent.nousresearch.com>
2. Crea/verifica `~/.hermes/.env` (sul PC dove gira Hermes):
   ```env
   API_SERVER_ENABLED=true
   API_SERVER_KEY=<segreto lungo: openssl rand -hex 32>
   API_SERVER_HOST=127.0.0.1
   API_SERVER_PORT=8642
   # Provider di modelli usato dall'agent (es. la stessa chiave OpenRouter)
   OPENROUTER_API_KEY=sk-or-...
   ```
   ⚠️ La key deve essere lunga almeno16 caratteri: Hermes la rifiuta se è
   un placeholder (l'API server dà accesso ai tool dell'agent, terminal
   compreso: una key indovinabile = esecuzione remota di comandi).
3. Avvia il gateway con API server attivo:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\start-hermes-gateway.ps1
   ```
   (Lo script serve perché il file `.env` non viene sempre ereditato dal
   processo gateway: lo carica lui direttamente nell'env.)
4. Verifica: `curl http://127.0.0.1:8642/health` → `{"status":"ok"}`

### 10.2 Collegare la app

Aggiungi al `.env` **della app**:

```env
HERMES_BASE_URL=http://127.0.0.1:8642/v1
HERMES_API_KEY=<stesso API_SERVER_KEY>
```

Ricrea app e worker (`docker compose up -d --force-recreate ticket-dashboard
worker`). In `/admin/agenti` il footer mostra **"Provider
attivo: Hermes"** — le esecuzioni passano dall'agent di Hermes con la sua
memoria.

### 10.3 Produzione

- Hermes deve essere **sempre acceso** sul server (stessa macchina della
  app o host raggiungibile): in Docker usa
  `HERMES_BASE_URL=http://host.docker.internal:8642/v1` (il compose ha già
  `extra_hosts: host.docker.internal:host-gateway`).
- Se gira su altra macchina/rete: `API_SERVER_HOST` sulla rete giusta +
  firewall ristretto, idealmente dietro reverse proxy con TLS.
- **Sicurezza**: `API_SERVER_KEY` = segreto critico (l'API server esegue
  i tool dell'agent, terminal incluso). Mai esporla al browser, mai
  commitarla, ruotala se compromessa.
- In produzione il gateway va fatto partire come servizio/scheduled task
  (in locale per lo sviluppo basta lo script sopra).

### 10.4 Diagnostica

| Sintomo | Causa / Fix |
|---|---|
| Footer dice "OpenRouter" | manca `HERMES_BASE_URL` nel `.env` della app o app non riavviata |
| `Hermes non raggiungibile` | gateway non in esecuzione o porta errata → avvia lo script e ricontrolla `/health` |
| `HERMES_API_KEY presente ma...` mancante | aggiungi anche `HERMES_API_KEY` |
| `Invalid gateway API key` | `HERMES_API_KEY` diversa da `API_SERVER_KEY` di Hermes |
| Porta8642 non in ascolto | API server disattivo: `API_SERVER_ENABLED=true` + key lunga ≥16 char, poi riavvia il gateway |
| Esecuzioni molto costose in token | Hermes carica il suo system prompt (~15k token): normale, è il prezzo di memoria/tools |

---

## 11. Risoluzione problemi

| Sintomo | Causa / Fix |
|---|---|
| `failed to connect to the docker API at npipe` | Docker Desktop non avviato → aprirlo e riprovare |
| `env file .env not found` | manca `.env` → `Copy-Item .env.docker.example .env` |
| `/api/hooks/email` risponde 503 | manca `WEBHOOK_SECRET` in `.env` (o il container non è stato riavviato dopo l'aggiunta) |
| `/api/hooks/email` risponde 401 | `WEBHOOK_SECRET` diverso tra i due lati: deve essere lo stesso valore |
| Web `unhealthy` | `docker compose logs ticket-dashboard`; `curl /api/health?scope=web`; controllare Turso |
| Worker `unhealthy` | `docker compose logs worker`; healthcheck = battito > 120 s (loop fermo o crash) |
| Email ferme ma web ok | `/api/health`: se `worker.stato` non è `ok`, guardare i log del worker |
| Il job di deploy non parte | runner self-hosted non registrato/avviato → GitHub → Settings → Actions → Runners |
| Allegati non trovati dopo rebuild | verificare il volume `./uploads:/app/uploads` |
| Log IMAP/worker | `docker compose logs worker \| findstr IMAP` |
| Entra nel container | `docker exec -it ticket-dashboard sh` (web) o `ticket-worker` (worker) |
| Riavvio pulito | `docker compose restart ticket-dashboard worker` |
