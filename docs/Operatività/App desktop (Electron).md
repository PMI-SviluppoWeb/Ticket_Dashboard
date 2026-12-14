---
title: App desktop (Electron)
aliases:
  - Client desktop
  - Electron
  - App Windows
tags:
  - operativita
  - desktop
verificato_al_commit: c0186f3
created: 2026-12-07
---

# App desktop (Electron)

Client **Windows 10/11 x64** che apre Ticket Dashboard in una finestra dedicata.
Non è una copia locale dell'app: è una finestra Chromium che carica il server
aziendale. Senza rete (o con server spento) non funziona.

- URL predefinito: **`http://192.168.0.29:3001`**
- Il server è in **HTTP** (niente TLS): il traffico è in chiaro sulla LAN, come
  oggi nel browser. Non usare l'app fuori dalla rete aziendale.
- La sessione è separata da quella del browser: il login va fatto una volta
  nell'app (i cookie restano in `%APPDATA%`).

## Installazione

Installer NSIS per-utente, senza privilegi di amministratore:

```powershell
cd desktop
npm install
npm run dist
# → desktop\dist\Ticket-Dashboard-Setup-<versione>.exe
```

In alternativa, l'installer si scarica dall'artefatto del workflow
`.github/workflows/desktop.yml` (manuale) o dalla Release creata con un tag
`desktop-v*`.

> [!warning] Installer non firmato
> Windows SmartScreen mostra "Windows ha protetto il PC": scegliere
> **Ulteriori informazioni → Esegui comunque**. Per uso interno è accettabile;
> un certificato di firma del codice è opzionale.

## Download dall'app web

Gli operatori autenticati possono scaricare l'ultima release senza passare da
GitHub:

- Voce **App desktop** (icona download) nella barra laterale, oppure nel menu
  **Altro** da mobile, apre `/app-desktop`.
- La pagina legge `desktop-updates/latest.yml` e mostra versione, data,
  dimensione e il pulsante **Scarica installer**, che punta a
  `/api/desktop/updates/<file>`.
- Se `latest.yml` o l'installer non sono presenti, la pagina mostra
  "Nessuna release disponibile".

## Configurazione del server

- **File → Cambia server…** apre la finestra con l'indirizzo.
- Il valore è salvato in
  `%APPDATA%\Ticket Dashboard\config.json`; può essere modificato anche a mano.
- Se il server non è raggiungibile, l'app mostra una pagina locale con
  **Riprova** e **Cambia server**.
- Si salva solo l'origine (schema + host + porta): l'app apre sempre la radice.

## Comportamento

- Link interni restano nella finestra; quelli esterni si aprono nel browser di
  sistema.
- I popup di consenso **Google OAuth** restano in Electron (condividono la
  sessione e il cookie di state del flusso).
- L'user agent è presentato come **Chrome standard** (senza marcatori Electron),
  anche nei popup OAuth, per ridurre i blocchi dei provider.
- Download, upload di allegati e stampa funzionano come nel browser.
- Una sola istanza: un secondo avvio riporta in primo piano la finestra aperta.
- Nessuna modalità offline e nessuna cache dei dati.

## Prestazioni (CPU in background)

Il client deve restare leggero anche mentre lo si usa per altro. Regole attuali:

- `backgroundThrottling` è **attivo** (default Chromium): a finestra minimizzata
  animazioni e paint si fermano, la CPU scende a ~0 e la Page Visibility API
  torna a dire la verità, così `usePolling` ferma i poll non necessari.
  In precedenza era disattivato e teneva vivo il ciclo di disegno in background
  (misurati ~12% di CPU a finestra minimizzata).
- I timer delle notifiche restano puntuali grazie allo switch Chromium
  `disable-background-timer-throttling` (disattiva **solo** il throttling dei
  timer, non il rendering): il poll da 30 s continua a finestra minimizzata.
