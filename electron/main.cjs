const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');

const APP_ID = 'com.khamildesign.gesecole';
const GITHUB_OWNER = 'Khamil-design';
const GITHUB_REPO = 'GesEcole';
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

app.setAppUserModelId(APP_ID);

const distDir = path.join(__dirname, '..', 'dist');
const iconPath = path.join(__dirname, '..', 'assets', 'icon.ico');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

let mainWindow = null;
let staticServer = null;
let updateTimer = null;

/** Serve the built app on a loopback-only ephemeral port (fully offline, preserves /assets URLs). */
function startStaticServer() {
  return new Promise((resolve, reject) => {
    const root = path.resolve(distDir) + path.sep;
    const server = http.createServer((req, res) => {
      const reqUrl = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(distDir, reqUrl === '/' ? 'index.html' : reqUrl);
      if (!path.resolve(filePath).startsWith(root)) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        res.setHeader('Content-Type', MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function sendUpdateStatus(status, extra = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('gesecole:update-status', { status, ...extra });
  }
}

function setupAutoUpdater() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.setFeedURL({ provider: 'github', owner: GITHUB_OWNER, repo: GITHUB_REPO });

  autoUpdater.on('checking-for-update', () => sendUpdateStatus('checking'));
  autoUpdater.on('update-available', (info) => sendUpdateStatus('available', { version: info.version }));
  autoUpdater.on('update-not-available', () => sendUpdateStatus('up-to-date'));
  autoUpdater.on('download-progress', (progress) => {
    sendUpdateStatus('downloading', { percent: Math.round(progress.percent || 0) });
  });
  autoUpdater.on('update-downloaded', (info) => sendUpdateStatus('downloaded', { version: info.version }));
  autoUpdater.on('error', (err) => sendUpdateStatus('error', { message: err?.message || 'Erreur de mise à jour' }));

  const check = () => autoUpdater.checkForUpdates().catch((err) => {
    sendUpdateStatus('error', { message: err?.message || 'Impossible de vérifier les mises à jour' });
  });

  setTimeout(check, 4000);
  updateTimer = setInterval(check, CHECK_INTERVAL_MS);
}

async function createWindow() {
  staticServer = await startStaticServer();
  const { port } = staticServer.address();
  const appOrigin = `http://127.0.0.1:${port}/`;

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    show: false,
    backgroundColor: '#F6F7F9',
    title: 'GesEcole',
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(appOrigin)) {
      event.preventDefault();
      shell.openExternal(url).catch(() => {});
    }
  });

  await mainWindow.loadURL(appOrigin);
  mainWindow.on('closed', () => { mainWindow = null; });
}

ipcMain.handle('gesecole:app-version', () => app.getVersion());

ipcMain.handle('gesecole:check-update', async () => {
  if (!app.isPackaged) return null;
  try {
    const result = await autoUpdater.checkForUpdates();
    return { version: result?.updateInfo?.version ?? null };
  } catch (err) {
    sendUpdateStatus('error', { message: err?.message || 'Impossible de vérifier les mises à jour' });
    return null;
  }
});

ipcMain.handle('gesecole:install-update', () => {
  if (app.isPackaged) autoUpdater.quitAndInstall(false, true);
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady()
    .then(() => {
      Menu.setApplicationMenu(null);
      return createWindow();
    })
    .then(setupAutoUpdater)
    .catch((err) => {
      console.error('[GesEcole] Démarrage impossible :', err);
      app.quit();
    });
}

app.on('window-all-closed', () => {
  if (updateTimer) clearInterval(updateTimer);
  if (staticServer) staticServer.close();
  app.quit();
});
