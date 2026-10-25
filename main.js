const { app, BrowserWindow, ipcMain, dialog, Menu, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;
let playlistWindow;
let eqWindow;

const BASE_WIDTH = 275;
let BASE_HEIGHT = 170;
const PLAYLIST_BASE_HEIGHT = 232;
const EQ_BASE_HEIGHT = 116;
let currentZoom = 1;

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 275,
    height: 170,
    resizable: false,
    frame: false,
    transparent: true,
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    icon: path.join(__dirname, 'assets', 'icon.png'),
  });

  mainWindow.loadFile('index.html');
  mainWindow.setAlwaysOnTop(false);

  mainWindow.webContents.on('did-finish-load', () => {
    // Auto-fit window to actual content height
    mainWindow.webContents.executeJavaScript(
      'document.getElementById("winamp-main").getBoundingClientRect().height'
    ).then((contentHeight) => {
      const h = Math.ceil(contentHeight);
      BASE_HEIGHT = h;
      mainWindow.setResizable(true);
      mainWindow.setSize(Math.round(BASE_WIDTH * currentZoom), Math.round(h * currentZoom));
      mainWindow.setResizable(false);
      if (currentZoom !== 1) {
        mainWindow.webContents.setZoomFactor(currentZoom);
      }
    });
  });

  mainWindow.on('closed', () => {
    if (playlistWindow && !playlistWindow.isDestroyed()) playlistWindow.close();
    if (eqWindow && !eqWindow.isDestroyed()) eqWindow.close();
    mainWindow = null;
  });
}

function createPlaylistWindow() {
  if (playlistWindow && !playlistWindow.isDestroyed()) {
    playlistWindow.focus();
    return;
  }

  const mainBounds = mainWindow.getBounds();

  playlistWindow = new BrowserWindow({
    width: Math.round(BASE_WIDTH * currentZoom),
    height: Math.round(PLAYLIST_BASE_HEIGHT * currentZoom),
    x: mainBounds.x,
    y: mainBounds.y + mainBounds.height,
    resizable: true,
    frame: false,
    transparent: true,
    hasShadow: true,
    minWidth: Math.round(BASE_WIDTH * currentZoom),
    minHeight: Math.round(116 * currentZoom),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  playlistWindow.loadFile('playlist.html');

  playlistWindow.webContents.on('did-finish-load', () => {
    if (currentZoom !== 1) {
      playlistWindow.setMinimumSize(Math.round(BASE_WIDTH * currentZoom), Math.round(116 * currentZoom));
      playlistWindow.webContents.setZoomFactor(currentZoom);
    }
  });

  playlistWindow.on('closed', () => {
    playlistWindow = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('playlist-window-closed');
    }
  });
}

function createEqWindow() {
  if (eqWindow && !eqWindow.isDestroyed()) {
    eqWindow.focus();
    return;
  }

  const mainBounds = mainWindow.getBounds();

  eqWindow = new BrowserWindow({
    width: Math.round(BASE_WIDTH * currentZoom),
    height: Math.round(EQ_BASE_HEIGHT * currentZoom),
    x: mainBounds.x,
    y: mainBounds.y + mainBounds.height + (playlistWindow ? 0 : 0),
    resizable: false,
    frame: false,
    transparent: true,
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  eqWindow.loadFile('equalizer.html');

  eqWindow.webContents.on('did-finish-load', () => {
    if (currentZoom !== 1) {
      eqWindow.setResizable(true);
      eqWindow.setSize(Math.round(BASE_WIDTH * currentZoom), Math.round(EQ_BASE_HEIGHT * currentZoom));
      eqWindow.setResizable(false);
      eqWindow.webContents.setZoomFactor(currentZoom);
    }
  });

  eqWindow.on('closed', () => {
    eqWindow = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('eq-window-closed');
    }
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createMainWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});

// IPC handlers
ipcMain.handle('open-files', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Audio Files', extensions: ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'wma', 'opus', 'webm'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  return result.filePaths;
});

ipcMain.handle('open-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
  });
  if (result.filePaths.length === 0) return [];

  const folderPath = result.filePaths[0];
  const audioExtensions = ['.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a', '.wma', '.opus', '.webm'];
  const files = [];

  function scanDir(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanDir(fullPath);
      } else if (audioExtensions.includes(path.extname(entry.name).toLowerCase())) {
        files.push(fullPath);
      }
    }
  }

  scanDir(folderPath);
  return files.sort();
});

ipcMain.on('toggle-playlist', () => {
  if (playlistWindow && !playlistWindow.isDestroyed()) {
    playlistWindow.close();
  } else {
    createPlaylistWindow();
  }
});

ipcMain.on('toggle-eq', () => {
  if (eqWindow && !eqWindow.isDestroyed()) {
    eqWindow.close();
  } else {
    createEqWindow();
  }
});

// ---- Playlist persistence (save/load .m3u, remember last playlist) ----
const AUDIO_EXTS = ['.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a', '.wma', '.opus', '.webm'];
const lastPlaylistFile = () => path.join(app.getPath('userData'), 'last-playlist.json');
let lastPlaylistData = [];

function persistLastPlaylist(paths) {
  try {
    fs.writeFileSync(lastPlaylistFile(), JSON.stringify({ paths }, null, 2));
  } catch (err) {
    console.error('Could not persist playlist:', err);
  }
}

function buildM3U(paths) {
  const lines = ['#EXTM3U'];
  for (const p of paths) {
    lines.push(`#EXTINF:-1,${path.basename(p, path.extname(p))}`);
    lines.push(p);
  }
  return lines.join('\n') + '\n';
}

