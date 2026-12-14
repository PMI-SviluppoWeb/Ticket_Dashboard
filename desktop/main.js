const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  shell,
  ipcMain,
  session,
  Notification,
  nativeImage,
} = require("electron");
const fs = require("fs");
const path = require("path");
const { autoUpdater } = require("electron-updater");

// I timer della pagina (poll delle notifiche ogni 30 s) devono restare puntuali
// anche a finestra minimizzata, altrimenti badge e toast arriverebbero in
// ritardo. Questo switch disattiva SOLO il throttling dei timer: rendering,
// paint e animazioni restano sospesi quando la finestra non si vede (è
// `backgroundThrottling` sotto a farlo). Prima era quest'ultimo a essere
// disattivato, e teneva vivo il ciclo di disegno in background: era la causa
// del ~12% di CPU con l'app minimizzata.
app.commandLine.appendSwitch("disable-background-timer-throttling");

// URL di produzione. L'utente puo' cambiarlo da File > Cambia server… (o dalla
// pagina di errore) senza ricompilare: la configurazione vive in userData.
const DEFAULT_SERVER_URL = "http://192.168.0.29:3001";
const APP_ID = "it.pmisviluppoweb.ticketdashboard";

let mainWindow = null;
let settingsWindow = null;
let badgeIcon = null;
let unreadBadge = 0;
let ultimaNotifica = 0;

// Auto-update (solo app installata). Il feed è servito dall'app stessa, quindi
// segue il server configurato: nessun IP hardcoded.
const INTERVALLO_UPDATE_MS = 6 * 60 * 60 * 1000;
let controllaAggiornamenti = null;
let aggiornamentoInCorso = false;
let updateManuale = false;
let versioneProntaMostrata = null;

function configPath() {
  return path.join(app.getPath("userData"), "config.json");
}

function normalizzaServerUrl(valore) {
  try {
    const url = new URL(String(valore || "").trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    // Si tiene solo l'origine: il client apre sempre la radice dell'app.
    return url.origin;
  } catch {
    return null;
  }
}

function leggiConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), "utf8"));
    const serverUrl = normalizzaServerUrl(raw.serverUrl);
    if (serverUrl) return { serverUrl };
  } catch {
    // Config assente o illeggibile: si usa il default.
  }
  return { serverUrl: DEFAULT_SERVER_URL };
}

function scriviConfig(config) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(config, null, 2) + "\n", "utf8");
}

function stessaOrigine(url, base) {
  try {
    return new URL(url).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

// Il consenso Google (e in futuro Microsoft) deve poter navigare nella stessa
// finestra: il cookie di state vive nella sessione Electron, quindi aprirlo nel
// browser di sistema romperebbe il callback.
function urlAutenticazione(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === "accounts.google.com" ||
      host === "google.com" ||
      host.endsWith(".google.com") ||
      host === "login.microsoftonline.com" ||
      host === "login.live.com"
    );
  } catch {
    return false;
  }
}

function apriEsterno(url) {
  if (typeof url === "string" && /^https?:\/\//i.test(url)) {
    shell.openExternal(url);
  }
}

function immagineBadge() {
  if (!badgeIcon) {
    badgeIcon = nativeImage.createFromPath(path.join(__dirname, "build", "badge.png"));
  }
  return badgeIcon;
}

// Badge non lette: su Windows e' l'overlay sulla taskbar (pallino rosso), su
// macOS/Linux il badge nativo del launcher. Il conteggio vive anche fuori dalla
// finestra: se la finestra viene ricreata, `createMainWindow` lo riapplica.
function aggiornaBadge(valore) {
  const numero = Number.isFinite(Number(valore))
    ? Math.min(999, Math.max(0, Math.floor(Number(valore))))
    : 0;
  unreadBadge = numero;

  if (process.platform === "darwin" || process.platform === "linux") {
    app.setBadgeCount(numero);
  }
  if (process.platform !== "win32" || !mainWindow || mainWindow.isDestroyed()) return;

  if (numero > 0) {
    const icona = immagineBadge();
    if (!icona.isEmpty()) {
      mainWindow.setOverlayIcon(icona, `${numero} notifiche non lette`);
    }
  } else {
    mainWindow.setOverlayIcon(null, "");
  }
}

function mostraNotifica(payload) {
  if (!payload || typeof payload !== "object") return;

  // Se la finestra e' in primo piano l'utente vede gia' il badge in-app:
  // evitiamo il doppio avviso.
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()) return;

  // La pagina puo' essere compromessa: limite di frequenza e campi troncati.
  const adesso = Date.now();
  if (adesso - ultimaNotifica < 2000) return;
  ultimaNotifica = adesso;

  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.flashFrame(true);
  if (!Notification.isSupported()) return;

  const titolo = String(payload.titolo || "Ticket Dashboard").slice(0, 120);
  const messaggio = String(payload.messaggio || "").slice(0, 300);
  const ticketId = typeof payload.ticketId === "string" ? payload.ticketId : null;

  const notifica = new Notification({
    title: titolo,
    body: messaggio,
    icon: path.join(__dirname, "build", "icon.png"),
  });

  notifica.on("click", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (ticketId) {
      mainWindow.loadURL(
        `${leggiConfig().serverUrl}/tickets/${encodeURIComponent(ticketId)}`
      );
    }
  });

  notifica.show();
}

