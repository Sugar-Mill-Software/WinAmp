// ============================================
// EQUALIZER RENDERER
// ============================================

(function () {
  'use strict';

  const eqOnOff = document.getElementById('eq-on-off');
  const eqReset = document.getElementById('eq-reset');
  const eqClose = document.getElementById('eq-close');
  const eqPreamp = document.getElementById('eq-preamp');
  const bandSliders = document.querySelectorAll('[data-band]');

  let enabled = true;

  // Presets: [preamp, 60, 170, 310, 600, 1K, 3K, 6K, 12K, 14K, 16K]
  const presets = {
    rock:    [0,  5, 4, 3, 1, -1, -2, 1, 3, 5, 6],
    pop:     [0, -2, 3, 5, 4,  2,  0, -1, -2, 3, 3],
    jazz:    [0,  3, 2, 1, 2,  4,  4, 3, 2, 3, 4],
    classic: [0,  0, 0, 0, 0, -2, -3, -3, -2, 0, 1],
  };

  // On/Off toggle
  eqOnOff.addEventListener('click', () => {
    enabled = !enabled;
    eqOnOff.classList.toggle('active', enabled);
    eqOnOff.textContent = enabled ? 'ON' : 'OFF';
    window.winamp.eqChange({ type: 'enabled', value: enabled });
  });

  // Reset
  eqReset.addEventListener('click', () => {
    eqPreamp.value = 0;
    bandSliders.forEach(s => { s.value = 0; });
    window.winamp.eqChange({ type: 'reset' });
  });

  // Band sliders
  bandSliders.forEach(slider => {
    slider.addEventListener('input', () => {
      const index = parseInt(slider.dataset.band);
      const value = parseFloat(slider.value);
      window.winamp.eqChange({ type: 'band', index, value });
    });
  });

  // Preamp slider
  eqPreamp.addEventListener('input', () => {
    // Convert -12..12 dB to gain multiplier
    const db = parseFloat(eqPreamp.value);
    const gain = Math.pow(10, db / 20);
    window.winamp.eqChange({ type: 'preamp', value: gain });
  });

  // Preset buttons
  function applyPreset(name) {
    const values = presets[name];
    if (!values) return;

    eqPreamp.value = values[0];
    const gain = Math.pow(10, values[0] / 20);
    window.winamp.eqChange({ type: 'preamp', value: gain });

    bandSliders.forEach((slider, i) => {
      slider.value = values[i + 1];
      window.winamp.eqChange({ type: 'band', index: i, value: values[i + 1] });
    });
  }

  document.getElementById('eq-preset-rock').addEventListener('click', () => applyPreset('rock'));
  document.getElementById('eq-preset-pop').addEventListener('click', () => applyPreset('pop'));
  document.getElementById('eq-preset-jazz').addEventListener('click', () => applyPreset('jazz'));
  document.getElementById('eq-preset-classic').addEventListener('click', () => applyPreset('classic'));

  // Close
  eqClose.addEventListener('click', () => {
    window.close();
  });

})();