- Le animazioni ambientali (i blob dell'aurora) si mettono in pausa quando la
  pagina è nascosta o la finestra non è a fuoco (`app-motion-paused`), e i
  keyframe animano solo `transform` senza `scale`: niente rigenerazione della
  sfocatura a ogni frame, che con le card in `backdrop-filter` sarebbe costosa.
- Lo spellchecker di Chromium è disabilitato: il client non ha campi di testo
  di sistema e i dizionari sono peso inutile.

Queste correzioni sono nella shell **1.0.3+** (prima `backgroundThrottling` era
disattivato). I client con la 1.0.2 ricevono la 1.0.3 dall'auto-update, oppure
reinstallano l'installer.

## Aggiornamenti automatici

Dalla versione **1.0.2** il client controlla e installa da solo le nuove
versioni della shell Electron. Le modifiche **web** (ticket, email, tracking,
escalation, clienti) non richiedono un installer: arrivano subito col deploy
del server, perché l'app carica il server.

- Feed: `${serverUrl}/api/desktop/updates` (segue **File → Cambia server**).
- Controllo all'avvio e ogni **6 ore**; download in background.
- A fine download: dialog **“Riavvia ora” / “Più tardi”**. “Più tardi” installa
  alla chiusura dell'app.
- Menu **Aiuto → Verifica aggiornamenti** per un controllo immediato.
- Solo app **installata** (NSIS): nella build `win-unpacked`/dev non si attiva.

### Come si pubblica una nuova versione

1. Modifica `desktop/`, poi bump `version` in `desktop/package.json`
   (es. `1.0.2` → `1.0.3`).
2. Commit + push su `main`.
3. Tag e push:
   ```bash
   git tag desktop-v1.0.3
   git push origin desktop-v1.0.3
   ```
4. Il workflow **Desktop Windows** compila installer + `latest.yml` + blockmap.
   Il job `publish-feed` (runner self-hosted) copia i file in
   `desktop-updates/`, montata nel container web.
5. La route `/api/desktop/updates` li serve subito: nessun redeploy necessario.
6. I client aggiornano entro 6 ore (o subito da **Aiuto → Verifica aggiornamenti**).

> [!warning] Prima installazione
> I PC con la 1.0.1 devono installare **una volta** la 1.0.2 (prima versione
> con auto-update). Dalla 1.0.2 in poi gli aggiornamenti sono automatici.

## Notifiche desktop

La campanella in alto a destra è la stessa dell'app web: pannello e badge
funzionano anche nel client desktop.

Con l'app aperta (anche minimizzata):

- una notifica nuova produce un **toast di Windows** se la finestra non è in
  primo piano;
- la taskbar mostra un **pallino rosso** (overlay) e lampeggia finché non si
  torna sull'app; il tooltip riporta il numero di notifiche non lette;
- click sul toast → apre direttamente il ticket;
- la campanella interroga il server ogni **30 s** e continua anche a finestra
  minimizzata: il rendering è sospeso (`backgroundThrottling` attivo), ma i
  timer restano puntuali grazie a `disable-background-timer-throttling`.

> [!warning] Solo ad app aperta
> Ad app **chiusa** non arriva nulla: non c'è un processo in background. Per
> ricevere le notifiche a client chiuso servirebbe una modalità tray/background
> (non implementata). I toast richiedono l'app installata con la scorciatoia nel
> menu Start; dalla build `win-unpacked` di sviluppo possono non comparire.

## Sicurezza

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Preload minimale: espone solo `getConfig`, `setServerUrl`, `retry`,
  `openSettings`, `openExternal`, `notify`, `setBadge`.
- Navigazione consentita solo verso l'origine del server e i domini di
  autenticazione (Google/Microsoft); tutto il resto va nel browser.
- Nessun accesso a file locali o a Node dalla pagina web.

## Limiti noti

- **HTTP in chiaro**: chi è sulla stessa rete può sniffare. Se serve, si aggiunge
  TLS sul server senza modificare l'app.
- **OAuth Google**: alcuni provider bloccano il consenso dentro client embedded.
  In quel caso il collegamento Gmail va fatto dal browser; l'app desktop resta
  utilizzabile per tutto il resto.
- **Auto-update solo dalla 1.0.2**: la prima versione con il meccanismo va
  installata a mano; poi il client si aggiorna da solo dal feed interno.
- L'installer non è firmato: auto-update interno di solito evita SmartScreen,
  ma resta consigliato un certificato di firma del codice.
- Il feed espone solo installer e `latest.yml` (nessun dato applicativo); resta
  raggiungibile sulla LAN come l'app.

## Verifica

Smoke test usato in sviluppo (senza guardare lo schermo):

```powershell
& "desktop\dist\win-unpacked\Ticket Dashboard.exe" --remote-debugging-port=9222
# in un altro terminale:
Invoke-RestMethod http://127.0.0.1:9222/json
```

Il target deve essere `http://192.168.0.29:3001/...` (login, oppure dashboard se
la sessione è già attiva). Poi: login, apertura ticket, upload allegato, stampa
rapportino.

Per le notifiche: lascia la finestra in secondo piano (o minimizzata) e attendi
una notifica nuova (max 30 s). Deve comparire il toast di Windows e il pallino
sulla taskbar; il click sul toast apre il ticket.

## Collegamenti

- [[Operatività/Deploy Docker|Deploy Docker]]
- [[Architettura/Sicurezza e segreti|Sicurezza e segreti]]
- [[Operatività/Troubleshooting|Troubleshooting]]
