OffPrint.ready(function () {
  'use strict';

  var root = document.documentElement;
  var method = document.getElementById('fit-method');
  var size = document.getElementById('fit-size');
  var fullscreen = document.getElementById('fit-fullscreen');

  function fit() {
    root.dataset.fitMethod = method.value;
    var width = root.clientWidth;
    var height = root.clientHeight;
    var scale = Math.min(width / 1920, height / 1080, 1);
    root.style.setProperty('--fit-scale', scale);
    root.style.setProperty('--fit-left', (width - 1920 * scale) / 2 + 'px');
    root.style.setProperty('--fit-top', (height - 1080 * scale) / 2 + 'px');
    size.textContent = width + ' × ' + height + ' · ' + scale.toFixed(3) + '×';
  }

  function fullscreenLabel() {
    fullscreen.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
  }

  method.addEventListener('change', fit);
  window.addEventListener('resize', fit);
  document.addEventListener('fullscreenchange', fullscreenLabel);
  fullscreen.hidden = !document.fullscreenEnabled;
  fullscreen.addEventListener('click', async function () {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.requestFullscreen();
    } catch (error) {
      size.textContent = error.message;
    }
  });

  fit();
  document.querySelector('.fit-controls').hidden = false;
});
