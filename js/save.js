(function () {
  "use strict";

  const STORAGE_KEY = "trace_grail_save_v1";

  const DEFAULT_SAVE = {
    bestFloor: 1,
    bestScore: 0,
    runs: 0,
    totalKills: 0,
    muted: false
  };

  let cachedSave = null;

  const GameSave = {
    load: function () {
      if (cachedSave) return cachedSave;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          cachedSave = Object.assign({}, DEFAULT_SAVE, parsed);
        } else {
          cachedSave = Object.assign({}, DEFAULT_SAVE);
        }
      } catch (e) {
        cachedSave = Object.assign({}, DEFAULT_SAVE);
      }
      return cachedSave;
    },

    save: function (patch) {
      const current = this.load();
      Object.assign(current, patch || {});
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
      } catch (e) {
        // Ignore storage quota errors in restricted webviews
      }
      return current;
    },

    recordRun: function (summary) {
      const s = this.load();
      return this.save({
        bestFloor: Math.max(s.bestFloor, summary.floor || 1),
        bestScore: Math.max(s.bestScore, summary.score || 0),
        runs: s.runs + 1,
        totalKills: s.totalKills + (summary.kills || 0)
      });
    },

    isMuted: function () {
      return Boolean(this.load().muted);
    },

    setMuted: function (flag) {
      this.save({ muted: Boolean(flag) });
      GameAudio.setMuted(flag);
    }
  };

  // Synthesized Web Audio SFX (zero external audio files)
  let audioCtx = null;
  let muted = false;

  function ensureCtx() {
    if (muted) return null;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
      }
      if (audioCtx && audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
        const res = audioCtx.resume();
        if (res && typeof res.catch === "function") {
          res.catch(function () {});
        }
      }
    } catch (e) {
      return null;
    }
    return audioCtx;
  }

  function tone(freqStart, freqEnd, duration, type, volume, delay) {
    try {
      const ctx = ensureCtx();
      if (!ctx) return;
      const t0 = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(freqStart, t0);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
      }
      gain.gain.setValueAtTime(Math.max(0.0001, volume || 0.08), t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.01);
    } catch (e) {
      // Ignore Web Audio errors on restricted mobile webviews
    }
  }

  const GameAudio = {
    unlock: function () {
      muted = GameSave.isMuted();
      ensureCtx();
    },

    setMuted: function (flag) {
      muted = Boolean(flag);
    },

    play: function (name) {
      if (muted) return;
      switch (name) {
        case "shoot":
          tone(760, 320, 0.075, "triangle", 0.055);
          break;
        case "hit":
          tone(210, 95, 0.06, "square", 0.045);
          break;
        case "enemyDie":
          tone(300, 75, 0.16, "sawtooth", 0.065);
          break;
        case "playerHurt":
          tone(180, 62, 0.22, "sawtooth", 0.11);
          tone(120, 50, 0.18, "square", 0.06, 0.04);
          break;
        case "aias":
          tone(520, 980, 0.18, "sine", 0.09);
          tone(780, 1240, 0.14, "triangle", 0.06, 0.06);
          break;
        case "pickup":
          tone(523, 784, 0.1, "sine", 0.08);
          break;
        case "item":
          tone(440, 440, 0.09, "triangle", 0.08, 0);
          tone(554, 554, 0.09, "triangle", 0.08, 0.08);
          tone(659, 880, 0.22, "triangle", 0.09, 0.16);
          break;
        case "doorOpen":
          tone(330, 520, 0.18, "triangle", 0.07);
          break;
        case "doorLock":
          tone(190, 110, 0.14, "square", 0.05);
          break;
        case "np":
          tone(220, 660, 0.28, "sawtooth", 0.08);
          tone(440, 880, 0.34, "triangle", 0.07, 0.08);
          break;
        case "bossDash":
          tone(480, 130, 0.22, "sawtooth", 0.09);
          break;
        case "bossThrow":
          tone(640, 260, 0.14, "square", 0.065);
          break;
        case "portal":
          tone(392, 784, 0.28, "sine", 0.09);
          tone(587, 1174, 0.26, "triangle", 0.07, 0.1);
          break;
        case "ui":
          tone(480, 600, 0.05, "sine", 0.05);
          break;
        case "bombPlace":
          tone(260, 180, 0.09, "triangle", 0.08);
          break;
        case "explode":
          tone(140, 34, 0.32, "sawtooth", 0.14);
          tone(95, 28, 0.36, "square", 0.09, 0.03);
          break;
        case "unlock":
          tone(523, 659, 0.09, "triangle", 0.08, 0);
          tone(784, 1046, 0.16, "sine", 0.09, 0.08);
          break;
        case "locked":
          tone(160, 120, 0.08, "square", 0.06, 0);
          tone(130, 95, 0.1, "square", 0.06, 0.09);
          break;
      }
    }
  };

  window.GameSave = GameSave;
  window.GameAudio = GameAudio;
})();
