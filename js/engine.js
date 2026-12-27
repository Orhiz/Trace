(function () {
  "use strict";

  const DATA = window.GAME_DATA;
  const ART = window.GameArt;
  const AUDIO = window.GameAudio;
  const SAVE = window.GameSave;

  const T = DATA.TILE_SIZE;
  const COLS = DATA.ROOM_COLS;
  const ROWS = DATA.ROOM_ROWS;
  const ROOM_W = COLS * T;
  const ROOM_H = ROWS * T;

  const DIRS = [
    { name: "top", dx: 0, dy: -1, opp: "bottom" },
    { name: "bottom", dx: 0, dy: 1, opp: "top" },
    { name: "left", dx: -1, dy: 0, opp: "right" },
    { name: "right", dx: 1, dy: 0, opp: "left" }
  ];

  function roomKey(gx, gy) {
    return gx + "," + gy;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function dist(ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function randItem(pool, usedIds) {
    const avail = pool.filter(function (it) { return !usedIds[it.id]; });
    const src = avail.length ? avail : pool;
    return src[Math.floor(Math.random() * src.length)];
  }

  function rollWeighted(weights) {
    const keysList = Object.keys(weights);
    let total = 0;
    for (let i = 0; i < keysList.length; i++) total += weights[keysList[i]];
    let r = Math.random() * total;
    for (let i = 0; i < keysList.length; i++) {
      r -= weights[keysList[i]];
      if (r <= 0) return keysList[i];
    }
    return keysList[0];
  }

  // ---------- Procedural Isaac-style Tree Dungeon Generator ----------
  function generateFloor(floorNum, usedItemIds) {
    const targetRooms = clamp(6 + floorNum, 7, 11);
    const rooms = {};
    const list = [];

    function makeRoom(gx, gy, depth) {
      const r = {
        gx: gx,
        gy: gy,
        key: roomKey(gx, gy),
        depth: depth,
        type: "normal",
        doors: { top: null, bottom: null, left: null, right: null },
        visited: false,
        cleared: false,
        locked: false,
        forcedOpen: false,
        obstacles: [],
        enemies: [],
        pickups: [],
        scorchMarks: [],
        pedestal: null,
        portal: null
      };
      rooms[r.key] = r;
      list.push(r);
      return r;
    }

    const start = makeRoom(0, 0, 0);
    start.type = "start";
    start.visited = true;
    start.cleared = true;

    let guard = 0;
    while (list.length < targetRooms && guard < 200) {
      guard++;
      const base = list[Math.floor(Math.random() * list.length)];
      const dir = DIRS[Math.floor(Math.random() * DIRS.length)];
      const nx = base.gx + dir.dx;
      const ny = base.gy + dir.dy;
      const k = roomKey(nx, ny);
      if (rooms[k]) continue;

      // Avoid forming loops: new cell must have exactly 1 existing neighbor
      let neighbors = 0;
      for (let i = 0; i < DIRS.length; i++) {
        if (rooms[roomKey(nx + DIRS[i].dx, ny + DIRS[i].dy)]) neighbors++;
      }
      if (neighbors !== 1) continue;

      const nr = makeRoom(nx, ny, base.depth + 1);
      base.doors[dir.name] = nr.key;
      nr.doors[dir.opp] = base.key;
    }

    // Assign dead-end Boss Room (farthest) & Treasure Room
    const deadEnds = list.filter(function (r) {
      if (r.type === "start") return false;
      let count = 0;
      for (let i = 0; i < DIRS.length; i++) {
        if (r.doors[DIRS[i].name]) count++;
      }
      return count === 1;
    });

    deadEnds.sort(function (a, b) { return b.depth - a.depth; });
    const bossRoom = deadEnds[0] || list[list.length - 1];
    bossRoom.type = "boss";

    let treasureRoom = null;
    for (let i = 1; i < deadEnds.length; i++) {
      if (deadEnds[i] !== bossRoom) {
        treasureRoom = deadEnds[i];
        break;
      }
    }
    if (!treasureRoom) {
      treasureRoom = list.find(function (r) { return r.type === "normal"; }) || start;
    }
    if (treasureRoom && treasureRoom.type !== "start") {
      treasureRoom.type = "treasure";
      treasureRoom.cleared = true;
      treasureRoom.locked = true;
      const chosen = randItem(DATA.ITEMS, usedItemIds);
      usedItemIds[chosen.id] = true;
      treasureRoom.pedestal = {
        x: ROOM_W * 0.5,
        y: ROOM_H * 0.5,
        item: chosen
      };
    }

    // Populate obstacle layouts and enemy waves
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r.type !== "normal") continue;
      const layout = DATA.ROOM_LAYOUTS[Math.floor(Math.random() * DATA.ROOM_LAYOUTS.length)];
      r.obstacles = layout.map(function (pair) {
        return { x: pair[0] * T, y: pair[1] * T, w: T, h: T };
      });
      populateNormalRoom(r, floorNum);
    }

    return { rooms: rooms, list: list, startKey: start.key };
  }

  function populateNormalRoom(room, floorNum) {
    const count = clamp(2 + Math.floor(floorNum * 0.8) + Math.floor(Math.random() * 2), 2, 6);
    const types = floorNum === 1 ? ["skeleton", "skeleton", "wisp"] : ["skeleton", "wisp", "golem"];

    for (let i = 0; i < count; i++) {
      const t = types[Math.floor(Math.random() * types.length)];
      const spec = DATA.ENEMIES[t];
      const pos = pickSafeSpawn(room, spec.radius);
      room.enemies.push({
        type: t,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        hp: Math.round(spec.hp * (1 + (floorNum - 1) * 0.25)),
        maxHp: Math.round(spec.hp * (1 + (floorNum - 1) * 0.25)),
        speed: spec.speed,
        radius: spec.radius,
        fireTimer: randRange(0.9, spec.fireCooldown || 2.2),
        telegraph: 0,
        hitFlash: 0,
        facing: 1,
        seed: Math.random() * 10,
        score: spec.score
      });
    }
  }

  function populateBossRoom(room, floorNum) {
    const spec = DATA.BOSS.lancer;
    const maxHp = spec.hp + (floorNum - 1) * spec.hpPerFloor;
    room.enemies = [{
      type: "lancer",
      isBoss: true,
      name: spec.name,
      x: ROOM_W * 0.5,
      y: ROOM_H * 0.36,
      vx: 0,
      vy: 0,
      hp: maxHp,
      maxHp: maxHp,
      speed: spec.speed,
      radius: spec.radius,
      phase: "stalk",
      phaseTimer: 1.5,
      dashDirX: 0,
      dashDirY: 1,
      spearAngle: Math.PI * 0.5,
      hitFlash: 0,
      facing: 1,
      seed: 1,
      score: spec.score
    }];
  }

  function pickSafeSpawn(room, rad) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = randRange(T * 2.1, ROOM_W - T * 2.1);
      const y = randRange(T * 2.1, ROOM_H - T * 2.1);
      let ok = true;
      for (let i = 0; i < room.obstacles.length; i++) {
        const o = room.obstacles[i];
        if (x + rad + 8 > o.x && x - rad - 8 < o.x + o.w && y + rad + 8 > o.y && y - rad - 8 < o.y + o.h) {
          ok = false;
          break;
        }
      }
      if (ok) return { x: x, y: y };
    }
    return { x: ROOM_W * 0.5, y: ROOM_H * 0.5 };
  }

  function resolveCircleRect(ent, rx, ry, rw, rh) {
    const nearestX = clamp(ent.x, rx, rx + rw);
    const nearestY = clamp(ent.y, ry, ry + rh);
    const dx = ent.x - nearestX;
    const dy = ent.y - nearestY;
    const d2 = dx * dx + dy * dy;
    if (d2 >= ent.radius * ent.radius) return false;
    const d = Math.sqrt(d2);
    if (d > 0.0001) {
      const push = ent.radius - d;
      ent.x += (dx / d) * push;
      ent.y += (dy / d) * push;
    } else {
      ent.y -= ent.radius;
    }
    return true;
  }

  function pointInRect(px, py, rad, o) {
    return px + rad > o.x && px - rad < o.x + o.w && py + rad > o.y && py - rad < o.y + o.h;
  }

  // ---------- Engine State ----------
  let canvas = null;
  let ctx = null;
  let cb = {};
  let rafId = 0;
  let lastTime = 0;
  let elapsed = 0;
  let state = "title"; // 'title' | 'playing' | 'paused' | 'gameover'

  let viewW = 390;
  let viewH = 844;
  let dpr = 1;
  let roomScale = 0.55;
  let roomOffX = 0;
  let roomOffY = 0;

  let floorNum = 1;
  let score = 0;
  let kills = 0;
  let usedItems = {};
  let floorData = null;
  let currentRoom = null;
  let player = null;
  let playerShots = [];
  let enemyShots = [];
  let particles = [];
  let activeBombs = [];
  let transTimer = 0;
  let roomGrace = 0;
  let doorCooldown = 0;
  let lockToastCooldown = 0;
  let lastArrowKey = null;
  let shakeTimer = 0;
  let shakeMag = 0;
  let hitStop = 0;
  let minimapDirty = true;
  let hudAccum = 0;

  // Input state
  const keys = {};
  const touchMove = { id: null, ox: 0, oy: 0, x: 0, y: 0, vx: 0, vy: 0 };
  const touchAim = { id: null, ox: 0, oy: 0, x: 0, y: 0, vx: 0, vy: 0 };

  function createPlayer() {
    const base = DATA.PLAYER;
    return {
      x: ROOM_W * 0.5,
      y: ROOM_H * 0.5,
      vx: 0,
      vy: 0,
      radius: base.radius,
      hp: base.maxHp,
      maxHp: base.maxHp,
      speed: base.speed,
      damage: base.damage,
      fireRate: base.fireRate,
      shotSpeed: base.shotSpeed,
      range: base.range,
      shotScale: 1,
      fireCooldown: 0,
      bladeParity: 0,
      invuln: 0,
      facing: 1,
      moving: false,
      shards: 0,
      keys: base.startKeys || 0,
      bombs: base.startBombs || 1,
      twinShot: false,
      pierce: false,
      hasRhoAias: false,
      rhoAiasActive: false,
      activeCharge: base.activeMaxCharge,
      activeMaxCharge: base.activeMaxCharge,
      ubwTimer: 0,
      ubwVolleyTimer: 0,
      items: []
    };
  }

  function resize() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    viewW = Math.max(300, rect.width || window.innerWidth);
    viewH = Math.max(300, rect.height || window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isPortrait = viewH > viewW * 1.08;
    const padX = isPortrait ? 8 : 36;
    const topReserve = isPortrait ? 88 : 54;
    const botReserve = isPortrait ? 210 : 72;

    const availW = Math.max(220, viewW - padX * 2);
    const availH = Math.max(180, viewH - topReserve - botReserve);
    roomScale = Math.min(availW / ROOM_W, availH / ROOM_H);

    roomOffX = Math.floor((viewW - ROOM_W * roomScale) * 0.5);
    roomOffY = Math.floor(topReserve + (availH - ROOM_H * roomScale) * (isPortrait ? 0.3 : 0.5));
  }

  function spawnParticles(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = randRange(speed * 0.35, speed);
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: randRange(0.2, 0.42),
        maxLife: 0.42,
        color: color,
        size: randRange(2.5, 5.5)
      });
    }
  }

  function addShake(mag, dur) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTimer = Math.max(shakeTimer, dur);
  }

  function notifyHud(forceMap) {
    if (forceMap) minimapDirty = true;
    if (cb.onHudUpdate) cb.onHudUpdate(getSnapshot());
  }

  function enterRoom(key, entrySide) {
    const r = floorData.rooms[key];
    if (!r) return;
    currentRoom = r;
    r.visited = true;
    playerShots = [];
    enemyShots = [];
    particles = [];
    activeBombs = [];
    transTimer = 0.2;
    roomGrace = 0.55;
    doorCooldown = 0.35;

    if (player.hasRhoAias) player.rhoAiasActive = true;

    if (entrySide === "top") {
      player.x = ROOM_W * 0.5;
      player.y = T * 1.65;
    } else if (entrySide === "bottom") {
      player.x = ROOM_W * 0.5;
      player.y = ROOM_H - T * 1.65;
    } else if (entrySide === "left") {
      player.x = T * 1.65;
      player.y = ROOM_H * 0.5;
    } else if (entrySide === "right") {
      player.x = ROOM_W - T * 1.65;
      player.y = ROOM_H * 0.5;
    } else {
      player.x = ROOM_W * 0.5;
      player.y = ROOM_H * 0.5;
    }

    if (r.type === "boss" && !r.cleared && r.enemies.length === 0) {
      populateBossRoom(r, floorNum);
      AUDIO.play("doorLock");
      if (cb.onToast) cb.onToast("BOSS ROOM", "Defeat Lancer (Cú Chulainn)");
    } else if (!r.cleared && r.enemies.length > 0) {
      AUDIO.play("doorLock");
    }

    notifyHud(true);
  }

  function startFloor(num) {
    floorNum = num;
    floorData = generateFloor(floorNum, usedItems);
    enterRoom(floorData.startKey, null);
    if (cb.onFloorChange) cb.onFloorChange(floorNum);
    if (cb.onToast) {
      cb.onToast("FLOOR " + floorNum, floorNum === 1 ? "Fuyuki Ruins" : "Deeper Leyline");
    }
  }

  function startNewRun() {
    AUDIO.unlock();
    score = 0;
    kills = 0;
    usedItems = {};
    player = createPlayer();
    resetTouches();
    state = "playing";
    startFloor(1);
    notifyHud(true);
  }

  function resetTouches() {
    touchMove.id = null;
    touchMove.vx = 0;
    touchMove.vy = 0;
    touchAim.id = null;
    touchAim.vx = 0;
    touchAim.vy = 0;
  }

  function triggerNP() {
    if (state !== "playing" || !player) return;
    if (player.activeCharge < player.activeMaxCharge) return;
    player.activeCharge = 0;
    player.ubwTimer = 4.6;
    player.ubwVolleyTimer = 0;
    AUDIO.play("np");
    addShake(7, 0.25);
    fireRadialBlades(12, player.damage * 1.15);
    if (cb.onToast) cb.onToast("TRACE ON", "Unlimited Blade Works!");
    notifyHud(false);
  }

  function fireRadialBlades(count, dmg) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + elapsed * 0.4;
      playerShots.push({
        x: player.x + Math.cos(a) * 14,
        y: player.y + Math.sin(a) * 14,
        vx: Math.cos(a) * 460,
        vy: Math.sin(a) * 460,
        angle: a,
        damage: dmg,
        life: 0.95,
        radius: 9,
        scale: 1.08,
        kind: "ubw",
        pierce: true,
        hitIds: []
      });
    }
  }

  function firePlayerShot(ax, ay) {
    const len = Math.sqrt(ax * ax + ay * ay);
    if (len < 0.01) return;
    const dx = ax / len;
    const dy = ay / len;
    const baseAngle = Math.atan2(dy, dx);
    const rate = player.ubwTimer > 0 ? player.fireRate * 1.55 : player.fireRate;
    player.fireCooldown = 1 / rate;
    player.facing = dx >= 0 ? 1 : -1;

    const perpX = -dy;
    const perpY = dx;
    const laneOffsets = player.twinShot ? [-10, 10] : [0];
    for (let i = 0; i < laneOffsets.length; i++) {
      const off = laneOffsets[i];
      const variant = (player.bladeParity + i) % 2;
      playerShots.push({
        x: player.x + dx * 14 + perpX * off,
        y: player.y + dy * 14 + perpY * off,
        vx: dx * player.shotSpeed + player.vx * 0.22,
        vy: dy * player.shotSpeed + player.vy * 0.22,
        angle: baseAngle,
        damage: player.damage,
        life: player.range / player.shotSpeed,
        radius: 8 * player.shotScale,
        scale: player.shotScale,
        variant: variant,
        pierce: player.pierce,
        hitIds: []
      });
    }
    player.bladeParity = (player.bladeParity + 1) % 2;
    AUDIO.play("shoot");
  }

  function damagePlayer(amount) {
    if (!player || player.invuln > 0 || state !== "playing") return;
    if (player.hasRhoAias && player.rhoAiasActive) {
      player.rhoAiasActive = false;
      player.invuln = 1.0;
      AUDIO.play("aias");
      addShake(5, 0.15);
      spawnParticles(player.x, player.y, "#f06595", 14, 190);
      if (cb.onToast) cb.onToast("RHO AIAS", "Attack deflected!");
      notifyHud(false);
      return;
    }

    player.hp = Math.max(0, player.hp - amount);
    player.invuln = 1.15;
    hitStop = 0.04;
    addShake(8, 0.24);
    AUDIO.play("playerHurt");
    spawnParticles(player.x, player.y, "#e0314b", 12, 180);

    if (player.hp <= 0) {
      state = "gameover";
      const summary = { floor: floorNum, score: score, kills: kills, shards: player.shards };
      SAVE.recordRun(summary);
      resetTouches();
      if (cb.onGameOver) cb.onGameOver(summary);
    }
    notifyHud(false);
  }

  function spawnPickupAt(x, y, type) {
    const px = clamp(x, T + 22, ROOM_W - T - 22);
    const py = clamp(y, T + 22, ROOM_H - T - 22);
    currentRoom.pickups.push({ type: type, x: px, y: py, seed: Math.random() * 6 });
  }

  function spawnWeightedDrop(x, y, weights) {
    const picked = rollWeighted(weights);
    if (picked === "bundle") {
      spawnPickupAt(x - 18, y, rollWeighted(DATA.DROP_RATES.enemyWeights));
      spawnPickupAt(x + 18, y, rollWeighted(DATA.DROP_RATES.enemyWeights));
    } else {
      spawnPickupAt(x, y, picked);
    }
  }

  function killEnemyAt(ei) {
    const e = currentRoom.enemies[ei];
    if (!e) return;
    score += e.score;
    kills++;
    AUDIO.play("enemyDie");
    spawnParticles(e.x, e.y, e.isBoss ? "#ff6b6b" : "#ced4da", e.isBoss ? 26 : 12, e.isBoss ? 240 : 150);
    if (e.isBoss) {
      hitStop = 0.07;
      addShake(10, 0.35);
    } else if (Math.random() < DATA.DROP_RATES.enemyDropChance) {
      spawnWeightedDrop(e.x, e.y, DATA.DROP_RATES.enemyWeights);
    }
    currentRoom.enemies.splice(ei, 1);
    checkRoomCleared();
  }

  function placeBomb() {
    if (state !== "playing" || !player || player.bombs <= 0) return;
    player.bombs--;
    activeBombs.push({
      x: player.x,
      y: player.y,
      fuse: 1.55,
      maxFuse: 1.55,
      radius: 112,
      damage: 55
    });
    AUDIO.play("bombPlace");
    notifyHud(false);
  }

  function detonateBomb(bm) {
    AUDIO.play("explode");
    hitStop = 0.045;
    addShake(11, 0.3);
    spawnParticles(bm.x, bm.y, "#ff922b", 22, 240);
    spawnParticles(bm.x, bm.y, "#fff3bf", 10, 170);
    currentRoom.scorchMarks.push({ x: bm.x, y: bm.y, r: 44 });

    // Destroy nearby stone obstacles
    for (let i = currentRoom.obstacles.length - 1; i >= 0; i--) {
      const o = currentRoom.obstacles[i];
      const ocx = o.x + o.w * 0.5;
      const ocy = o.y + o.h * 0.5;
      if (dist(bm.x, bm.y, ocx, ocy) <= bm.radius + T * 0.42) {
        spawnParticles(ocx, ocy, "#868e96", 10, 160);
        currentRoom.obstacles.splice(i, 1);
        if (Math.random() < DATA.DROP_RATES.rockDropChance) {
          spawnWeightedDrop(ocx, ocy, DATA.DROP_RATES.rockWeights);
        }
      }
    }

    // Force open normal combat doors during combat (never skips Boss or Key-locked Relic rooms)
    if (!currentRoom.cleared && currentRoom.type === "normal" && !currentRoom.forcedOpen) {
      const midX = ROOM_W * 0.5;
      const midY = ROOM_H * 0.5;
      const doorPts = [
        { name: "top", x: midX, y: T * 0.5 },
        { name: "bottom", x: midX, y: ROOM_H - T * 0.5 },
        { name: "left", x: T * 0.5, y: midY },
        { name: "right", x: ROOM_W - T * 0.5, y: midY }
      ];
      for (let i = 0; i < doorPts.length; i++) {
        const dp = doorPts[i];
        if (currentRoom.doors[dp.name] && dist(bm.x, bm.y, dp.x, dp.y) <= bm.radius + T * 0.55) {
          currentRoom.forcedOpen = true;
          AUDIO.play("doorOpen");
          if (cb.onToast) cb.onToast("DOOR BREACHED", "Escape path opened!");
          break;
        }
      }
    }

    // Damage nearby enemies
    for (let ei = currentRoom.enemies.length - 1; ei >= 0; ei--) {
      const e = currentRoom.enemies[ei];
      if (dist(bm.x, bm.y, e.x, e.y) <= bm.radius + e.radius) {
        e.hp -= bm.damage;
        e.hitFlash = 0.14;
        if (e.hp <= 0) killEnemyAt(ei);
      }
    }

    // Self-damage like classic Isaac bombs
    if (dist(bm.x, bm.y, player.x, player.y) <= bm.radius * 0.78 + player.radius) {
      damagePlayer(1);
    }
    notifyHud(false);
  }

  function tryEnterDoor(destKey, entrySide) {
    const dest = floorData.rooms[destKey];
    if (!dest) return false;
    if (dest.locked) {
      if (player.keys > 0) {
        player.keys--;
        dest.locked = false;
        AUDIO.play("unlock");
        if (cb.onToast) cb.onToast("RELIC UNLOCKED", "Spent 1 Mystic Key");
        enterRoom(destKey, entrySide);
        return true;
      }
      if (lockToastCooldown <= 0) {
        lockToastCooldown = 1.2;
        AUDIO.play("locked");
        if (cb.onToast) cb.onToast("LOCKED", "Needs 1 Mystic Key");
      }
      doorCooldown = 0.25;
      return false;
    }
    enterRoom(destKey, entrySide);
    return true;
  }

  function checkRoomCleared() {
    if (currentRoom.cleared || currentRoom.enemies.length > 0) return;
    currentRoom.cleared = true;
    AUDIO.play("doorOpen");

    if (player.activeCharge < player.activeMaxCharge) {
      player.activeCharge++;
    }

    if (currentRoom.type === "boss") {
      const reward = randItem(DATA.ITEMS, usedItems);
      usedItems[reward.id] = true;
      currentRoom.pedestal = {
        x: ROOM_W * 0.5,
        y: ROOM_H * 0.5 - 56,
        item: reward
      };
      currentRoom.portal = {
        x: ROOM_W * 0.5,
        y: ROOM_H * 0.5 + 78,
        grace: 0.9
      };
      if (cb.onToast) cb.onToast("LANCER DEFEATED", "Claim relic & enter the Grail!");
      AUDIO.play("portal");
    } else if (Math.random() < DATA.DROP_RATES.roomClearChance) {
      spawnWeightedDrop(ROOM_W * 0.5, ROOM_H * 0.5, DATA.DROP_RATES.roomClearWeights);
    }

    notifyHud(true);
  }

  function readMoveVector() {
    let mx = 0;
    let my = 0;
    if (touchMove.id !== null) {
      mx = touchMove.vx;
      my = touchMove.vy;
    } else {
      if (keys.KeyA) mx -= 1;
      if (keys.KeyD) mx += 1;
      if (keys.KeyW) my -= 1;
      if (keys.KeyS) my += 1;
      const len = Math.sqrt(mx * mx + my * my);
      if (len > 1) { mx /= len; my /= len; }
    }
    return { x: mx, y: my };
  }

  function readAimVector() {
    if (touchAim.id !== null) {
      const len = Math.sqrt(touchAim.vx * touchAim.vx + touchAim.vy * touchAim.vy);
      if (len > 0.22) {
        if (Math.abs(touchAim.vx) >= Math.abs(touchAim.vy)) {
          return { x: touchAim.vx >= 0 ? 1 : -1, y: 0 };
        }
        return { x: 0, y: touchAim.vy >= 0 ? 1 : -1 };
      }
      return null;
    }
    if (lastArrowKey && keys[lastArrowKey]) {
      if (lastArrowKey === "ArrowLeft") return { x: -1, y: 0 };
      if (lastArrowKey === "ArrowRight") return { x: 1, y: 0 };
      if (lastArrowKey === "ArrowUp") return { x: 0, y: -1 };
      if (lastArrowKey === "ArrowDown") return { x: 0, y: 1 };
    }
    if (keys.ArrowLeft) return { x: -1, y: 0 };
    if (keys.ArrowRight) return { x: 1, y: 0 };
    if (keys.ArrowUp) return { x: 0, y: -1 };
    if (keys.ArrowDown) return { x: 0, y: 1 };
    return null;
  }

  function update(dt) {
    if (state !== "playing") return;

    elapsed += dt;
    if (transTimer > 0) transTimer = Math.max(0, transTimer - dt);
    if (roomGrace > 0) roomGrace = Math.max(0, roomGrace - dt);
    if (doorCooldown > 0) doorCooldown = Math.max(0, doorCooldown - dt);
    if (lockToastCooldown > 0) lockToastCooldown = Math.max(0, lockToastCooldown - dt);
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
    if (hitStop > 0) {
      hitStop = Math.max(0, hitStop - dt);
      return;
    }

    // Player movement
    const mv = readMoveVector();
    player.vx = mv.x * player.speed;
    player.vy = mv.y * player.speed;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.moving = Math.abs(mv.x) > 0.08 || Math.abs(mv.y) > 0.08;
    if (Math.abs(mv.x) > 0.1) player.facing = mv.x >= 0 ? 1 : -1;

    // Room wall bounds (allow entering open door slots!)
    const midX = ROOM_W * 0.5;
    const midY = ROOM_H * 0.5;
    const inHorzDoor = Math.abs(player.y - midY) < T * 0.65;
    const inVertDoor = Math.abs(player.x - midX) < T * 0.65;

    const minX = T + player.radius;
    const maxX = ROOM_W - T - player.radius;
    const minY = T + player.radius;
    const maxY = ROOM_H - T - player.radius;

    const canUseDoors = currentRoom.cleared || currentRoom.forcedOpen;
    if (canUseDoors && doorCooldown <= 0) {
      if (inVertDoor && currentRoom.doors.top && player.y <= minY + 10) {
        if (tryEnterDoor(currentRoom.doors.top, "bottom")) return;
      }
      if (inVertDoor && currentRoom.doors.bottom && player.y >= maxY - 10) {
        if (tryEnterDoor(currentRoom.doors.bottom, "top")) return;
      }
      if (inHorzDoor && currentRoom.doors.left && player.x <= minX + 10) {
        if (tryEnterDoor(currentRoom.doors.left, "right")) return;
      }
      if (inHorzDoor && currentRoom.doors.right && player.x >= maxX - 10) {
        if (tryEnterDoor(currentRoom.doors.right, "left")) return;
      }
    }

    player.x = clamp(player.x, minX, maxX);
    player.y = clamp(player.y, minY, maxY);

    for (let i = 0; i < currentRoom.obstacles.length; i++) {
      const o = currentRoom.obstacles[i];
      resolveCircleRect(player, o.x, o.y, o.w, o.h);
    }

    // Cooldowns & UBW surge
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (player.fireCooldown > 0) player.fireCooldown = Math.max(0, player.fireCooldown - dt);
    if (player.ubwTimer > 0) {
      player.ubwTimer = Math.max(0, player.ubwTimer - dt);
      player.ubwVolleyTimer -= dt;
      if (player.ubwVolleyTimer <= 0) {
        player.ubwVolleyTimer = 0.85;
        fireRadialBlades(6, player.damage * 0.75);
      }
    }

    // Shooting
    const aim = readAimVector();
    if (aim && player.fireCooldown <= 0) {
      firePlayerShot(aim.x, aim.y);
    }

    // Update player projectiles
    for (let i = playerShots.length - 1; i >= 0; i--) {
      const b = playerShots[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += (b.kind === "ubw" || b.pierce ? 0 : 12 * dt);
      b.life -= dt;

      let remove = b.life <= 0 || b.x < T || b.x > ROOM_W - T || b.y < T || b.y > ROOM_H - T;
      if (!remove) {
        for (let oi = 0; oi < currentRoom.obstacles.length; oi++) {
          if (pointInRect(b.x, b.y, b.radius * 0.6, currentRoom.obstacles[oi])) {
            spawnParticles(b.x, b.y, "#cbd5e1", 3, 90);
            remove = true;
            break;
          }
        }
      }

      if (!remove) {
        for (let ei = currentRoom.enemies.length - 1; ei >= 0; ei--) {
          const e = currentRoom.enemies[ei];
          if (b.pierce && b.hitIds.indexOf(e) !== -1) continue;
          if (dist(b.x, b.y, e.x, e.y) <= b.radius + e.radius) {
            e.hp -= b.damage;
            e.hitFlash = 0.09;
            AUDIO.play("hit");
            spawnParticles(b.x, b.y, e.isBoss ? "#ff8787" : "#ffe066", 4, 120);
            if (b.pierce) {
              b.hitIds.push(e);
            } else {
              remove = true;
            }
            if (e.hp <= 0) {
              killEnemyAt(ei);
            }
            if (remove) break;
          }
        }
      }

      if (remove) playerShots.splice(i, 1);
    }

    // Update enemies
    updateEnemies(dt);

    // Update enemy projectiles
    for (let i = enemyShots.length - 1; i >= 0; i--) {
      const s = enemyShots[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;

      let remove = s.life <= 0 || s.x < T || s.x > ROOM_W - T || s.y < T || s.y > ROOM_H - T;
      if (!remove) {
        for (let oi = 0; oi < currentRoom.obstacles.length; oi++) {
          if (pointInRect(s.x, s.y, s.radius * 0.7, currentRoom.obstacles[oi])) {
            remove = true;
            break;
          }
        }
      }
      if (!remove && dist(s.x, s.y, player.x, player.y) < s.radius + player.radius - 2) {
        damagePlayer(1);
        remove = true;
      }
      if (remove) enemyShots.splice(i, 1);
    }

    // Active lit bombs
    for (let i = activeBombs.length - 1; i >= 0; i--) {
      const bm = activeBombs[i];
      bm.fuse -= dt;
      if (bm.fuse <= 0) {
        activeBombs.splice(i, 1);
        detonateBomb(bm);
      }
    }

    // Pickups
    for (let i = currentRoom.pickups.length - 1; i >= 0; i--) {
      const pk = currentRoom.pickups[i];
      if (dist(player.x, player.y, pk.x, pk.y) < player.radius + 18) {
        if (pk.type === "heart") {
          if (player.hp < player.maxHp) {
            player.hp = Math.min(player.maxHp, player.hp + 2);
            AUDIO.play("pickup");
            currentRoom.pickups.splice(i, 1);
            notifyHud(false);
          }
        } else if (pk.type === "key") {
          player.keys += 1;
          score += 20;
          AUDIO.play("pickup");
          currentRoom.pickups.splice(i, 1);
          notifyHud(false);
        } else if (pk.type === "bomb") {
          player.bombs += 1;
          score += 20;
          AUDIO.play("pickup");
          currentRoom.pickups.splice(i, 1);
          notifyHud(false);
        } else {
          player.shards += 1;
          score += 15;
          AUDIO.play("pickup");
          currentRoom.pickups.splice(i, 1);
          notifyHud(false);
        }
      }
    }

    // Pedestal Item
    if (currentRoom.pedestal) {
      const pd = currentRoom.pedestal;
      if (dist(player.x, player.y, pd.x, pd.y) < player.radius + 24) {
        pd.item.apply(player);
        player.items.push(pd.item);
        score += 75;
        AUDIO.play("item");
        spawnParticles(pd.x, pd.y, pd.item.color, 18, 170);
        if (cb.onToast) cb.onToast(pd.item.name, pd.item.tag);
        currentRoom.pedestal = null;
        notifyHud(false);
      }
    }

    // Boss Descent Portal
    if (currentRoom.portal) {
      if (currentRoom.portal.grace > 0) {
        currentRoom.portal.grace = Math.max(0, currentRoom.portal.grace - dt);
      } else if (dist(player.x, player.y, currentRoom.portal.x, currentRoom.portal.y) < player.radius + 24) {
        AUDIO.play("portal");
        score += 150;
        startFloor(floorNum + 1);
        return;
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    hudAccum += dt;
    if (hudAccum >= 0.1) {
      hudAccum = 0;
      notifyHud(false);
    }
  }

  function updateEnemies(dt) {
    const canAct = roomGrace <= 0;
    for (let i = 0; i < currentRoom.enemies.length; i++) {
      const e = currentRoom.enemies[i];
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      e.facing = dx >= 0 ? 1 : -1;

      if (e.isBoss) {
        updateLancerBoss(e, dx, dy, d, dt, canAct);
      } else if (e.type === "skeleton") {
        if (canAct) {
          e.x += (dx / d) * e.speed * dt;
          e.y += (dy / d) * e.speed * dt;
        }
      } else if (e.type === "wisp") {
        if (canAct) {
          const desired = 195;
          const moveSign = d > desired + 25 ? 1 : d < desired - 25 ? -0.7 : 0;
          e.x += ((dx / d) * moveSign + Math.cos(elapsed * 2 + e.seed) * 0.45) * e.speed * dt;
          e.y += ((dy / d) * moveSign + Math.sin(elapsed * 2 + e.seed) * 0.45) * e.speed * dt;

          e.fireTimer -= dt;
          if (e.fireTimer <= 0.35) e.telegraph = 0.35;
          if (e.fireTimer <= 0) {
            e.fireTimer = DATA.ENEMIES.wisp.fireCooldown;
            e.telegraph = 0;
            spawnEnemyShot(e.x, e.y, Math.atan2(dy, dx), DATA.ENEMIES.wisp.shotSpeed, "#c59bff", 7);
          }
        }
      } else if (e.type === "golem") {
        if (canAct) {
          e.x += (dx / d) * e.speed * dt;
          e.y += (dy / d) * e.speed * dt;
          e.fireTimer -= dt;
          if (e.fireTimer <= 0.45) e.telegraph = 0.45;
          if (e.fireTimer <= 0) {
            e.fireTimer = DATA.ENEMIES.golem.fireCooldown;
            e.telegraph = 0;
            const baseA = Math.atan2(dy, dx);
            for (let k = -1; k <= 1; k++) {
              spawnEnemyShot(e.x, e.y, baseA + k * 0.28, DATA.ENEMIES.golem.shotSpeed, "#ff8787", 8);
            }
          }
        }
      }

      // Soft separation between enemies
      for (let j = i + 1; j < currentRoom.enemies.length; j++) {
        const o = currentRoom.enemies[j];
        const sx = o.x - e.x;
        const sy = o.y - e.y;
        const sd = Math.sqrt(sx * sx + sy * sy) || 0.1;
        const minD = e.radius + o.radius;
        if (sd < minD) {
          const push = (minD - sd) * 0.45;
          e.x -= (sx / sd) * push;
          e.y -= (sy / sd) * push;
          o.x += (sx / sd) * push;
          o.y += (sy / sd) * push;
        }
      }

      e.x = clamp(e.x, T + e.radius, ROOM_W - T - e.radius);
      e.y = clamp(e.y, T + e.radius, ROOM_H - T - e.radius);
      if (e.type !== "wisp") {
        for (let oi = 0; oi < currentRoom.obstacles.length; oi++) {
          const ob = currentRoom.obstacles[oi];
          resolveCircleRect(e, ob.x, ob.y, ob.w, ob.h);
        }
      }

      // Contact damage
      if (canAct && dist(e.x, e.y, player.x, player.y) < e.radius + player.radius - 3) {
        damagePlayer(1);
      }
    }
  }

  function updateLancerBoss(b, dx, dy, d, dt, canAct) {
    if (!canAct) {
      b.spearAngle = Math.atan2(dy, dx);
      return;
    }

    b.phaseTimer -= dt;
    const toPlayer = Math.atan2(dy, dx);

    if (b.phase === "stalk") {
      b.spearAngle = toPlayer;
      b.x += (dx / d) * b.speed * dt;
      b.y += (dy / d) * b.speed * dt;
      if (b.phaseTimer <= 0) {
        const roll = Math.random();
        if (roll < 0.52) {
          b.phase = "windup";
          b.phaseTimer = 0.58;
          b.dashDirX = dx / d;
          b.dashDirY = dy / d;
          b.spearAngle = toPlayer;
        } else {
          b.phase = "throw";
          b.phaseTimer = 0.55;
          b.spearAngle = toPlayer;
          AUDIO.play("bossThrow");
          const fan = floorNum >= 2 ? 5 : 3;
          const half = Math.floor(fan / 2);
          for (let k = -half; k <= half; k++) {
            spawnEnemyShot(b.x, b.y, toPlayer + k * 0.24, 300, "#ff4d6d", 8, "spear");
          }
        }
      }
    } else if (b.phase === "windup") {
      if (b.phaseTimer <= 0) {
        b.phase = "dash";
        b.phaseTimer = 0.42;
        AUDIO.play("bossDash");
        addShake(4, 0.14);
      }
    } else if (b.phase === "dash") {
      b.x += b.dashDirX * 430 * dt;
      b.y += b.dashDirY * 430 * dt;
      if (b.phaseTimer <= 0) {
        b.phase = "ring";
        b.phaseTimer = 0.4;
        // Close-range burst
        if (d < 170) {
          for (let i = 0; i < 8; i++) {
            spawnEnemyShot(b.x, b.y, (i / 8) * Math.PI * 2, 210, "#ff6b6b", 7);
          }
        }
      }
    } else if (b.phase === "throw" || b.phase === "ring") {
      if (b.phaseTimer <= 0) {
        b.phase = "stalk";
        b.phaseTimer = 1.25;
      }
    }
  }

  function spawnEnemyShot(x, y, angle, speed, color, radius, kind) {
    enemyShots.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle: angle,
      color: color,
      radius: radius,
      kind: kind || "orb",
      life: 3.0
    });
  }

  // ---------- Rendering ----------
  function render() {
    ctx.clearRect(0, 0, viewW, viewH);

    // Subtle outer ambient fill
    ctx.fillStyle = player && player.ubwTimer > 0 ? "#1f0e10" : "#0c0c12";
    ctx.fillRect(0, 0, viewW, viewH);

    if (!currentRoom || !player) return;

    let sx = 0;
    let sy = 0;
    if (shakeTimer > 0) {
      sx = randRange(-shakeMag, shakeMag);
      sy = randRange(-shakeMag, shakeMag);
    }

    ctx.save();
    ctx.translate(roomOffX + sx, roomOffY + sy);
    ctx.scale(roomScale, roomScale);

    // 1 single drawImage for pre-baked room floor/walls
    ctx.drawImage(ART.getRoomBackdrop(currentRoom.type), 0, 0);

    // Scorch decals from detonated Broken Phantasms
    for (let i = 0; i < currentRoom.scorchMarks.length; i++) {
      ART.drawBlastMark(ctx, currentRoom.scorchMarks[i]);
    }

    // UBW crimson sky/gear tint overlay when active
    if (player.ubwTimer > 0) {
      ctx.fillStyle = "rgba(180, 42, 24, 0.16)";
      ctx.fillRect(T, T, ROOM_W - T * 2, ROOM_H - T * 2);
    }

    // Doors
    const midX = ROOM_W * 0.5;
    const midY = ROOM_H * 0.5;
    for (let i = 0; i < DIRS.length; i++) {
      const dir = DIRS[i];
      const destKey = currentRoom.doors[dir.name];
      if (!destKey) continue;
      const dest = floorData.rooms[destKey];
      let cx = midX;
      let cy = midY;
      if (dir.name === "top") cy = T * 0.5;
      else if (dir.name === "bottom") cy = ROOM_H - T * 0.5;
      else if (dir.name === "left") cx = T * 0.5;
      else if (dir.name === "right") cx = ROOM_W - T * 0.5;
      ART.drawDoor(ctx, dir.name, cx, cy, (currentRoom.cleared || currentRoom.forcedOpen) && !dest.locked, dest.type, dest.locked);
    }

    // Obstacles
    for (let i = 0; i < currentRoom.obstacles.length; i++) {
      const o = currentRoom.obstacles[i];
      ART.drawObstacle(ctx, o.x, o.y, o.w, o.h, currentRoom.type);
    }

    // Portal & Pedestal
    if (currentRoom.portal) {
      ART.drawPortal(ctx, currentRoom.portal.x, currentRoom.portal.y, elapsed);
    }
    if (currentRoom.pedestal) {
      ART.drawPedestal(ctx, currentRoom.pedestal.item, currentRoom.pedestal.x, currentRoom.pedestal.y, elapsed);
    }

    // Pickups
    for (let i = 0; i < currentRoom.pickups.length; i++) {
      ART.drawPickup(ctx, currentRoom.pickups[i], elapsed);
    }

    // Lit Broken Phantasm bombs
    for (let i = 0; i < activeBombs.length; i++) {
      ART.drawPlacedBomb(ctx, activeBombs[i], elapsed);
    }

    // Lancer dash telegraph line
    for (let i = 0; i < currentRoom.enemies.length; i++) {
      const e = currentRoom.enemies[i];
      if (e.isBoss && e.phase === "windup") {
        ctx.strokeStyle = "rgba(255, 77, 109, 0.75)";
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + e.dashDirX * 260, e.y + e.dashDirY * 260);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Enemies
    for (let i = 0; i < currentRoom.enemies.length; i++) {
      ART.drawEnemy(ctx, currentRoom.enemies[i], elapsed);
    }

    // Player
    ART.drawArcher(ctx, player, elapsed);

    // Player projectiles
    for (let i = 0; i < playerShots.length; i++) {
      ART.drawBladeProjectile(ctx, playerShots[i]);
    }

    // Enemy projectiles
    for (let i = 0; i < enemyShots.length; i++) {
      const s = enemyShots[i];
      ctx.save();
      ctx.translate(s.x, s.y);
      if (s.kind === "spear") {
        ctx.rotate(s.angle);
        ctx.fillStyle = s.color;
        ctx.strokeStyle = "#fff5f5";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(-10, -4);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-10, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = s.color;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Particles
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Room enter fade
    if (transTimer > 0) {
      ctx.fillStyle = "rgba(8, 8, 14, " + (transTimer / 0.2 * 0.55) + ")";
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    }

    ctx.restore();

    // Floating virtual stick indicators (always crisp & thumb-friendly on Android)
    if (state === "playing") {
      renderTouchSticks();
    }
  }

  function renderTouchSticks() {
    const isPortrait = viewH > viewW * 1.08;
    const baseY = viewH - (isPortrait ? 112 : 96);
    const leftBaseX = isPortrait ? Math.max(72, viewW * 0.22) : Math.max(82, viewW * 0.12);
    const rightBaseX = isPortrait ? Math.min(viewW - 72, viewW * 0.78) : Math.min(viewW - 82, viewW * 0.88);

    drawStick(touchMove, leftBaseX, baseY, "rgba(56, 214, 232, 0.35)", "MOVE");
    drawStick(touchAim, rightBaseX, baseY, "rgba(224, 49, 75, 0.38)", "4-WAY");
    const ax = touchAim.id !== null ? touchAim.ox : rightBaseX;
    const ay = touchAim.id !== null ? touchAim.oy : baseY;
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay - 46); ctx.lineTo(ax, ay - 36);
    ctx.moveTo(ax, ay + 36); ctx.lineTo(ax, ay + 46);
    ctx.moveTo(ax - 46, ay); ctx.lineTo(ax - 36, ay);
    ctx.moveTo(ax + 36, ay); ctx.lineTo(ax + 46, ay);
    ctx.stroke();
    ctx.restore();
  }

  function drawStick(st, gx, gy, activeCol, label) {
    const active = st.id !== null;
    const cx = active ? st.ox : gx;
    const cy = active ? st.oy : gy;
    const kx = active ? st.x : gx;
    const ky = active ? st.y : gy;

    ctx.save();
    ctx.strokeStyle = active ? activeCol : "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    ctx.fillStyle = active ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.02)";
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = active ? activeCol : "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.arc(kx, ky, 18, 0, Math.PI * 2);
    ctx.fill();

    if (!active) {
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.font = "700 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, cx, cy + 56);
    }
    ctx.restore();
  }

  // ---------- Loop ----------
  function frame(now) {
    if (!lastTime) lastTime = now;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    update(dt);
    render();

    rafId = requestAnimationFrame(frame);
  }

  // ---------- Input Handlers ----------
  const STICK_MAX = 42;

  function onTouchStart(e) {
    if (state !== "playing") return;
    AUDIO.unlock();
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const lx = t.clientX - rect.left;
      const ly = t.clientY - rect.top;
      if (lx < rect.width * 0.5 && touchMove.id === null) {
        touchMove.id = t.identifier;
        touchMove.ox = lx;
        touchMove.oy = ly;
        touchMove.x = lx;
        touchMove.y = ly;
        touchMove.vx = 0;
        touchMove.vy = 0;
      } else if (lx >= rect.width * 0.5 && touchAim.id === null) {
        touchAim.id = t.identifier;
        touchAim.ox = lx;
        touchAim.oy = ly;
        touchAim.x = lx;
        touchAim.y = ly;
        touchAim.vx = 0;
        touchAim.vy = 0;
      }
    }
  }

  function updateStickTouch(st, lx, ly) {
    const dx = lx - st.ox;
    const dy = ly - st.oy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > STICK_MAX) {
      st.x = st.ox + (dx / d) * STICK_MAX;
      st.y = st.oy + (dy / d) * STICK_MAX;
      st.vx = dx / d;
      st.vy = dy / d;
    } else {
      st.x = lx;
      st.y = ly;
      st.vx = dx / STICK_MAX;
      st.vy = dy / STICK_MAX;
    }
  }

  function onTouchMove(e) {
    if (state !== "playing") return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const lx = t.clientX - rect.left;
      const ly = t.clientY - rect.top;
      if (t.identifier === touchMove.id) updateStickTouch(touchMove, lx, ly);
      else if (t.identifier === touchAim.id) updateStickTouch(touchAim, lx, ly);
    }
  }

  function onTouchEnd(e) {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === touchMove.id) {
        touchMove.id = null;
        touchMove.vx = 0;
        touchMove.vy = 0;
      } else if (t.identifier === touchAim.id) {
        touchAim.id = null;
        touchAim.vx = 0;
        touchAim.vy = 0;
      }
    }
  }

  function onKeyDown(e) {
    keys[e.code] = true;
    if (e.code === "ArrowLeft" || e.code === "ArrowRight" || e.code === "ArrowUp" || e.code === "ArrowDown") {
      lastArrowKey = e.code;
    }
    if (e.code === "Space") {
      if (state === "playing") {
        e.preventDefault();
        triggerNP();
      }
    } else if (e.code === "KeyB" || e.code === "KeyE") {
      if (state === "playing") placeBomb();
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (state === "playing" || state === "paused") togglePause();
    }
  }

  function onKeyUp(e) {
    keys[e.code] = false;
  }

  function togglePause(force) {
    if (state !== "playing" && state !== "paused") return;
    const nextPaused = typeof force === "boolean" ? force : state === "playing";
    state = nextPaused ? "paused" : "playing";
    if (nextPaused) resetTouches();
    AUDIO.play("ui");
    if (cb.onPauseChange) cb.onPauseChange(nextPaused, getSnapshot());
  }

  function returnToTitle() {
    state = "title";
    resetTouches();
    if (cb.onPauseChange) cb.onPauseChange(false, getSnapshot());
  }

  function getSnapshot() {
    let boss = null;
    if (currentRoom) {
      for (let i = 0; i < currentRoom.enemies.length; i++) {
        if (currentRoom.enemies[i].isBoss) {
          boss = currentRoom.enemies[i];
          break;
        }
      }
    }
    const mapFlag = minimapDirty;
    minimapDirty = false;
    return {
      state: state,
      floor: floorNum,
      score: score,
      kills: kills,
      hp: player ? player.hp : 0,
      maxHp: player ? player.maxHp : 6,
      shards: player ? player.shards : 0,
      keys: player ? player.keys : 0,
      bombs: player ? player.bombs : 0,
      damage: player ? Math.round(player.damage) : 0,
      fireRate: player ? player.fireRate.toFixed(1) : "0.0",
      activeCharge: player ? player.activeCharge : 0,
      activeMaxCharge: player ? player.activeMaxCharge : 3,
      hasRhoAias: player ? (player.hasRhoAias && player.rhoAiasActive) : false,
      items: player ? player.items.map(function (it) { return it.name; }) : [],
      boss: boss ? { name: boss.name, hp: boss.hp, maxHp: boss.maxHp } : null,
      minimapDirty: mapFlag,
      minimap: floorData && currentRoom ? {
        rooms: floorData.list.map(function (r) {
          return { gx: r.gx, gy: r.gy, type: r.type, visited: r.visited, current: r === currentRoom };
        })
      } : null
    };
  }

  const GameEngine = {
    init: function (canvasEl, callbacks) {
      canvas = canvasEl;
      ctx = canvas.getContext("2d");
      cb = callbacks || {};

      // Warm up backdrops once
      ART.getRoomBackdrop("start");
      ART.getRoomBackdrop("normal");
      ART.getRoomBackdrop("treasure");
      ART.getRoomBackdrop("boss");

      resize();
      window.addEventListener("resize", resize);
      window.addEventListener("orientationchange", resize);
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      canvas.addEventListener("touchstart", onTouchStart, { passive: false });
      canvas.addEventListener("touchmove", onTouchMove, { passive: false });
      canvas.addEventListener("touchend", onTouchEnd, { passive: false });
      canvas.addEventListener("touchcancel", onTouchEnd, { passive: false });

      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    },

    startNewRun: startNewRun,
    togglePause: togglePause,
    returnToTitle: returnToTitle,
    triggerNP: triggerNP,
    placeBomb: placeBomb,
    getSnapshot: getSnapshot,
    getState: function () { return state; },
    resize: resize
  };

  window.GameEngine = GameEngine;
})();
