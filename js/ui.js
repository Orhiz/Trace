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

  function renderHearts(hp, maxHp, wardHp) {
    if (!refs.hudHearts) return;
    var html = '';
    var containers = Math.ceil(maxHp / 2);
    for (var i = 0; i < containers; i++) {
      var val = hp - i * 2;
      if (val >= 2) html += '<span class="heart heart-full">♥</span>';
      else if (val === 1) html += '<span class="heart heart-half">♥</span>';
      else html += '<span class="heart heart-empty">♡</span>';
    }
    var wards = Math.ceil(wardHp / 2);
    for (var w = 0; w < wards; w++) {
      var wv = wardHp - w * 2;
      if (wv >= 2) html += '<span class="heart heart-ward">◆</span>';
      else html += '<span class="heart heart-ward-half">◇</span>';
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
      var suffix = counts[id] > 1 ? ' ×' + counts[id] : '';
      return '<span class="item-chip">' + name + suffix + '</span>';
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
