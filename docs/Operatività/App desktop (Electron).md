---
title: App desktop (Electron)
aliases:
  - Client desktop
  - Electron
  - App Windows
tags:
  - operativita
  - desktop
verificato_al_commit: 8ba7d14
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
  minimizzata (`backgroundThrottling: false` e polling desktop dedicato).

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
- **Nessun auto-update**: per aggiornare si reinstalla la nuova versione sopra la
  vecchia; `config.json` e la sessione restano.
- L'installer non è firmato: SmartScreen a ogni nuova versione, finché non si
  acquista un certificato.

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
