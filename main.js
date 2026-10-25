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

ipcMain.on('playlist-update', (event, playlist) => {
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
