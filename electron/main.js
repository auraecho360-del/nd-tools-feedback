const { app, BrowserWindow, shell } = require("electron");

const DASHBOARD_URL = "https://nd-tools-feedback.auraecho360.workers.dev/admin.html";
const ALLOWED_ORIGIN = "https://nd-tools-feedback.auraecho360.workers.dev";

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 620,
    title: "ND TOOLS Admin",
    autoHideMenuBar: true,
    backgroundColor: "#080d1c",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      devTools: false
    }
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") && !url.startsWith(ALLOWED_ORIGIN)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  window.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(ALLOWED_ORIGIN)) event.preventDefault();
  });

  window.loadURL(DASHBOARD_URL);
}

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
