/* TRACE ON: Fuyuki Sanctum — Persistence & Synthesized Web Audio SFX */
(function (global) {
  'use strict';

  var STORAGE_META = 'traceon_meta_v1';
  var STORAGE_RUN = 'traceon_run_v1';

  var defaultMeta = {
    bestFloor: 1,
    bestRooms: 0,
    bestScore: 0,
    muted: false,
    autoAim: false,
    reduceShake: false,
    showHints: true
  };

  function safeGet(key) {
    try {
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function safeSet(key, val) {
    try {
      global.localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (err) {
      return false;
    }
  }

  function safeRemove(key) {
    try {
      global.localStorage.removeItem(key);
    } catch (err) {
      /* ignore */
    }
  }

  var meta = Object.assign({}, defaultMeta, safeGet(STORAGE_META) || {});

  function saveMeta() {
    safeSet(STORAGE_META, meta);
  }

  function recordRunBest(floorNum, roomsCleared, score) {
    var changed = false;
    if (floorNum > meta.bestFloor) { meta.bestFloor = floorNum; changed = true; }
    if (roomsCleared > meta.bestRooms) { meta.bestRooms = roomsCleared; changed = true; }
    if (score > meta.bestScore) { meta.bestScore = score; changed = true; }
    if (changed) saveMeta();
  }

  function saveRun(snapshot) {
    if (!snapshot) return false;
    return safeSet(STORAGE_RUN, snapshot);
  }

  function loadRun() {
    var run = safeGet(STORAGE_RUN);
    if (!run || !run.version || !run.floorData || !run.player) return null;
    return run;
  }

  function clearRun() {
    safeRemove(STORAGE_RUN);
  }

  // ---------- Web Audio Synth SFX (zero external audio files) ----------
  var audioCtx = null;

  function unlockAudio() {
    if (meta.muted) return;
    if (!audioCtx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      try {
        audioCtx = new AC();
      } catch (err) {
        return;
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
  }

  function tone(freqStart, freqEnd, dur, type, vol, delay) {
    if (meta.muted || !audioCtx || audioCtx.state !== 'running') return;
    var t0 = audioCtx.currentTime + (delay || 0);
    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t0 + dur);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol || 0.08, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.015);
  }

  var SFX = {
    throwBlade: function (isOveredge) {
      if (isOveredge) {
        tone(960, 260, 0.13, 'sawtooth', 0.065);
        tone(1420, 620, 0.09, 'triangle', 0.045, 0.01);
      } else {
        tone(760, 290, 0.08, 'triangle', 0.05);
      }
    },
    hitEnemy: function (heavy) {
      tone(heavy ? 180 : 280, 90, heavy ? 0.12 : 0.065, 'square', heavy ? 0.08 : 0.045);
    },
    enemyDie: function () {
      tone(220, 70, 0.18, 'sawtooth', 0.07);
      tone(440, 180, 0.11, 'triangle', 0.04, 0.02);
    },
    playerHit: function () {
      tone(150, 52, 0.24, 'sawtooth', 0.11);
      tone(96, 48, 0.2, 'square', 0.07, 0.02);
    },
    wardBreak: function () {
      tone(880, 240, 0.22, 'sine', 0.08);
      tone(1280, 600, 0.14, 'triangle', 0.06);
    },
    step: function () {
      tone(480, 190, 0.09, 'sine', 0.055);
    },
    npFire: function () {
      tone(300, 1180, 0.18, 'sawtooth', 0.08);
      tone(660, 1480, 0.24, 'triangle', 0.065, 0.05);
    },
    npBoom: function () {
      tone(120, 32, 0.42, 'sawtooth', 0.14);
      tone(280, 58, 0.34, 'square', 0.09, 0.02);
      tone(900, 220, 0.26, 'triangle', 0.06, 0.03);
    },
    pickup: function () {
      tone(640, 980, 0.1, 'triangle', 0.065);
    },
    relic: function () {
      tone(523, 523, 0.11, 'triangle', 0.07, 0);
      tone(659, 659, 0.12, 'triangle', 0.07, 0.09);
      tone(784, 1046, 0.26, 'sine', 0.08, 0.18);
    },
    doorOpen: function () {
      tone(180, 360, 0.14, 'triangle', 0.07);
      tone(270, 540, 0.18, 'sine', 0.06, 0.07);
    },
    urnBreak: function () {
      tone(310, 110, 0.09, 'square', 0.05);
    },
    click: function () {
      tone(560, 420, 0.045, 'triangle', 0.045);
    },
    bossSpawn: function () {
      tone(110, 58, 0.46, 'sawtooth', 0.11);
      tone(165, 78, 0.42, 'square', 0.07, 0.12);
    }
  };

  global.Save = {
    meta: meta,
    saveMeta: saveMeta,
    recordRunBest: recordRunBest,
    saveRun: saveRun,
    loadRun: loadRun,
    clearRun: clearRun,
    unlockAudio: unlockAudio,
    SFX: SFX
  };
})(window);
