// ============================================
// WINAMP RENDERER - Audio Engine & UI
// ============================================

(function () {
  'use strict';

  // ---- Audio Engine ----
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const audio = new Audio();
  audio.crossOrigin = 'anonymous';

  const sourceNode = audioCtx.createMediaElementSource(audio);
  const gainNode = audioCtx.createGain();
  const pannerNode = audioCtx.createStereoPanner();
  const analyser = audioCtx.createAnalyser();

  // EQ bands
  const eqFreqs = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
  const eqFilters = eqFreqs.map((freq, i) => {
    const filter = audioCtx.createBiquadFilter();
    filter.type = i === 0 ? 'lowshelf' : i === eqFreqs.length - 1 ? 'highshelf' : 'peaking';
    filter.frequency.value = freq;
    filter.gain.value = 0;
    filter.Q.value = 1.2;
    return filter;
  });

  // Preamp
  const preampGain = audioCtx.createGain();
  preampGain.gain.value = 1;

  // Chain: source -> preamp -> EQ bands -> gain -> panner -> analyser -> destination
  sourceNode.connect(preampGain);
  let lastNode = preampGain;
  eqFilters.forEach(filter => {
    lastNode.connect(filter);
    lastNode = filter;
  });
  lastNode.connect(gainNode);
  gainNode.connect(pannerNode);
  pannerNode.connect(analyser);
  analyser.connect(audioCtx.destination);

  analyser.fftSize = 256;
  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);

  // ---- State ----
  let playlist = [];
  let currentTrackIndex = -1;
  let isPlaying = false;
  let isPaused = false;
  let isShuffle = false;
  let isRepeat = false;
  let eqEnabled = true;
  let timeMode = 'elapsed'; // 'elapsed' or 'remaining'
  let seekDragging = false;

  // ---- DOM Elements ----
  const marquee = document.getElementById('marquee-text');
  const timeMin1 = document.getElementById('time-min1');
  const timeMin2 = document.getElementById('time-min2');
  const timeSec1 = document.getElementById('time-sec1');
  const timeSec2 = document.getElementById('time-sec2');
  const timeModeEl = document.getElementById('time-mode');
  const indPlay = document.getElementById('ind-play');
  const indPause = document.getElementById('ind-pause');
  const indStop = document.getElementById('ind-stop');
  const kbpsVal = document.getElementById('kbps-val');
  const khzVal = document.getElementById('khz-val');
  const volumeSlider = document.getElementById('volume-slider');
  const balanceSlider = document.getElementById('balance-slider');
  const seekSlider = document.getElementById('seek-slider');
  const visualizerCanvas = document.getElementById('visualizer');
  const visualizerCtx = visualizerCanvas.getContext('2d');

  const btnPlay = document.getElementById('btn-play');
  const btnPause = document.getElementById('btn-pause');
  const btnStop = document.getElementById('btn-stop');
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnEject = document.getElementById('btn-eject');
  const btnShuffle = document.getElementById('btn-shuffle');
  const btnRepeat = document.getElementById('btn-repeat');
  const btnEq = document.getElementById('btn-eq');
  const btnPl = document.getElementById('btn-pl');
  const btnMinimize = document.getElementById('btn-minimize');
  const btnClose = document.getElementById('btn-close');

  // ---- Helpers ----
  function fileNameFromPath(filePath) {
    const name = filePath.split(/[\\/]/).pop();
    // Remove extension
    return name.replace(/\.[^/.]+$/, '');
  }

  function formatTime(seconds) {
    if (isNaN(seconds) || !isFinite(seconds)) return { m1: '0', m2: '0', s1: '0', s2: '0' };
    const totalSec = Math.floor(Math.abs(seconds));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    const m = String(mins).padStart(2, '0');
    const s = String(secs).padStart(2, '0');
    return { m1: m[0], m2: m[1], s1: s[0], s2: s[1] };
  }

  function updateTimeDisplay() {
    let t;
    if (timeMode === 'remaining') {
      t = audio.duration - audio.currentTime;
      timeModeEl.textContent = '-';
    } else {
      t = audio.currentTime;
      timeModeEl.textContent = '';
    }
    const { m1, m2, s1, s2 } = formatTime(t);
    timeMin1.textContent = m1;
    timeMin2.textContent = m2;
    timeSec1.textContent = s1;
    timeSec2.textContent = s2;
  }

  function updateIndicators() {
    indPlay.classList.toggle('active', isPlaying && !isPaused);
    indPause.classList.toggle('active', isPaused);
    indStop.classList.toggle('active', !isPlaying && !isPaused);

    // Transport button highlights
    btnPlay.classList.toggle('active-transport', isPlaying && !isPaused);
    btnPause.classList.toggle('active-transport', isPaused);
    btnStop.classList.toggle('active-transport', !isPlaying);
  }

  function setMarquee(text) {
    marquee.textContent = text;
    // Restart animation
    marquee.classList.remove('no-scroll');
    if (text.length < 35) {
      marquee.classList.add('no-scroll');
    }
  }

  function sendPlaylistUpdate() {
    const data = playlist.map((p, i) => ({
      path: p,
      name: fileNameFromPath(p),
      active: i === currentTrackIndex,
    }));
    window.winamp.playlistUpdate(data);
  }

  // ---- Playback ----
  function loadTrack(index) {
    if (index < 0 || index >= playlist.length) return;
    currentTrackIndex = index;
    const filePath = playlist[index];
    audio.src = `file://${filePath}`;
    audio.load();
    setMarquee(`${index + 1}. ${fileNameFromPath(filePath)}`);
    sendPlaylistUpdate();
    window.winamp.updateTrackInfo({ index, name: fileNameFromPath(filePath) });
  }

  function playTrack(index) {
    if (playlist.length === 0) return;
    if (index === undefined) index = currentTrackIndex >= 0 ? currentTrackIndex : 0;
    loadTrack(index);
    audioCtx.resume().then(() => {
      audio.play();
      isPlaying = true;
      isPaused = false;
      updateIndicators();
    });
  }

  function pauseTrack() {
    if (!isPlaying) return;
    if (isPaused) {
      audio.play();
      isPaused = false;
    } else {
      audio.pause();
      isPaused = true;
    }
    updateIndicators();
  }

  function stopTrack() {
    audio.pause();
    audio.currentTime = 0;
    isPlaying = false;
    isPaused = false;
    updateIndicators();
    updateTimeDisplay();
  }

  function prevTrack() {
    if (playlist.length === 0) return;
    // If more than 3 seconds in, restart; otherwise go to previous
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    let idx = currentTrackIndex - 1;
    if (idx < 0) idx = playlist.length - 1;
    playTrack(idx);
  }

  function nextTrack() {
    if (playlist.length === 0) return;
    let idx;
    if (isShuffle) {
      idx = Math.floor(Math.random() * playlist.length);
    } else {
      idx = currentTrackIndex + 1;
      if (idx >= playlist.length) {
        if (isRepeat) {
          idx = 0;
        } else {
          stopTrack();
          return;
        }
      }
    }
    playTrack(idx);
  }

  // ---- Audio events ----
  audio.addEventListener('timeupdate', () => {
    updateTimeDisplay();
    if (!seekDragging && audio.duration) {
      seekSlider.value = (audio.currentTime / audio.duration) * 100;
    }
  });

  audio.addEventListener('ended', () => {
    if (isRepeat && !isShuffle && playlist.length === 1) {
      audio.currentTime = 0;
      audio.play();
    } else {
      nextTrack();
    }
  });

  audio.addEventListener('loadedmetadata', () => {
    // Estimate bitrate/samplerate
    kbpsVal.textContent = '128';
    khzVal.textContent = '44';
  });

  audio.addEventListener('error', (e) => {
    setMarquee('Error loading file');
    console.error('Audio error:', e);
  });

  // ---- Controls ----
  btnPlay.addEventListener('click', () => {
    if (playlist.length === 0) {
      openFiles();
      return;
    }
    if (isPaused) {
      pauseTrack();
    } else if (!isPlaying) {
      playTrack();
    }
  });

  btnPause.addEventListener('click', () => pauseTrack());
  btnStop.addEventListener('click', () => stopTrack());
  btnPrev.addEventListener('click', () => prevTrack());
  btnNext.addEventListener('click', () => nextTrack());

  btnShuffle.addEventListener('click', () => {
    isShuffle = !isShuffle;
    btnShuffle.classList.toggle('active', isShuffle);
  });

  btnRepeat.addEventListener('click', () => {
    isRepeat = !isRepeat;
    btnRepeat.classList.toggle('active', isRepeat);
  });

  // Volume
  volumeSlider.addEventListener('input', () => {
    gainNode.gain.value = volumeSlider.value / 100;
  });
  gainNode.gain.value = 0.75;

  // Balance
  balanceSlider.addEventListener('input', () => {
    pannerNode.pan.value = balanceSlider.value / 100;
  });

  // Seek
  seekSlider.addEventListener('mousedown', () => { seekDragging = true; });
  seekSlider.addEventListener('input', () => {
    if (audio.duration) {
      audio.currentTime = (seekSlider.value / 100) * audio.duration;
    }
  });
  seekSlider.addEventListener('mouseup', () => { seekDragging = false; });
  seekSlider.addEventListener('change', () => { seekDragging = false; });

  // Time mode toggle
  document.getElementById('time-display').addEventListener('click', () => {
    timeMode = timeMode === 'elapsed' ? 'remaining' : 'elapsed';
    updateTimeDisplay();
  });

  // Minimize / Close
  btnMinimize.addEventListener('click', () => window.winamp.minimizeApp());
  btnClose.addEventListener('click', () => window.winamp.closeApp());

  // EQ / PL toggles
  let eqOpen = false;
  let plOpen = false;

  btnEq.addEventListener('click', () => {
    eqOpen = !eqOpen;
    btnEq.classList.toggle('active', eqOpen);
    window.winamp.toggleEq();
  });

  btnPl.addEventListener('click', () => {
    plOpen = !plOpen;
    btnPl.classList.toggle('active', plOpen);
    window.winamp.togglePlaylist();
  });

  window.winamp.onPlaylistWindowClosed(() => {
    plOpen = false;
    btnPl.classList.remove('active');
  });

  window.winamp.onEqWindowClosed(() => {
    eqOpen = false;
    btnEq.classList.remove('active');
  });

  // ---- File Open ----
  async function openFiles() {
    const files = await window.winamp.openFiles();
    if (files && files.length > 0) {
      playlist = files;
      currentTrackIndex = 0;
      sendPlaylistUpdate();
      playTrack(0);
    }
  }

  btnEject.addEventListener('click', openFiles);

  // Open folder via context menu (right-click eject)
  btnEject.addEventListener('contextmenu', async (e) => {
    e.preventDefault();
    const files = await window.winamp.openFolder();
    if (files && files.length > 0) {
      playlist = files;
      currentTrackIndex = 0;
      sendPlaylistUpdate();
      playTrack(0);
    }
  });

  // ---- Playlist load / edit / restore ----
  window.winamp.onLoadPlaylist((files) => {
    if (!files) return;
    audio.pause();
    isPlaying = false;
    playlist = files;
    currentTrackIndex = -1;
    sendPlaylistUpdate();
    if (playlist.length > 0) playTrack(0);
  });

  window.winamp.onSetPlaylist((files) => {
    if (!Array.isArray(files)) return;
    const currentPath = playlist[currentTrackIndex];
    playlist = files;
    currentTrackIndex = currentPath ? playlist.indexOf(currentPath) : -1;
    if (currentTrackIndex < 0 && playlist.length === 0) {
      audio.pause();
      isPlaying = false;
    }
    sendPlaylistUpdate();
  });

  // Restore the last playlist on startup (without auto-playing)
  window.winamp.getLastPlaylist().then((files) => {
    if (files && files.length > 0 && playlist.length === 0) {
      playlist = files;
      loadTrack(0);
    }
  });

  // ---- IPC: Play track from playlist ----
  window.winamp.onPlayTrack((index) => {
    playTrack(index);
  });

  // ---- IPC: Add files from playlist window ----
  window.winamp.onAddFiles((files) => {
    if (files && files.length > 0) {
      playlist.push(...files);
      sendPlaylistUpdate();
      if (!isPlaying && currentTrackIndex < 0) {
        currentTrackIndex = 0;
        loadTrack(0);
      }
    }
  });

  // ---- IPC: EQ updates from EQ window ----
  window.winamp.onEqUpdate((data) => {
    if (data.type === 'band') {
      eqFilters[data.index].gain.value = data.value;
    } else if (data.type === 'preamp') {
      preampGain.gain.value = data.value;
    } else if (data.type === 'enabled') {
      eqEnabled = data.value;
      eqFilters.forEach(f => {
        f.gain.value = eqEnabled ? f.gain.value : 0;
      });
    } else if (data.type === 'reset') {
      eqFilters.forEach(f => { f.gain.value = 0; });
      preampGain.gain.value = 1;
    }
  });

  // ---- Drag & Drop ----
  const dropOverlay = document.createElement('div');
  dropOverlay.className = 'drop-overlay hidden';
  dropOverlay.textContent = '🎵 Drop files here';
  document.body.appendChild(dropOverlay);

  document.body.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropOverlay.classList.remove('hidden');
  });

  document.body.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dropOverlay.classList.add('hidden');
  });

  document.body.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropOverlay.classList.add('hidden');

    const files = [];
    const audioExts = ['.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a', '.wma', '.opus', '.webm'];
    for (const file of e.dataTransfer.files) {
      const ext = '.' + file.name.split('.').pop().toLowerCase();
      if (audioExts.includes(ext)) {
        files.push(file.path);
      }
    }

    if (files.length > 0) {
      const wasEmpty = playlist.length === 0;
      playlist.push(...files);
      sendPlaylistUpdate();
      if (wasEmpty) {
        playTrack(0);
      }
    }
  });

  // ---- Visualizer ----
  function drawVisualizer() {
    requestAnimationFrame(drawVisualizer);

    analyser.getByteFrequencyData(dataArray);

    const width = visualizerCanvas.width;
    const height = visualizerCanvas.height;
    visualizerCtx.clearRect(0, 0, width, height);

    // Draw spectrum bars (classic Winamp style)
    const barCount = 20;
    const barWidth = Math.floor(width / barCount) - 1;
    const step = Math.floor(bufferLength / barCount);

    for (let i = 0; i < barCount; i++) {
      // Average a few frequency bins for each bar
      let sum = 0;
      for (let j = 0; j < step; j++) {
        sum += dataArray[i * step + j];
      }
      const avg = sum / step;
      const barHeight = (avg / 255) * height;

      // Green gradient like classic Winamp
      const gradient = visualizerCtx.createLinearGradient(0, height, 0, height - barHeight);
      gradient.addColorStop(0, '#00cc00');
      gradient.addColorStop(0.6, '#00ff00');
      gradient.addColorStop(0.8, '#ccff00');
      gradient.addColorStop(1, '#ff3300');

      visualizerCtx.fillStyle = gradient;
      visualizerCtx.fillRect(
        i * (barWidth + 1),
        height - barHeight,
        barWidth,
        barHeight
      );
    }
  }

  drawVisualizer();

  // ---- Keyboard Shortcuts ----
  document.addEventListener('keydown', (e) => {
    switch (e.key) {
      case ' ':
        e.preventDefault();
        if (isPlaying) pauseTrack();
        else playTrack();
        break;
      case 'ArrowRight':
        if (e.ctrlKey) nextTrack();
        else if (audio.duration) audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
        break;
      case 'ArrowLeft':
        if (e.ctrlKey) prevTrack();
        else audio.currentTime = Math.max(0, audio.currentTime - 5);
        break;
      case 'ArrowUp':
        volumeSlider.value = Math.min(100, Number(volumeSlider.value) + 5);
        gainNode.gain.value = volumeSlider.value / 100;
        break;
      case 'ArrowDown':
        volumeSlider.value = Math.max(0, Number(volumeSlider.value) - 5);
        gainNode.gain.value = volumeSlider.value / 100;
        break;
      case 'o':
      case 'O':
        if (e.ctrlKey) { e.preventDefault(); openFiles(); }
        break;
      case 's':
        e.preventDefault();
        isShuffle = !isShuffle;
        btnShuffle.classList.toggle('active', isShuffle);
        break;
      case 'r':
        e.preventDefault();
        isRepeat = !isRepeat;
        btnRepeat.classList.toggle('active', isRepeat);
        break;
    }
  });

  // ---- Init ----
  updateIndicators();
  updateTimeDisplay();

  // ---- Zoom / Scale Context Menu ----
  const zoomLevels = [
    { label: '1x (Original)', factor: 1 },
    { label: '1.5x', factor: 1.5 },
    { label: '2x (Double)', factor: 2 },
    { label: '2.5x', factor: 2.5 },
    { label: '3x (Triple)', factor: 3 },
    { label: '4x', factor: 4 },
  ];

  let currentZoomFactor = 1;

  // Load saved zoom
  window.winamp.getZoom().then(z => { currentZoomFactor = z; });

  function buildZoomMenu(x, y) {
    // Remove existing menu if any
    const old = document.getElementById('zoom-menu');
    if (old) old.remove();

    const menu = document.createElement('div');
    menu.id = 'zoom-menu';
    menu.className = 'zoom-context-menu';
    menu.style.left = x + 'px';
    menu.style.top = y + 'px';

    const header = document.createElement('div');
    header.className = 'zoom-menu-header';
    header.textContent = 'SCALE';
    menu.appendChild(header);

    zoomLevels.forEach(({ label, factor }) => {
      const item = document.createElement('div');
      item.className = 'zoom-menu-item';
      if (Math.abs(currentZoomFactor - factor) < 0.01) {
        item.classList.add('zoom-active');
      }
      item.textContent = label;
      item.addEventListener('click', () => {
        currentZoomFactor = factor;
        window.winamp.setZoom(factor);
        menu.remove();
      });
      menu.appendChild(item);
    });

    document.body.appendChild(menu);

    // Close on click outside
    const closeMenu = (e) => {
      if (!menu.contains(e.target)) {
        menu.remove();
        document.removeEventListener('mousedown', closeMenu);
      }
    };
    setTimeout(() => document.addEventListener('mousedown', closeMenu), 0);
  }

  // Right-click on title bar to show zoom menu
  document.getElementById('titlebar').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    buildZoomMenu(e.clientX, e.clientY);
  });

})();
