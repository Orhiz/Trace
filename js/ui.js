/* TRACE ON: Fuyuki Sanctum — UI Shell, HUD, Modals & Boot Controller */
(function (global) {
  'use strict';

  var D = global.DATA;
  var Save = global.Save;
  var Engine = global.Engine;

  function $(id) {
    return document.getElementById(id);
  }

  var refs = {
    canvas: $('gameCanvas'),
    hud: $('hud'),
    hudHearts: $('hudHearts'),
    hudQp: $('hudQp'),
    hudNp: $('hudNp'),
    hudFloor: $('hudFloor'),
    minimapCanvas: $('minimapCanvas'),
    btnMute: $('btnMute'),
    btnPause: $('btnPause'),
    bossBarWrap: $('bossBarWrap'),
    bossName: $('bossName'),
    bossBarFill: $('bossBarFill'),
    toast: $('toast'),
    touchLayer: $('touchLayer'),
    leftPadZone: $('leftPadZone'),
    moveBase: $('moveBase'),
    moveKnob: $('moveKnob'),
    rightPadZone: $('rightPadZone'),
    aimBase: $('aimBase'),
    aimKnob: $('aimKnob'),
    btnStep: $('btnStep'),
    stepCdRing: $('stepCdRing'),
    btnNp: $('btnNp'),
    npBadge: $('npBadge'),
    npCdRing: $('npCdRing'),
    titleScreen: $('titleScreen'),
    btnContinue: $('btnContinue'),
    btnPlay: $('btnPlay'),
    btnTitleMute: $('btnTitleMute'),
    btnTitleControls: $('btnTitleControls'),
    bestRunMeta: $('bestRunMeta'),
    pauseScreen: $('pauseScreen'),
    pauseStats: $('pauseStats'),
    pauseItems: $('pauseItems'),
    chkAutoAim: $('chkAutoAim'),
    chkReduceShake: $('chkReduceShake'),
    chkShowHints: $('chkShowHints'),
    chkSound: $('chkSound'),
    btnResume: $('btnResume'),
    btnRestart: $('btnRestart'),
    btnQuitTitle: $('btnQuitTitle'),
    controlsScreen: $('controlsScreen'),
    btnControlsClose: $('btnControlsClose'),
    endScreen: $('endScreen'),
    endEyebrow: $('endEyebrow'),
    endTitle: $('endTitle'),
    endStats: $('endStats'),
    endItems: $('endItems'),
    btnEndAscend: $('btnEndAscend'),
    btnEndRetry: $('btnEndRetry'),
    btnEndTitle: $('btnEndTitle')
  };

  var toastTimer = 0;
  var lastHudData = null;
  var lastEndAscension = 0;

  function showToast(msg) {
    if (!refs.toast || !msg) return;
    refs.toast.textContent = msg;
    refs.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      refs.toast.classList.add('hidden');
    }, 2400);
  }

  function svgHeart(state) {
    var base = '<path d="M12 20.6l-1.4-1.3C5.4 14.6 2 11.5 2 7.7 2 4.6 4.4 2.2 7.5 2.2c1.7 0 3.4.8 4.5 2.1 1.1-1.3 2.8-2.1 4.5-2.1C19.6 2.2 22 4.6 22 7.7c0 3.8-3.4 6.9-8.6 11.6L12 20.6z" fill="rgba(28,16,24,0.75)" stroke="rgba(255,214,220,0.45)" stroke-width="1.8"/>';
    var fill = '';
    if (state === 'full') {
      fill = '<path d="M12 20.2l-1.2-1.1C5.9 14.7 2.8 11.8 2.8 7.8c0-2.6 2-4.6 4.7-4.6 1.6 0 3.1.8 4.1 2l.4.5.4-.5c1-1.2 2.5-2 4.1-2 2.7 0 4.7 2 4.7 4.6 0 4-3.1 6.9-8 11.3L12 20.2z" fill="#e82c46"/><ellipse cx="7.8" cy="7.2" rx="2.1" ry="1.2" transform="rotate(-28 7.8 7.2)" fill="rgba(255,224,230,0.7)"/>';
    } else if (state === 'half') {
      fill = '<path d="M12 20.2l-1.2-1.1C5.9 14.7 2.8 11.8 2.8 7.8c0-2.6 2-4.6 4.7-4.6 1.6 0 3.1.8 4.1 2l.4.5v14.5z" fill="#e82c46"/><ellipse cx="7.8" cy="7.2" rx="2.1" ry="1.2" transform="rotate(-28 7.8 7.2)" fill="rgba(255,224,230,0.65)"/>';
    }
    return '<span class="heart heart-' + state + '"><svg class="heart-svg" viewBox="0 0 24 24" aria-hidden="true">' + base + fill + '</svg></span>';
  }

  function svgWard(isFull) {
    var base = '<polygon points="12,2 21,9 17.5,21 6.5,21 3,9" fill="rgba(28,14,26,0.72)" stroke="#ffd0ea" stroke-width="1.8"/>';
    var fill = isFull
      ? '<polygon points="12,3.4 19.6,9.4 16.6,19.6 7.4,19.6 4.4,9.4" fill="#ff6ab0"/><polygon points="12,4.8 15.8,9.4 12,13.6 8.2,9.4" fill="rgba(255,240,250,0.62)"/>'
      : '<polygon points="12,3.4 12,19.6 7.4,19.6 4.4,9.4" fill="#ff6ab0"/>';
    return '<span class="heart heart-ward"><svg class="heart-svg" viewBox="0 0 24 24" aria-hidden="true">' + base + fill + '</svg></span>';
  }

  function renderHearts(hp, maxHp, wardHp) {
    if (!refs.hudHearts) return;
    var html = '';
    var containers = Math.ceil(maxHp / 2);
    for (var i = 0; i < containers; i++) {
      var val = hp - i * 2;
      if (val >= 2) html += svgHeart('full');
      else if (val === 1) html += svgHeart('half');
      else html += svgHeart('empty');
    }
    var wards = Math.ceil(wardHp / 2);
    for (var w = 0; w < wards; w++) {
      var wv = wardHp - w * 2;
      html += svgWard(wv >= 2);
    }
    refs.hudHearts.innerHTML = html;
  }

  function renderStatGrid(el, data) {
    if (!el || !data) return;
    var ascText = data.ascension > 0 ? ' (A' + data.ascension + ')' : '';
    el.innerHTML =
      '<div class="stat-box"><div class="stat-k">Floor</div><div class="stat-v">F' + data.floorNum + ascText + '</div></div>' +
      '<div class="stat-box"><div class="stat-k">Rooms Cleared</div><div class="stat-v">' + data.roomsCleared + '</div></div>' +
      '<div class="stat-box"><div class="stat-k">Damage</div><div class="stat-v">' + Number(data.damage || 0).toFixed(1) + '</div></div>' +
      '<div class="stat-box"><div class="stat-k">Fire Rate</div><div class="stat-v">' + Number(data.fireRate || 0).toFixed(2) + '/s</div></div>';
  }

  function renderEndStats(el, summary) {
    if (!el) return;
    el.innerHTML =
      '<div class="stat-box"><div class="stat-k">Floor Reached</div><div class="stat-v">F' + summary.floorNum + '</div></div>' +
      '<div class="stat-box"><div class="stat-k">Rooms Cleared</div><div class="stat-v">' + summary.roomsCleared + '</div></div>' +
      '<div class="stat-box"><div class="stat-k">Score</div><div class="stat-v">' + summary.score + '</div></div>' +
      '<div class="stat-box"><div class="stat-k">Relics</div><div class="stat-v">' + summary.items.length + '</div></div>';
  }

  function renderItemChips(el, itemIds) {
    if (!el) return;
    if (!itemIds || !itemIds.length) {
      el.innerHTML = '<span class="item-chip">None traced yet</span>';
      return;
    }
    var counts = {};
    itemIds.forEach(function (id) {
      counts[id] = (counts[id] || 0) + 1;
    });
    el.innerHTML = Object.keys(counts).map(function (id) {
      var def = D.ITEMS[id];
      var name = def ? def.name : id;
      var col = (def && def.color) ? def.color : '#e6b85c';
      var suffix = counts[id] > 1 ? ' ×' + counts[id] : '';
      return '<span class="item-chip" style="border-color:' + col + '88;"><span class="item-chip-dot" style="background:' + col + ';"></span>' + name + suffix + '</span>';
    }).join('');
  }

  function syncSettingsUi() {
    var m = Save.meta;
    if (refs.btnMute) refs.btnMute.textContent = m.muted ? '🔇' : '🔊';
    if (refs.btnTitleMute) refs.btnTitleMute.textContent = 'SFX: ' + (m.muted ? 'OFF' : 'ON');
    if (refs.chkSound) refs.chkSound.checked = !m.muted;
    if (refs.chkAutoAim) refs.chkAutoAim.checked = !!m.autoAim;
    if (refs.chkReduceShake) refs.chkReduceShake.checked = !!m.reduceShake;
    if (refs.chkShowHints) refs.chkShowHints.checked = !!m.showHints;
    if (refs.touchLayer) refs.touchLayer.classList.toggle('hide-hints', !m.showHints);
  }

  function refreshTitleScreen() {
    var saved = Save.loadRun();
    if (refs.btnContinue) {
      if (saved) {
        refs.btnContinue.classList.remove('hidden');
        refs.btnContinue.textContent = 'RESUME RUN (F' + saved.floorNum + ')';
      } else {
        refs.btnContinue.classList.add('hidden');
      }
    }
    if (refs.bestRunMeta) {
      refs.bestRunMeta.textContent =
        'Best: Floor ' + Save.meta.bestFloor + ' · ' + Save.meta.bestRooms + ' Cleared · ' + Save.meta.bestScore + ' pts';
    }
    syncSettingsUi();
  }

  function enterPlayView() {
    refs.titleScreen.classList.add('hidden');
    refs.endScreen.classList.add('hidden');
    refs.pauseScreen.classList.add('hidden');
    refs.controlsScreen.classList.add('hidden');
    refs.hud.classList.remove('hidden');
    refs.touchLayer.classList.remove('hidden');
  }

  function returnToTitle() {
    Engine.stopToTitle();
    refs.hud.classList.add('hidden');
    refs.touchLayer.classList.add('hidden');
    refs.bossBarWrap.classList.add('hidden');
    refs.pauseScreen.classList.add('hidden');
    refs.endScreen.classList.add('hidden');
    refs.titleScreen.classList.remove('hidden');
    refreshTitleScreen();
  }

  function onHudUpdate(data) {
    lastHudData = data;
    renderHearts(data.hp, data.maxHp, data.wardHp);
    if (refs.hudQp) refs.hudQp.textContent = data.qp;
    if (refs.hudNp) refs.hudNp.textContent = data.npCharges + '/' + data.npMaxCharges;
    if (refs.hudFloor) {
      refs.hudFloor.textContent = data.ascension > 0 ? 'F' + data.floorNum + ' A' + data.ascension : 'F' + data.floorNum;
    }
    syncSettingsUi();
  }

  function onPauseChange(isPaused) {
    if (isPaused) {
      if (lastHudData) {
        renderStatGrid(refs.pauseStats, lastHudData);
        renderItemChips(refs.pauseItems, lastHudData.items);
      }
      syncSettingsUi();
      refs.pauseScreen.classList.remove('hidden');
    } else {
      refs.pauseScreen.classList.add('hidden');
    }
  }

  function onRunEnd(summary) {
    refs.touchLayer.classList.add('hidden');
    refs.bossBarWrap.classList.add('hidden');
    refs.hud.classList.add('hidden');
    lastEndAscension = summary.ascension || 0;

    if (summary.victory) {
      refs.endEyebrow.textContent = 'GRAIL SANCTUM CONQUERED';
      refs.endTitle.textContent = 'VICTORY';
      refs.btnEndAscend.classList.remove('hidden');
      refs.btnEndAscend.textContent = 'ASCENSION ' + (lastEndAscension + 1) + ' RUN';
    } else {
      refs.endEyebrow.textContent = 'PROJECTION SHATTERED';
      refs.endTitle.textContent = 'DEFEAT';
      refs.btnEndAscend.classList.add('hidden');
    }
    renderEndStats(refs.endStats, summary);
    renderItemChips(refs.endItems, summary.items);
    refs.endScreen.classList.remove('hidden');
  }

  function toggleMute() {
    Save.meta.muted = !Save.meta.muted;
    Save.saveMeta();
    if (!Save.meta.muted) Save.unlockAudio();
    syncSettingsUi();
  }

  function bindUi() {
    refs.btnPlay.addEventListener('click', function () {
      Save.unlockAudio();
      Save.SFX.click();
      Save.clearRun();
      enterPlayView();
      Engine.startNewRun(0, null);
    });

    refs.btnContinue.addEventListener('click', function () {
      Save.unlockAudio();
      Save.SFX.click();
      var saved = Save.loadRun();
      if (saved) {
        enterPlayView();
        Engine.resumeSavedRun(saved);
      }
    });

    refs.btnTitleMute.addEventListener('click', function () {
      toggleMute();
      Save.SFX.click();
    });

    refs.btnMute.addEventListener('click', function () {
      toggleMute();
      Save.SFX.click();
    });

    refs.btnTitleControls.addEventListener('click', function () {
      Save.unlockAudio();
      Save.SFX.click();
      refs.controlsScreen.classList.remove('hidden');
    });

    refs.btnControlsClose.addEventListener('click', function () {
      Save.SFX.click();
      refs.controlsScreen.classList.add('hidden');
    });

    refs.btnPause.addEventListener('click', function () {
      Save.SFX.click();
      Engine.setPaused(!Engine.isPaused());
    });

    refs.btnResume.addEventListener('click', function () {
      Save.SFX.click();
      Engine.setPaused(false);
    });

    refs.btnRestart.addEventListener('click', function () {
      Save.SFX.click();
      Save.clearRun();
      enterPlayView();
      Engine.startNewRun(0, null);
    });

    refs.btnQuitTitle.addEventListener('click', function () {
      Save.SFX.click();
      returnToTitle();
    });

    refs.btnEndAscend.addEventListener('click', function () {
      Save.unlockAudio();
      Save.SFX.click();
      enterPlayView();
      Engine.startNewRun(lastEndAscension + 1, null);
    });

    refs.btnEndRetry.addEventListener('click', function () {
      Save.unlockAudio();
      Save.SFX.click();
      enterPlayView();
      Engine.startNewRun(0, null);
    });

    refs.btnEndTitle.addEventListener('click', function () {
      Save.SFX.click();
      returnToTitle();
    });

    refs.chkAutoAim.addEventListener('change', function () {
      Save.meta.autoAim = refs.chkAutoAim.checked;
      Save.saveMeta();
    });
    refs.chkReduceShake.addEventListener('change', function () {
      Save.meta.reduceShake = refs.chkReduceShake.checked;
      Save.saveMeta();
    });
    refs.chkShowHints.addEventListener('change', function () {
      Save.meta.showHints = refs.chkShowHints.checked;
      Save.saveMeta();
      syncSettingsUi();
    });
    refs.chkSound.addEventListener('change', function () {
      Save.meta.muted = !refs.chkSound.checked;
      Save.saveMeta();
      if (!Save.meta.muted) Save.unlockAudio();
      syncSettingsUi();
    });
  }

  function boot() {
    Engine.init(refs, {
      onHudUpdate: onHudUpdate,
      onToast: showToast,
      onRunEnd: onRunEnd,
      onPauseChange: onPauseChange
    });
    bindUi();
    refreshTitleScreen();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
