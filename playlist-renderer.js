// ============================================
// PLAYLIST RENDERER
// ============================================

(function () {
  'use strict';

  let tracks = [];
  let selectedIndex = -1;
  const content = document.getElementById('playlist-content');
  const plInfo = document.getElementById('pl-info');
  const plClose = document.getElementById('pl-close');
  const plAdd = document.getElementById('pl-add');
  const plRem = document.getElementById('pl-rem');
  const plClear = document.getElementById('pl-clear');
  const plSave = document.getElementById('pl-save');
  const plLoad = document.getElementById('pl-load');

  function flashInfo(msg) {
    plInfo.textContent = msg;
    setTimeout(() => renderPlaylist(), 2000);
  }

  async function savePlaylist() {
    if (tracks.length === 0) return flashInfo('Nothing to save');
    const res = await window.winamp.savePlaylist(tracks.map((t) => t.path));
    if (res && res.ok) flashInfo(`Saved ${res.count} tracks`);
    else if (res && res.error) flashInfo(res.error);
  }

  async function loadPlaylist() {
    const res = await window.winamp.loadPlaylist();
    if (res && res.ok) {
      selectedIndex = -1;
      flashInfo(res.missing ? `Loaded ${res.count}, ${res.missing} missing` : `Loaded ${res.count} tracks`);
    }
  }

  plSave.addEventListener('click', savePlaylist);
  plLoad.addEventListener('click', loadPlaylist);

  function renderPlaylist() {
    content.innerHTML = '';
    if (tracks.length === 0) {
      content.innerHTML = '<div style="padding: 20px; text-align: center; color: #555; font-size: 9px;">No tracks loaded.<br>Use the main window to open files.</div>';
      plInfo.textContent = '0 tracks';
      return;
    }

    tracks.forEach((track, i) => {
      const item = document.createElement('div');
      item.className = 'playlist-item' + (track.active ? ' active' : '');
      if (i === selectedIndex) item.style.background = '#2a2a4a';

      const num = document.createElement('span');
      num.className = 'track-number';
      num.textContent = `${i + 1}.`;

      const name = document.createTextNode(` ${track.name}`);

      item.appendChild(num);
      item.appendChild(name);

      item.addEventListener('click', () => {
        selectedIndex = i;
        renderPlaylist();
      });

      item.addEventListener('dblclick', () => {
        window.winamp.playlistSelect(i);
      });

      content.appendChild(item);
    });

    plInfo.textContent = `${tracks.length} track${tracks.length !== 1 ? 's' : ''}`;
  }

  // Receive playlist data from main window
  window.winamp.onPlaylistData((data) => {
    tracks = data;
    renderPlaylist();

    // Auto-scroll to active track
    const activeEl = content.querySelector('.playlist-item.active');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });

  // Current track info
  window.winamp.onCurrentTrackInfo((info) => {
    // Highlight current track
    const items = content.querySelectorAll('.playlist-item');
    items.forEach((item, i) => {
      item.classList.toggle('active', i === info.index);
    });
  });

  // Buttons
  plClose.addEventListener('click', () => {
    window.close();
  });

  plAdd.addEventListener('click', () => {
    window.winamp.playlistAddFiles();
  });

  plRem.addEventListener('click', () => {
    if (selectedIndex >= 0 && selectedIndex < tracks.length) {
      // Send remove request to main (simplified: just remove from local & re-render)
      tracks.splice(selectedIndex, 1);
      if (selectedIndex >= tracks.length) selectedIndex = tracks.length - 1;
      renderPlaylist();
      window.winamp.playlistSet(tracks.map((t) => t.path));
    }
  });

  plClear.addEventListener('click', () => {
    tracks = [];
    selectedIndex = -1;
    renderPlaylist();
    window.winamp.playlistSet([]);
  });

  // Drag & Drop on playlist
  document.body.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  document.body.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();

    const files = [];
    const audioExts = ['.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a', '.wma', '.opus', '.webm'];
    for (const file of e.dataTransfer.files) {
      const ext = '.' + file.name.split('.').pop().toLowerCase();
      if (audioExts.includes(ext)) {
        files.push(file.path);
      }
    }

    if (files.length > 0) {
      // Send to main window to add
      window.winamp.playlistAddPaths(files);
    }
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey) {
      if (e.key === 's') { e.preventDefault(); savePlaylist(); return; }
      if (e.key === 'o') { e.preventDefault(); loadPlaylist(); return; }
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (selectedIndex < tracks.length - 1) {
          selectedIndex++;
          renderPlaylist();
        }
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (selectedIndex > 0) {
          selectedIndex--;
          renderPlaylist();
        }
        break;
      case 'Enter':
        if (selectedIndex >= 0) {
          window.winamp.playlistSelect(selectedIndex);
        }
        break;
      case 'Delete':
      case 'Backspace':
        if (selectedIndex >= 0) {
          plRem.click();
        }
        break;
    }
  });

  renderPlaylist();
})();