function createMainWindow() {
  const { serverUrl } = leggiConfig();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: "Ticket Dashboard",
    backgroundColor: "#f4f6fb",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Il client non ha campi di testo di sistema: lo spellchecker è peso
      // inutile (dizionari in memoria + lavoro a ogni parola).
      spellcheck: false,
      // Default di Chromium: a finestra minimizzata/occulta animazioni e paint
      // si fermano (CPU ~0) e la Page Visibility API torna a dire la verità,
      // così `usePolling` ferma i poll che non sono da background. I timer
      // delle notifiche restano puntuali grazie allo switch impostato sopra.
      backgroundThrottling: true,
    },
  });

  mainWindow.loadURL(serverUrl);
  aggiornaBadge(unreadBadge);

  // target="_blank" interni restano nella stessa finestra; i popup di consenso
  // OAuth restano in Electron (condividono la sessione e il cookie di state);
  // gli altri link esterni si aprono nel browser di sistema. L'URL base si
  // rilegge ogni volta: l'utente puo' cambiare server a runtime.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (stessaOrigine(url, leggiConfig().serverUrl)) {
      mainWindow.loadURL(url);
      return { action: "deny" };
    }
    if (urlAutenticazione(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          parent: mainWindow,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    apriEsterno(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (stessaOrigine(url, leggiConfig().serverUrl) || urlAutenticazione(url)) return;
    event.preventDefault();
    apriEsterno(url);
  });

  // Server spento o fuori rete: invece della pagina bianca di Chromium si
  // mostra una pagina locale con "Riprova" e "Cambia server".
  mainWindow.webContents.on(
    "did-fail-load",
    (_event, codice, _descrizione, url, isMainFrame) => {
      if (!isMainFrame || codice === -3) return;
      if (!url || url.startsWith("file://")) return;
      mainWindow.loadFile(path.join(__dirname, "error.html"));
    }
  );

  mainWindow.on("focus", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.flashFrame(false);
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function apriImpostazioni() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 480,
    height: 300,
    resizable: false,
    minimizable: false,
    maximizable: false,
    title: "Server Ticket Dashboard",
    parent: mainWindow || undefined,
    modal: Boolean(mainWindow),
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  settingsWindow.setMenu(null);
  settingsWindow.loadFile(path.join(__dirname, "settings.html"));
  settingsWindow.on("closed", () => {
    settingsWindow = null;
  });
}

function mostraInformazioni() {
  const { serverUrl } = leggiConfig();
  const opzioni = {
    type: "info",
    title: "Ticket Dashboard",
    message: `Ticket Dashboard desktop ${app.getVersion()}`,
    detail: `Server: ${serverUrl}\nConfigurazione: ${configPath()}`,
    buttons: ["OK"],
  };
  if (mainWindow) dialog.showMessageBox(mainWindow, opzioni);
  else dialog.showMessageBox(opzioni);
}

function feedAggiornamenti() {
  return `${leggiConfig().serverUrl}/api/desktop/updates`;
}

function aggiornaFeed() {
  if (!app.isPackaged) return;
  try {
    autoUpdater.setFeedURL({ provider: "generic", url: feedAggiornamenti() });
  } catch (err) {
    console.error("[update] feed non valido:", err?.message ?? err);
  }
}

function messaggioUpdate(tipo, titolo, testo, dettaglio) {
  const opzioni = {
    type: tipo,
    title: titolo,
    message: testo,
    detail: dettaglio,
    buttons: ["OK"],
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    dialog.showMessageBox(mainWindow, opzioni);
  } else {
    dialog.showMessageBox(opzioni);
  }
}

// Configura electron-updater: controllo all'avvio, ogni 6 ore e dal menu.
// In sviluppo (non packaged) non fa nulla.
function configuraAggiornamenti() {
  if (!app.isPackaged) {
    controllaAggiornamenti = () => {};
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  aggiornaFeed();

  autoUpdater.on("update-available", (info) => {
    console.log(`[update] disponibile ${info?.version ?? "?"}`);
  });

  autoUpdater.on("update-not-available", () => {
    aggiornamentoInCorso = false;
    if (updateManuale) {
      updateManuale = false;
      messaggioUpdate(
        "info",
        "Aggiornamenti",
        "Nessun aggiornamento disponibile.",
        `Versione installata: ${app.getVersion()}`
      );
    }
  });

  autoUpdater.on("error", (err) => {
    aggiornamentoInCorso = false;
    console.error("[update] errore:", err?.message ?? err);
    if (updateManuale) {
      updateManuale = false;
      messaggioUpdate(
        "warning",
        "Aggiornamenti",
        "Impossibile verificare gli aggiornamenti.",
        String(err?.message ?? err)
      );
    }
  });

  autoUpdater.on("update-downloaded", (info) => {
    aggiornamentoInCorso = false;
    updateManuale = false;
    if (!mainWindow || mainWindow.isDestroyed()) return;

    // Non ripetere il dialog per la stessa versione se l'utente ha rimandato.
    if (versioneProntaMostrata === info?.version) return;
    versioneProntaMostrata = info?.version ?? "?";

    dialog
      .showMessageBox(mainWindow, {
        type: "info",
        title: "Aggiornamento pronto",
        message: `È disponibile la versione ${info?.version ?? "nuova"} di Ticket Dashboard.`,
        detail:
          "Riavvia ora per installarla. Se scegli Più tardi, verrà installata alla chiusura dell'app.",
        buttons: ["Riavvia ora", "Più tardi"],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      })
      .then(({ response }) => {
        if (response === 0) {
          setImmediate(() => autoUpdater.quitAndInstall());
        }
      })
      .catch(() => {
        /* dialog chiuso: si installa alla chiusura */
      });
  });

  controllaAggiornamenti = (manuale = false) => {
    if (aggiornamentoInCorso) return;
    aggiornamentoInCorso = true;
    updateManuale = Boolean(manuale);
    // Il server può essere cambiato a runtime: il feed va riallineato.
    aggiornaFeed();
    autoUpdater.checkForUpdates().catch((err) => {
      aggiornamentoInCorso = false;
      updateManuale = false;
      console.error("[update] check fallito:", err?.message ?? err);
    });
  };

  setTimeout(() => controllaAggiornamenti(false), 10_000);
  setInterval(() => controllaAggiornamenti(false), INTERVALLO_UPDATE_MS);
}

function creaMenu() {
  const template = [
    {
      label: "File",
      submenu: [
        { label: "Cambia server…", click: () => apriImpostazioni() },
        { type: "separator" },
        { role: "quit", label: "Esci" },
      ],
    },
    {
      label: "Vista",
      submenu: [
        { role: "reload", label: "Ricarica" },
        { role: "forceReload", label: "Ricarica forzata" },
        { type: "separator" },
        { role: "resetZoom", label: "Zoom normale" },
        { role: "zoomIn", label: "Aumenta zoom" },
        { role: "zoomOut", label: "Riduci zoom" },
        { type: "separator" },
        { role: "togglefullscreen", label: "Schermo intero" },
      ],
    },
    {
      label: "Aiuto",
      submenu: [
        {
          label: "Apri nel browser",
          click: () => apriEsterno(leggiConfig().serverUrl),
        },
        ...(app.isPackaged
          ? [
              {
                label: "Verifica aggiornamenti",
                click: () => controllaAggiornamenti?.(true),
              },
            ]
          : []),
        { label: "Informazioni", click: () => mostraInformazioni() },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle("config:get", () => leggiConfig());

ipcMain.handle("config:set-server", (_event, valore) => {
  const serverUrl = normalizzaServerUrl(valore);
  if (!serverUrl) {
    return {
      ok: false,
      error: "Indirizzo non valido. Esempio: http://192.168.0.29:3001",
    };
  }

  scriviConfig({ ...leggiConfig(), serverUrl });
  aggiornaFeed();

  if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.close();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(serverUrl);

  return { ok: true, serverUrl };
});

ipcMain.handle("app:retry", () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.loadURL(leggiConfig().serverUrl);
  }
});

ipcMain.handle("app:open-settings", () => apriImpostazioni());
ipcMain.handle("app:open-external", (_event, url) => apriEsterno(url));

ipcMain.on("app:notify", (_event, payload) => mostraNotifica(payload));
ipcMain.on("app:badge", (_event, count) => aggiornaBadge(count));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId(APP_ID);

    // Alcuni provider rifiutano l'user agent con i marcatori Electron/app
    // (pagina "disallowed_useragent"): si presenta come Chrome standard, anche
    // nei popup OAuth (session default condivisa).
    const userAgent = session.defaultSession
      .getUserAgent()
      .replace(/\sElectron\/[^\s]+/g, "")
      .replace(/\sTicket Dashboard\/[^\s]+/g, "");
    session.defaultSession.setUserAgent(userAgent);
    app.userAgentFallback = userAgent;
    session.defaultSession.setSpellCheckerEnabled(false);

    if (!fs.existsSync(configPath())) {
      scriviConfig(leggiConfig());
    }

    creaMenu();
    createMainWindow();
    configuraAggiornamenti();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
