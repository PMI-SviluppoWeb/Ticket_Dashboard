const { app, BrowserWindow, Menu, dialog, shell, ipcMain, session } = require("electron");
const fs = require("fs");
const path = require("path");

// URL di produzione. L'utente puo' cambiarlo da File > Cambia server… (o dalla
// pagina di errore) senza ricompilare: la configurazione vive in userData.
const DEFAULT_SERVER_URL = "http://192.168.0.29:3001";
const APP_ID = "it.pmisviluppoweb.ticketdashboard";

let mainWindow = null;
let settingsWindow = null;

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
    },
  });

  mainWindow.loadURL(serverUrl);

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

    if (!fs.existsSync(configPath())) {
      scriviConfig(leggiConfig());
    }

    creaMenu();
    createMainWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
