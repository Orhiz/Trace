(function () {
  "use strict";

  const SAVE = window.GameSave;
  const AUDIO = window.GameAudio;
  const ART = window.GameArt;
  const ENGINE = window.GameEngine;

  let el = {};
  let toastTimer = 0;

  function cacheDom() {
    el = {
      canvas: document.getElementById("game-canvas"),
      hud: document.getElementById("hud"),
      hearts: document.getElementById("hud-hearts"),
      floor: document.getElementById("hud-floor"),
      shards: document.getElementById("hud-shards"),
      keys: document.getElementById("hud-keys"),
      bombs: document.getElementById("hud-bombs"),
      btnBomb: document.getElementById("btn-bomb"),
      bombCount: document.getElementById("bomb-count"),
      aias: document.getElementById("hud-aias"),
      minimap: document.getElementById("minimap-canvas"),
      btnMute: document.getElementById("btn-mute"),
      btnPause: document.getElementById("btn-pause"),
      btnNP: document.getElementById("btn-np"),
      npPips: document.getElementById("np-pips"),
      toast: document.getElementById("toast"),
      toastTitle: document.getElementById("toast-title"),
      toastSub: document.getElementById("toast-sub"),
      bossWrap: document.getElementById("boss-bar-wrap"),
      bossName: document.getElementById("boss-name"),
      bossFill: document.getElementById("boss-fill"),

      screenTitle: document.getElementById("screen-title"),
      metaBestFloor: document.getElementById("meta-best-floor"),
      metaBestScore: document.getElementById("meta-best-score"),
      metaRuns: document.getElementById("meta-runs"),
      btnPlay: document.getElementById("btn-play"),

      screenPause: document.getElementById("screen-pause"),
      pauseFloor: document.getElementById("pause-floor"),
      pauseDmg: document.getElementById("pause-dmg"),
      pauseRate: document.getElementById("pause-rate"),
      pauseKills: document.getElementById("pause-kills"),
      pauseItems: document.getElementById("pause-items"),
      btnResume: document.getElementById("btn-resume"),
      btnPauseMute: document.getElementById("btn-pause-mute"),
      btnRestart: document.getElementById("btn-restart"),

      screenGameOver: document.getElementById("screen-gameover"),
      goFloor: document.getElementById("go-floor"),
      goScore: document.getElementById("go-score"),
      goKills: document.getElementById("go-kills"),
      goShards: document.getElementById("go-shards"),
      btnRetry: document.getElementById("btn-retry"),
      btnTitle: document.getElementById("btn-title")
    };
  }

  function refreshMeta() {
    const s = SAVE.load();
    el.metaBestFloor.textContent = s.bestFloor;
    el.metaBestScore.textContent = s.bestScore;
    el.metaRuns.textContent = s.runs;
    updateMuteLabels();
  }

  function updateMuteLabels() {
    const muted = SAVE.isMuted();
    el.btnMute.textContent = muted ? "×" : "♪";
    el.btnPauseMute.textContent = muted ? "SOUND: OFF" : "SOUND: ON";
  }

  function renderHearts(hp, maxHp) {
    const containers = Math.ceil(maxHp / 2);
    let html = "";
    for (let i = 0; i < containers; i++) {
      const rem = hp - i * 2;
      const fill = rem >= 2 ? "#e0314b" : rem === 1 ? "url(#halfHeart)" : "#2f2f3d";
      html += '<span class="heart"><svg viewBox="0 0 24 22">' +
        (rem === 1 ? '<defs><linearGradient id="halfHeart"><stop offset="50%" stop-color="#e0314b"/><stop offset="50%" stop-color="#2f2f3d"/></linearGradient></defs>' : "") +
        '<path d="M12 20L3 11.2C.6 8.8.6 4.9 3 2.6c2.2-2.2 5.8-2.1 8 .2L12 4l1-1.2c2.2-2.3 5.8-2.4 8-.2 2.4 2.3 2.4 6.2 0 8.6L12 20z" fill="' + fill + '" stroke="#ffe3e3" stroke-width="1.3"/></svg></span>';
    }
    el.hearts.innerHTML = html;
  }

  function renderMinimap(map) {
    if (!map || !el.minimap) return;
    const ctx = el.minimap.getContext("2d");
    const W = el.minimap.width;
    const H = el.minimap.height;
    ctx.clearRect(0, 0, W, H);

    let minX = 99, maxX = -99, minY = 99, maxY = -99;
    for (let i = 0; i < map.rooms.length; i++) {
      const r = map.rooms[i];
      if (r.gx < minX) minX = r.gx;
      if (r.gx > maxX) maxX = r.gx;
      if (r.gy < minY) minY = r.gy;
      if (r.gy > maxY) maxY = r.gy;
    }

    const spanX = Math.max(1, maxX - minX + 1);
    const spanY = Math.max(1, maxY - minY + 1);
    const cell = Math.min(14, Math.floor((W - 14) / spanX), Math.floor((H - 14) / spanY));
    const gap = 2;
    const ox = (W - (spanX * (cell + gap) - gap)) * 0.5;
    const oy = (H - (spanY * (cell + gap) - gap)) * 0.5;

    for (let i = 0; i < map.rooms.length; i++) {
      const r = map.rooms[i];
      const rx = ox + (r.gx - minX) * (cell + gap);
      const ry = oy + (r.gy - minY) * (cell + gap);

      if (r.current) ctx.fillStyle = "#ffffff";
      else if (r.type === "boss") ctx.fillStyle = r.visited ? "#e0314b" : "rgba(224,49,75,0.5)";
      else if (r.type === "treasure") ctx.fillStyle = r.visited ? "#f5b942" : "rgba(245,185,66,0.5)";
      else if (r.visited) ctx.fillStyle = "#7c849e";
      else ctx.fillStyle = "rgba(124,132,158,0.28)";

      ctx.fillRect(rx, ry, cell, cell);
    }
  }

  function showToast(title, sub) {
    el.toastTitle.textContent = title || "";
    el.toastSub.textContent = sub || "";
    el.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.add("hidden");
    }, 2400);
  }

  function updateHud(snap) {
    if (!snap) return;
    renderHearts(snap.hp, snap.maxHp);
    el.floor.textContent = "F" + snap.floor;
    el.shards.textContent = snap.shards;
    el.keys.textContent = snap.keys;
    el.bombs.textContent = snap.bombs;
    el.bombCount.textContent = snap.bombs;
    el.btnBomb.disabled = snap.bombs <= 0;
    el.aias.classList.toggle("hidden", !snap.hasRhoAias);

    // NP pips & ready state
    let pipHtml = "";
    for (let i = 0; i < snap.activeMaxCharge; i++) {
      pipHtml += '<span class="np-pip' + (i < snap.activeCharge ? " filled" : "") + '"></span>';
    }
    el.npPips.innerHTML = pipHtml;
    const ready = snap.activeCharge >= snap.activeMaxCharge;
    el.btnNP.disabled = !ready;
    el.btnNP.classList.toggle("ready", ready);

    // Boss Bar
    if (snap.boss) {
      el.bossWrap.classList.remove("hidden");
      el.bossName.textContent = snap.boss.name;
      el.bossFill.style.width = Math.max(0, (snap.boss.hp / snap.boss.maxHp) * 100) + "%";
    } else {
      el.bossWrap.classList.add("hidden");
    }

    if (snap.minimapDirty && snap.minimap) {
      renderMinimap(snap.minimap);
    }
  }

  function handlePause(isPaused, snap) {
    if (ENGINE.getState() === "title") {
      el.screenPause.classList.add("hidden");
      el.hud.classList.add("hidden");
      el.screenTitle.classList.remove("hidden");
      refreshMeta();
      return;
    }
    el.screenPause.classList.toggle("hidden", !isPaused);
    if (isPaused && snap) {
      el.pauseFloor.textContent = snap.floor;
      el.pauseDmg.textContent = snap.damage;
      el.pauseRate.textContent = snap.fireRate;
      el.pauseKills.textContent = snap.kills;
      el.pauseItems.textContent = snap.items.length ? snap.items.join(" • ") : "None yet";
    }
  }

  function handleGameOver(summary) {
    el.hud.classList.add("hidden");
    el.goFloor.textContent = summary.floor;
    el.goScore.textContent = summary.score;
    el.goKills.textContent = summary.kills;
    el.goShards.textContent = summary.shards;
    el.screenGameOver.classList.remove("hidden");
    refreshMeta();
  }

  let engineReady = false;

  function initEngineSafe() {
    if (engineReady || !ENGINE || !el.canvas) return;
    engineReady = true;
    ENGINE.init(el.canvas, {
      onHudUpdate: updateHud,
      onToast: showToast,
      onPauseChange: handlePause,
      onGameOver: handleGameOver
    });
  }

  function beginRun() {
    try {
      AUDIO.unlock();
      AUDIO.play("ui");
    } catch (e) {}
    try {
      initEngineSafe();
      el.screenTitle.classList.add("hidden");
      el.screenPause.classList.add("hidden");
      el.screenGameOver.classList.add("hidden");
      el.hud.classList.remove("hidden");
      ENGINE.startNewRun();
    } catch (err) {
      el.screenTitle.classList.remove("hidden");
      el.hud.classList.add("hidden");
      const sub = el.screenTitle.querySelector(".subtitle");
      if (sub) sub.textContent = "Error: " + (err && err.message ? err.message : String(err));
    }
  }

  function toggleMute() {
    SAVE.setMuted(!SAVE.isMuted());
    updateMuteLabels();
    AUDIO.unlock();
    AUDIO.play("ui");
  }

  function bindEvents() {
    el.btnPlay.addEventListener("click", beginRun);
    el.btnRetry.addEventListener("click", beginRun);
    el.btnRestart.addEventListener("click", beginRun);

    el.btnTitle.addEventListener("click", function () {
      el.screenGameOver.classList.add("hidden");
      ENGINE.returnToTitle();
    });

    el.btnPause.addEventListener("click", function () { ENGINE.togglePause(true); });
    el.btnResume.addEventListener("click", function () { ENGINE.togglePause(false); });
    el.btnMute.addEventListener("click", toggleMute);
    el.btnPauseMute.addEventListener("click", toggleMute);
    el.btnNP.addEventListener("click", function () { ENGINE.triggerNP(); });
    el.btnBomb.addEventListener("click", function () { ENGINE.placeBomb(); });
  }

  function boot() {
    cacheDom();
    SAVE.load();
    AUDIO.setMuted(SAVE.isMuted());
    refreshMeta();
    bindEvents();
    initEngineSafe();

    if (ART && typeof ART.loadAll === "function") {
      ART.loadAll().catch(function () {});
    }
  }

  window.addEventListener("error", function (ev) {
    const sub = document.querySelector("#screen-title .subtitle");
    if (sub && ev && ev.message) {
      sub.textContent = "Error: " + ev.message;
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
