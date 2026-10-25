const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('winamp', {
  openFiles: () => ipcRenderer.invoke('open-files'),
  openFolder: () => ipcRenderer.invoke('open-folder'),
  togglePlaylist: () => ipcRenderer.send('toggle-playlist'),
  toggleEq: () => ipcRenderer.send('toggle-eq'),
  closeApp: () => ipcRenderer.send('close-app'),
  minimizeApp: () => ipcRenderer.send('minimize-app'),
  playlistUpdate: (playlist) => ipcRenderer.send('playlist-update', playlist),
  playlistSelect: (index) => ipcRenderer.send('playlist-select', index),
  playlistAddFiles: () => ipcRenderer.send('playlist-add-files'),
  eqChange: (data) => ipcRenderer.send('eq-change', data),
  updateTrackInfo: (info) => ipcRenderer.send('update-track-info', info),
  onPlayTrack: (callback) => ipcRenderer.on('play-track', (_, index) => callback(index)),
  onAddFiles: (callback) => ipcRenderer.on('add-files-to-playlist', (_, files) => callback(files)),
  onEqUpdate: (callback) => ipcRenderer.on('eq-update', (_, data) => callback(data)),
  onPlaylistData: (callback) => ipcRenderer.on('playlist-data', (_, data) => callback(data)),
  onCurrentTrackInfo: (callback) => ipcRenderer.on('current-track-info', (_, info) => callback(info)),
  onPlaylistWindowClosed: (callback) => ipcRenderer.on('playlist-window-closed', () => callback()),
  onEqWindowClosed: (callback) => ipcRenderer.on('eq-window-closed', () => callback()),
  setZoom: (zoom) => ipcRenderer.send('set-zoom', zoom),
  getZoom: () => ipcRenderer.invoke('get-zoom'),
});