function resolveEntry(entry, baseDir) {
  let e = entry.trim();
  if (!e) return null;
  if (e.startsWith('file://')) {
    try { e = decodeURIComponent(new URL(e).pathname); } catch { return null; }
  }
  return path.isAbsolute(e) ? e : path.resolve(baseDir, e);
}

function parsePlaylistFile(filePath) {
  const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const baseDir = path.dirname(filePath);
  const out = [];
  const isPls = path.extname(filePath).toLowerCase() === '.pls';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let entry = null;
    if (isPls) {
      const m = line.match(/^File\d+=(.*)$/i);
      if (m) entry = m[1];
    } else if (!line.startsWith('#')) {
      entry = line;
    }
    if (entry === null) continue;
    const resolved = resolveEntry(entry, baseDir);
    if (resolved) out.push(resolved);
  }
  return out;
}

ipcMain.handle('playlist-save', async (event, paths) => {
  const list = Array.isArray(paths) && paths.length ? paths : lastPlaylistData;
  if (!list.length) return { ok: false, error: 'Playlist is empty' };
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  const result = await dialog.showSaveDialog(win, {
    title: 'Save Playlist',
    defaultPath: path.join(app.getPath('music'), 'playlist.m3u'),
    filters: [{ name: 'M3U Playlist', extensions: ['m3u', 'm3u8'] }],
  });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  fs.writeFileSync(result.filePath, buildM3U(list), 'utf8');
  return { ok: true, filePath: result.filePath, count: list.length };
});

ipcMain.handle('playlist-load', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  const result = await dialog.showOpenDialog(win, {
    title: 'Load Playlist',
    properties: ['openFile'],
    filters: [{ name: 'Playlists', extensions: ['m3u', 'm3u8', 'pls'] }],
  });
  if (result.canceled || result.filePaths.length === 0) return { ok: false, canceled: true };
  const all = parsePlaylistFile(result.filePaths[0]);
  const files = all.filter((f) => fs.existsSync(f));
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('load-playlist', files);
  }
  return { ok: true, count: files.length, missing: all.length - files.length };
});

ipcMain.handle('get-last-playlist', () => {
  try {
    const { paths } = JSON.parse(fs.readFileSync(lastPlaylistFile(), 'utf8'));
    return (paths || []).filter((f) => fs.existsSync(f));
  } catch {
    return [];
  }
});

// Playlist window edits (remove / clear) and drops go back to the main window,
// which owns the real playlist.
ipcMain.on('playlist-set', (event, paths) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('set-playlist', paths);
  }
});

ipcMain.on('playlist-add-paths', (event, paths) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('add-files-to-playlist', paths);
  }
});

ipcMain.on('playlist-update', (event, playlist) => {
  lastPlaylistData = playlist.map((t) => t.path);
  persistLastPlaylist(lastPlaylistData);
  if (playlistWindow && !playlistWindow.isDestroyed()) {
    playlistWindow.webContents.send('playlist-data', playlist);
  }
});

ipcMain.on('playlist-select', (event, index) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('play-track', index);
  }
});

ipcMain.on('playlist-add-files', async () => {
  const result = await dialog.showOpenDialog(playlistWindow || mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Audio Files', extensions: ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'wma', 'opus', 'webm'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('add-files-to-playlist', result.filePaths);
  }
});

ipcMain.on('eq-change', (event, data) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('eq-update', data);
  }
});

ipcMain.on('set-zoom', (event, zoom) => {
  currentZoom = zoom;

  // Resize and apply zoom to main window
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setResizable(true);
    mainWindow.setSize(Math.round(BASE_WIDTH * zoom), Math.round(BASE_HEIGHT * zoom));
    mainWindow.setResizable(false);
    mainWindow.webContents.setZoomFactor(zoom);
  }

  // Resize and apply zoom to playlist window
  if (playlistWindow && !playlistWindow.isDestroyed()) {
    const mainBounds = mainWindow.getBounds();
    playlistWindow.setMinimumSize(Math.round(BASE_WIDTH * zoom), Math.round(116 * zoom));
    playlistWindow.setBounds({
      x: mainBounds.x,
      y: mainBounds.y + mainBounds.height,
      width: Math.round(BASE_WIDTH * zoom),
      height: Math.round(PLAYLIST_BASE_HEIGHT * zoom),
    });
    playlistWindow.webContents.setZoomFactor(zoom);
  }

  // Resize and apply zoom to EQ window
  if (eqWindow && !eqWindow.isDestroyed()) {
    const mainBounds = mainWindow.getBounds();
    const plHeight = (playlistWindow && !playlistWindow.isDestroyed()) ? playlistWindow.getBounds().height : 0;
    eqWindow.setResizable(true);
    eqWindow.setSize(Math.round(BASE_WIDTH * zoom), Math.round(EQ_BASE_HEIGHT * zoom));
    eqWindow.setResizable(false);
    eqWindow.setPosition(mainBounds.x, mainBounds.y + mainBounds.height + plHeight);
    eqWindow.webContents.setZoomFactor(zoom);
  }
});

ipcMain.handle('get-zoom', () => {
  return currentZoom;
});

ipcMain.on('close-app', () => {
  app.quit();
});

ipcMain.on('minimize-app', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('update-track-info', (event, info) => {
  if (playlistWindow && !playlistWindow.isDestroyed()) {
    playlistWindow.webContents.send('current-track-info', info);
  }
});
