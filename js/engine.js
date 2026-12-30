/* TRACE ON: Fuyuki Sanctum — Core Gameplay Engine
 * Fixed-clamped loop (dt <= 0.05s), Isaac-style dead-end floor generator,
 * twin-stick pointerId controls (zero left/right hand swapping),
 * Archer combat (Kanshou/Bakuya + Overedge + Step + Caladbolg II + UBW),
 * enemy steering & telegraphed bosses, auto-save on room/visibility loss.
 */
(function (global) {
  'use strict';

  var D = global.DATA;
  var ROOM = D.ROOM;
  var Save = global.Save;
  var Art = global.Art;

  var canvas = null;
  var ctx = null;
  var minimapCanvas = null;
  var minimapCtx = null;

  var callbacks = {
    onHudUpdate: function () {},
    onToast: function () {},
    onRunEnd: function () {},
    onPauseChange: function () {}
  };

  // Screen & adaptive viewport transform
  var viewW = 360;
  var viewH = 640;
  var dpr = 1;
  var roomScale = 1;
  var roomOffX = 0;
  var roomOffY = 0;

  // Game loop state
  var rafId = 0;
  var lastTime = 0;
  var running = false;
  var paused = false;
  var simTime = 0;
  var hitstop = 0;
  var shakeTime = 0;
  var shakeMag = 0;
  var fadeAlpha = 0;
  var fpsEst = 60;

  // Active run state
  var run = null;

  // Input state (strict pointerId isolation so sticks NEVER swap hands!)
  var keys = {};
  var moveStick = { id: null, startX: 0, startY: 0, dx: 0, dy: 0, active: false };
  var aimStick = { id: null, startX: 0, startY: 0, dx: 0, dy: 0, active: false };
  var mouseAim = { active: false, x: 0, y: 0 };

  // Dynamic UI element references updated lightly for sticks/cooldowns
  var uiRefs = {};

  // Persistent offscreen battle decal layer (cleared on room change, 0 ongoing GC cost)
  var decalCanvas = null;
  var decalCtx = null;

  function ensureDecalLayer() {
    if (!decalCanvas) {
      decalCanvas = document.createElement('canvas');
      decalCanvas.width = ROOM.W;
      decalCanvas.height = ROOM.H;
      decalCtx = decalCanvas.getContext('2d');
    }
  }

  function clearDecals() {
    ensureDecalLayer();
    decalCtx.clearRect(0, 0, ROOM.W, ROOM.H);
  }

  function stampScorch(x, y, radius) {
    ensureDecalLayer();
    var r = Math.min(82, radius * 0.62);
    var g = decalCtx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(10, 6, 16, 0.62)');
    g.addColorStop(0.55, 'rgba(42, 18, 56, 0.34)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    decalCtx.fillStyle = g;
    decalCtx.beginPath(); decalCtx.arc(x, y, r, 0, Math.PI * 2); decalCtx.fill();
    decalCtx.strokeStyle = 'rgba(198, 128, 255, 0.22)';
    decalCtx.lineWidth = 1.6;
    for (var i = 0; i < 6; i++) {
      var a = (i * Math.PI) / 3 + randRange(-0.25, 0.25);
      decalCtx.beginPath();
      decalCtx.moveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8);
      decalCtx.lineTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85);
      decalCtx.stroke();
    }
  }

  function stampSplatter(x, y, color, count, spread) {
    ensureDecalLayer();
    decalCtx.save();
    decalCtx.fillStyle = color;
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var d = Math.random() * spread;
      var rx = randRange(2.5, 6.5);
      var ry = randRange(2.0, 5.2);
      decalCtx.globalAlpha = randRange(0.22, 0.44);
      decalCtx.beginPath();
      decalCtx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, rx, ry, a, 0, Math.PI * 2);
      decalCtx.fill();
    }
    decalCtx.restore();
  }

  function randRange(a, b) {
    return a + Math.random() * (b - a);
  }

  function randInt(a, b) {
    return Math.floor(randRange(a, b + 1));
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  function roomKey(gx, gy) {
    return gx + ',' + gy;
  }

  function getFloorTheme(floorNum) {
    var idx = ((floorNum - 1) % D.FLOORS.length);
    return D.FLOORS[idx];
  }

  function getAscensionMult(floorNum, asc) {
    return 1 + (floorNum - 1) * 0.24 + asc * 0.35;
  }

  // ---------- Isaac-Style Dead-End Tree Floor Generator ----------
  function buildFloor(floorNum, ownedItemIds) {
    var theme = getFloorTheme(floorNum);
    var targetCount = theme.roomCount + Math.min(3, Math.floor((floorNum - 1) / 3));
    var grid = {};
    var order = [];
    var dirs = [
      { k: 'N', dx: 0, dy: -1, opp: 'S' },
      { k: 'S', dx: 0, dy: 1, opp: 'N' },
      { k: 'E', dx: 1, dy: 0, opp: 'W' },
      { k: 'W', dx: -1, dy: 0, opp: 'E' }
    ];

    function addRoom(gx, gy) {
      var k = roomKey(gx, gy);
      if (grid[k]) return grid[k];
      var r = {
        key: k,
        gx: gx,
        gy: gy,
        type: 'combat',
        doors: {},
        visited: false,
        cleared: false,
        templateId: pick(D.ROOM_TEMPLATES).id,
        packIndex: randInt(0, D.ENCOUNTER_PACKS.length - 1),
        urns: [],
        pickups: [],
        pedestals: [],
        stairs: false
      };
      grid[k] = r;
      order.push(r);
      return r;
    }

    var start = addRoom(0, 0);
    start.type = 'start';
    start.visited = true;
    start.cleared = true;
    start.templateId = 'open';

    function neighborCount(gx, gy) {
      var n = 0;
      for (var i = 0; i < dirs.length; i++) {
        if (grid[roomKey(gx + dirs[i].dx, gy + dirs[i].dy)]) n++;
      }
      return n;
    }

    var guard = 0;
    while (order.length < targetCount && guard < 240) {
      guard++;
      var base = pick(order);
      var d = pick(dirs);
      var nx = base.gx + d.dx;
      var ny = base.gy + d.dy;
      if (grid[roomKey(nx, ny)]) continue;
      // Avoid dense 2x2 loops so dead-end rooms stay authentic to Isaac
      if (neighborCount(nx, ny) > 1) continue;
      if (Math.abs(nx) > 4 || Math.abs(ny) > 3) continue;
      addRoom(nx, ny);
    }

    // Link adjacent rooms bidirectionally
    order.forEach(function (r) {
      dirs.forEach(function (d) {
        var nk = roomKey(r.gx + d.dx, r.gy + d.dy);
        if (grid[nk]) r.doors[d.k] = nk;
      });
    });

    // Gather dead-ends (excluding start)
    function getDeadEnds() {
      return order.filter(function (r) {
        return r.type !== 'start' && Object.keys(r.doors).length === 1;
      });
    }

    var deadEnds = getDeadEnds();
    // Ensure at least 3 dead ends for boss / treasure / shop
    var extraGuard = 0;
    while (deadEnds.length < 3 && extraGuard < 60) {
      extraGuard++;
      var parent = pick(order);
      var dd = pick(dirs);
      var ex = parent.gx + dd.dx;
      var ey = parent.gy + dd.dy;
      if (grid[roomKey(ex, ey)]) continue;
      if (neighborCount(ex, ey) !== 1) continue;
      var added = addRoom(ex, ey);
      added.doors[dd.opp] = parent.key;
      parent.doors[dd.k] = added.key;
      deadEnds = getDeadEnds();
    }

    // Boss = furthest dead-end from (0,0)
    deadEnds.sort(function (a, b) {
      return (Math.abs(b.gx) + Math.abs(b.gy)) - (Math.abs(a.gx) + Math.abs(a.gy));
    });

    if (deadEnds[0]) {
      deadEnds[0].type = 'boss';
      deadEnds[0].templateId = 'open';
    }
    if (deadEnds[1]) {
      deadEnds[1].type = 'treasure';
      deadEnds[1].templateId = 'open';
      deadEnds[1].cleared = true;
    }
    if (deadEnds[2]) {
      deadEnds[2].type = 'shop';
      deadEnds[2].templateId = 'open';
      deadEnds[2].cleared = true;
    }

    // Populate urns, treasure relic, and shop stock
    var pool = D.ITEM_IDS.filter(function (id) {
      return ownedItemIds.indexOf(id) === -1;
    });
    if (!pool.length) pool = D.ITEM_IDS.slice();

    order.forEach(function (r) {
      var tpl = findTemplate(r.templateId);
      if (r.type === 'combat' || r.type === 'start') {
        r.urns = tpl.urns.map(function (pt, idx) {
          return {
            id: r.key + '_u' + idx,
            x: ROOM.MIN_X + (pt[0] - 0.5) * 59.7,
            y: ROOM.MIN_Y + (pt[1] - 0.5) * 59.5,
            hp: 2,
            alive: true
          };
        });
      }
      if (r.type === 'treasure') {
        var tid = pick(pool);
        var item = D.ITEMS[tid];
        pool = pool.filter(function (id) { return id !== tid; });
        r.pedestals.push({
          id: 'tr_' + floorNum,
          itemId: item.id,
          name: item.name,
          desc: item.desc,
          color: item.color,
          price: 0,
          isConsumable: false,
          x: ROOM.W * 0.5,
          y: ROOM.H * 0.5,
          taken: false
        });
      } else if (r.type === 'shop') {
        var shopRelicId = pool.length ? pick(pool) : pick(D.ITEM_IDS);
        var sItem = D.ITEMS[shopRelicId];
        r.pedestals.push({
          id: 'sh_r_' + floorNum,
          itemId: sItem.id,
          name: sItem.name,
          desc: sItem.desc,
          color: sItem.color,
          price: sItem.price,
          isConsumable: false,
          x: ROOM.W * 0.5 - 150,
          y: ROOM.H * 0.5,
          taken: false
        });
        var c1 = D.SHOP_CONSUMABLES[0];
        var c2 = Math.random() < 0.55 ? D.SHOP_CONSUMABLES[1] : D.SHOP_CONSUMABLES[2];
        r.pedestals.push({
          id: 'sh_c1_' + floorNum,
          itemId: c1.id,
          name: c1.name,
          desc: c1.desc,
          color: c1.color,
          price: c1.price,
          isConsumable: true,
          x: ROOM.W * 0.5,
          y: ROOM.H * 0.5,
          taken: false
        });
        r.pedestals.push({
          id: 'sh_c2_' + floorNum,
          itemId: c2.id,
          name: c2.name,
          desc: c2.desc,
          color: c2.color,
          price: c2.price,
          isConsumable: true,
          x: ROOM.W * 0.5 + 150,
          y: ROOM.H * 0.5,
          taken: false
        });
      }
    });

    return {
      floorNum: floorNum,
      rooms: grid,
      startKey: start.key
    };
  }

  function findTemplate(id) {
    for (var i = 0; i < D.ROOM_TEMPLATES.length; i++) {
      if (D.ROOM_TEMPLATES[i].id === id) return D.ROOM_TEMPLATES[i];
    }
    return D.ROOM_TEMPLATES[0];
  }

  function getPillars(room) {
    var tpl = findTemplate(room.templateId);
    var out = [];
    for (var i = 0; i < tpl.pillars.length; i++) {
      var pt = tpl.pillars[i];
      var cx = ROOM.MIN_X + (pt[0] - 0.5) * 59.7;
      var cy = ROOM.MIN_Y + (pt[1] - 0.5) * 59.5;
      out.push({ x: cx - 24, y: cy - 24, w: 48, h: 48 });
    }
    return out;
  }

  // ---------- Run Lifecycle ----------
  function makeFreshPlayer() {
    var b = D.ARCHER_BASE;
    return {
      x: ROOM.W * 0.5,
      y: ROOM.H * 0.5,
      vx: 0,
      vy: 0,
      hp: b.maxHp,
      maxHp: b.maxHp,
      wardHp: b.wardHp,
      speed: b.speed,
      accel: b.accel,
      decel: b.decel,
      radius: b.radius,
      damage: b.damage,
      fireRate: b.fireRate,
      shotSpeed: b.shotSpeed,
      range: b.range,
      shotSize: b.shotSize,
      shotCount: b.shotCount,
      pierce: b.pierce,
      homing: b.homing,
      curseSlow: b.curseSlow,
      stepDist: b.stepDist,
      stepDuration: b.stepDuration,
      stepIframes: b.stepIframes,
      stepCooldown: b.stepCooldown,
      stepCdTimer: 0,
      stepTimer: 0,
      stepDirX: 0,
      stepDirY: 0,
      npMaxCharges: b.npMaxCharges,
      npCharges: b.npCharges,
      npDamage: b.npDamage,
      npSplash: b.npSplash,
      qp: 0,
      aimAngle: -Math.PI * 0.5,
      fireTimer: 0,
      shotSeq: 0,
      invuln: 0,
      hasUbw: false,
      ubwLevel: 0,
      ubwTimer: 5.5,
      ubwOrbs: [],
      items: [],
      showAimLine: false
    };
  }

  function startNewRun(ascension, carryPlayer) {
    Save.unlockAudio();
    var asc = ascension || 0;
    var p = carryPlayer || makeFreshPlayer();
    p.x = ROOM.W * 0.5;
    p.y = ROOM.H * 0.5;
    p.vx = 0;
    p.vy = 0;
    p.stepTimer = 0;
    p.invuln = 0.6;
    if (carryPlayer) {
      p.hp = Math.min(p.maxHp, p.hp + 2);
      p.npCharges = p.npMaxCharges;
    }

    var floorNum = carryPlayer ? run.floorNum + 1 : 1;
    var floorData = buildFloor(floorNum, p.items);
    run = {
      version: 1,
      floorNum: floorNum,
      ascension: asc,
      score: carryPlayer ? run.score : 0,
      roomsCleared: carryPlayer ? run.roomsCleared : 0,
      floorData: floorData,
      roomKey: floorData.startKey,
      player: p,
      doorLock: 0.4,
      enemies: [],
      boss: null,
      projectiles: [],
      particles: [],
      rings: [],
      slashes: [],
      floatTexts: [],
      activePillars: []
    };

    enterRoom(floorData.startKey, null, true);
    running = true;
    paused = false;
    fadeAlpha = 0.8;
    persistRun();
    notifyHud();
    if (floorNum === 1) {
      callbacks.onToast('Floor 1: ' + getFloorTheme(floorNum).name);
    } else {
      callbacks.onToast('Floor ' + floorNum + ': ' + getFloorTheme(floorNum).name);
    }
  }

  function resumeSavedRun(saved) {
    if (!saved) return false;
    Save.unlockAudio();
    run = {
      version: 1,
      floorNum: saved.floorNum,
      ascension: saved.ascension || 0,
      score: saved.score || 0,
      roomsCleared: saved.roomsCleared || 0,
      floorData: saved.floorData,
      roomKey: saved.roomKey,
      player: Object.assign(makeFreshPlayer(), saved.player),
      doorLock: 0.45,
      enemies: [],
      boss: null,
      projectiles: [],
      particles: [],
      rings: [],
      slashes: [],
      floatTexts: [],
      activePillars: []
    };
    enterRoom(run.roomKey, null, true);
    running = true;
    paused = false;
    fadeAlpha = 0.6;
    notifyHud();
    callbacks.onToast('Resumed Floor ' + run.floorNum);
    return true;
  }

  function persistRun() {
    if (!run || !running) return;
    Save.saveRun({
      version: 1,
      floorNum: run.floorNum,
      ascension: run.ascension,
      score: run.score,
      roomsCleared: run.roomsCleared,
      roomKey: run.roomKey,
      floorData: run.floorData,
      player: {
        x: run.player.x,
        y: run.player.y,
        hp: run.player.hp,
        maxHp: run.player.maxHp,
        wardHp: run.player.wardHp,
        speed: run.player.speed,
        damage: run.player.damage,
        fireRate: run.player.fireRate,
        shotSpeed: run.player.shotSpeed,
        range: run.player.range,
        shotSize: run.player.shotSize,
        shotCount: run.player.shotCount,
        pierce: run.player.pierce,
        homing: run.player.homing,
        curseSlow: run.player.curseSlow,
        stepDist: run.player.stepDist,
        stepCooldown: run.player.stepCooldown,
        npMaxCharges: run.player.npMaxCharges,
        npCharges: run.player.npCharges,
        npDamage: run.player.npDamage,
        npSplash: run.player.npSplash,
        qp: run.player.qp,
        hasUbw: run.player.hasUbw,
        ubwLevel: run.player.ubwLevel,
        items: run.player.items
      }
    });
  }

  function currentRoom() {
    return run && run.floorData.rooms[run.roomKey];
  }

  function enterRoom(nextKey, fromDir, silent) {
    run.roomKey = nextKey;
    var room = currentRoom();
    room.visited = true;
    run.activePillars = getPillars(room);
    clearDecals();
    run.projectiles = [];
    run.enemies = [];
    run.rings = [];
    run.slashes = [];
    run.floatTexts = [];
    run.boss = null;
    run.doorLock = 0.38;

    // Position Archer safely inset from opposite door
    var p = run.player;
    if (fromDir === 'N') { p.x = ROOM.W * 0.5; p.y = ROOM.MAX_Y - 38; }
    else if (fromDir === 'S') { p.x = ROOM.W * 0.5; p.y = ROOM.MIN_Y + 38; }
    else if (fromDir === 'W') { p.x = ROOM.MAX_X - 38; p.y = ROOM.H * 0.5; }
    else if (fromDir === 'E') { p.x = ROOM.MIN_X + 38; p.y = ROOM.H * 0.5; }
    else { p.x = ROOM.W * 0.5; p.y = ROOM.H * 0.5; }
    p.vx = 0;
    p.vy = 0;

    // Spawn encounters if room not yet cleared
    var mult = getAscensionMult(run.floorNum, run.ascension);
    if (!room.cleared && room.type === 'combat') {
      var pack = D.ENCOUNTER_PACKS[room.packIndex % D.ENCOUNTER_PACKS.length];
      pack.forEach(function (sp, idx) {
        spawnEnemy(sp.t, ROOM.MIN_X + sp.x * (ROOM.MAX_X - ROOM.MIN_X), ROOM.MIN_Y + sp.y * (ROOM.MAX_Y - ROOM.MIN_Y), mult, idx);
      });
    } else if (!room.cleared && room.type === 'boss') {
      var theme = getFloorTheme(run.floorNum);
      var bDef = D.BOSSES[theme.bossId];
      run.boss = {
        bossId: bDef.id,
        name: bDef.name,
        x: ROOM.W * 0.5,
        y: ROOM.H * 0.5 - 30,
        vx: 0,
        vy: 0,
        radius: bDef.radius,
        hp: Math.round(bDef.hp * mult),
        maxHp: Math.round(bDef.hp * mult),
        speed: bDef.speed,
        aimAngle: Math.PI * 0.5,
        phaseTimer: 1.6,
        state: 'idle',
        flash: 0,
        telegraph: null,
        summoned: false,
        score: bDef.score,
        slowTimer: 0
      };
      Save.SFX.bossSpawn();
      callbacks.onToast(bDef.name);
    }

    if (!silent) {
      fadeAlpha = 0.72;
      persistRun();
    }
    notifyHud();
  }

  function spawnEnemy(kind, x, y, hpMult, seed) {
    var def = D.ENEMIES[kind];
    if (!def) return;
    // Push away from spawn player if needed
    var p = run.player;
    if (dist(x, y, p.x, p.y) < 110) {
      x = clamp(ROOM.W - x, ROOM.MIN_X + 42, ROOM.MAX_X - 42);
      y = clamp(ROOM.H - y, ROOM.MIN_Y + 42, ROOM.MAX_Y - 42);
    }
    var hp = Math.round(def.hp * (hpMult || 1));
    run.enemies.push({
      kind: kind,
      x: x,
      y: y,
      vx: 0,
      vy: 0,
      radius: def.radius,
      hp: hp,
      maxHp: hp,
      speed: def.speed,
      flying: !!def.flying,
      splits: !!def.splits,
      contactDmg: def.contactDmg,
      aimAngle: 0,
      fireCd: (def.fireCd || 2.4) * randRange(0.75, 1.25),
      windupTimer: 0,
      flash: 0,
      slowTimer: 0,
      score: def.score,
      qpChance: def.qpChance,
      dropChance: def.dropChance,
      idSeed: (seed || 0) * 1.7 + Math.random() * 6
    });
  }

  // ---------- Particles, Floating Numbers & Screen Feedback ----------
  function spawnBurst(x, y, color, count, speedMax, size) {
    for (var i = 0; i < count; i++) {
      var a = randRange(0, Math.PI * 2);
      var sp = randRange(speedMax * 0.25, speedMax);
      run.particles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: randRange(0.18, 0.42),
        maxLife: 0.42,
        color: color,
        r: size || randRange(2.5, 4.8)
      });
    }
  }

  function addFloatText(x, y, text, color) {
    if (run.floatTexts.length > 20) run.floatTexts.shift();
    run.floatTexts.push({ x: x, y: y, text: text, color: color || '#fff', life: 0.55 });
  }

  function spawnRing(x, y, maxR, color, dur, width) {
    if (!run.rings) run.rings = [];
    if (run.rings.length > 18) run.rings.shift();
    run.rings.push({ x: x, y: y, r: 8, maxR: maxR, color: color, life: dur || 0.28, maxLife: dur || 0.28, w: width || 3 });
  }

  function spawnSlash(x, y, angle, color, size) {
    if (!run.slashes) run.slashes = [];
    if (run.slashes.length > 16) run.slashes.shift();
    run.slashes.push({ x: x, y: y, angle: angle, color: color || '#ffffff', size: size || 22, life: 0.14, maxLife: 0.14 });
  }

  function triggerShake(mag, dur) {
    if (Save.meta.reduceShake) return;
    if (mag > shakeMag || dur > shakeTime) {
      shakeMag = mag;
      shakeTime = dur;
    }
  }

  function triggerHitstop(dur) {
    if (dur > hitstop) hitstop = Math.min(0.09, dur);
  }

  // ---------- Actions: Step Dodge & Caladbolg II ----------
  function tryStep() {
    if (!running || paused || !run) return;
    var p = run.player;
    if (p.stepCdTimer > 0 || p.stepTimer > 0) return;
    var mv = getMoveInput();
    var dx = mv.x;
    var dy = mv.y;
    if (Math.hypot(dx, dy) < 0.15) {
      dx = Math.cos(p.aimAngle);
      dy = Math.sin(p.aimAngle);
    } else {
      var l = Math.hypot(dx, dy);
      dx /= l; dy /= l;
    }
    p.stepDirX = dx;
    p.stepDirY = dy;
    p.stepTimer = p.stepDuration;
    p.stepCdTimer = p.stepCooldown;
    p.invuln = Math.max(p.invuln, p.stepIframes);
    Save.SFX.step();
    spawnRing(p.x, p.y, 44, '#7cf0ff', 0.22, 2.4);
    spawnBurst(p.x, p.y, '#88d4e0', 7, 150, 3);
  }

  function findNearestTarget(x, y) {
    var best = null;
    var bestD = 9999;
    for (var i = 0; i < run.enemies.length; i++) {
      var e = run.enemies[i];
      var d = dist(x, y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (run.boss) {
      var bd = dist(x, y, run.boss.x, run.boss.y);
      if (bd < bestD) best = run.boss;
    }
    return best;
  }

  function tryFireNp() {
    if (!running || paused || !run) return;
    var p = run.player;
    if (p.npCharges <= 0) {
      callbacks.onToast('NP Empty — Clear rooms for charges');
      return;
    }
    p.npCharges -= 1;

    var angle = p.aimAngle;
    if (!aimStick.active) {
      var tgt = findNearestTarget(p.x, p.y);
      if (tgt) angle = Math.atan2(tgt.y - p.y, tgt.x - p.x);
    }
    p.aimAngle = angle;

    run.projectiles.push({
      friendly: true,
      isNp: true,
      x: p.x + Math.cos(angle) * 20,
      y: p.y + Math.sin(angle) * 20,
      vx: Math.cos(angle) * 690,
      vy: Math.sin(angle) * 690,
      angle: angle,
      radius: 14,
      damage: p.npDamage,
      life: 1.4,
      pierce: 99,
      hitIds: []
    });

    Save.SFX.npFire();
    triggerShake(5, 0.16);
    spawnBurst(p.x + Math.cos(angle) * 18, p.y + Math.sin(angle) * 18, '#b06cff', 12, 220, 4);
    notifyHud();
    persistRun();
  }

  function detonateNp(x, y, dmg, splashR) {
    Save.SFX.npBoom();
    triggerShake(10, 0.28);
    triggerHitstop(0.065);
    stampScorch(x, y, splashR);
    spawnRing(x, y, splashR * 0.65, '#ffffff', 0.18, 6);
    spawnRing(x, y, splashR * 1.05, '#c48eff', 0.32, 4.5);
    spawnRing(x, y, splashR * 1.25, '#ff7fb8', 0.42, 2.6);
    spawnBurst(x, y, '#d5a8ff', 22, 340, 5.5);
    spawnBurst(x, y, '#ff7fb8', 16, 260, 4);

    // Mark enemy bullets caught inside Broken Phantasm shockwave (swept safely after loop)
    for (var ci = 0; ci < run.projectiles.length; ci++) {
      var cp = run.projectiles[ci];
      if (!cp.friendly && dist(x, y, cp.x, cp.y) <= splashR) {
        cp._dead = true;
      }
    }

    // Damage enemies & urns in splash
    for (var i = run.enemies.length - 1; i >= 0; i--) {
      var e = run.enemies[i];
      if (dist(x, y, e.x, e.y) <= splashR + e.radius) {
        damageEnemy(e, dmg, i, true);
      }
    }
    if (run.boss && dist(x, y, run.boss.x, run.boss.y) <= splashR + run.boss.radius) {
      damageBoss(dmg, true);
    }
    var room = currentRoom();
    room.urns.forEach(function (u) {
      if (u.alive && dist(x, y, u.x, u.y) <= splashR) breakUrn(u);
    });
  }

  // ---------- Input Helpers ----------
  function getMoveInput() {
    var kx = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0);
    var ky = (keys['KeyS'] ? 1 : 0) - (keys['KeyW'] ? 1 : 0);
    if (kx !== 0 || ky !== 0) {
      var kl = Math.hypot(kx, ky);
      return { x: kx / kl, y: ky / kl };
    }
    if (moveStick.active) {
      return { x: moveStick.dx, y: moveStick.dy };
    }
    return { x: 0, y: 0 };
  }

  function getAimInput() {
    var kx = (keys['ArrowRight'] ? 1 : 0) - (keys['ArrowLeft'] ? 1 : 0);
    var ky = (keys['ArrowDown'] ? 1 : 0) - (keys['ArrowUp'] ? 1 : 0);
    if (kx !== 0 || ky !== 0) {
      return { active: true, angle: Math.atan2(ky, kx) };
    }
    if (aimStick.active && Math.hypot(aimStick.dx, aimStick.dy) > 0.22) {
      return { active: true, angle: Math.atan2(aimStick.dy, aimStick.dx) };
    }
    if (mouseAim.active) {
      var p = run.player;
      return { active: true, angle: Math.atan2(mouseAim.y - p.y, mouseAim.x - p.x) };
    }
    if (Save.meta.autoAim) {
      var tgt = findNearestTarget(run.player.x, run.player.y);
      if (tgt) return { active: true, angle: Math.atan2(tgt.y - run.player.y, tgt.x - run.player.x) };
    }
    return { active: false, angle: run.player.aimAngle };
  }

  // ---------- Physics & Combat ----------
  function resolveCircleRect(ent, rect) {
    var cx = clamp(ent.x, rect.x, rect.x + rect.w);
    var cy = clamp(ent.y, rect.y, rect.y + rect.h);
    var dx = ent.x - cx;
    var dy = ent.y - cy;
    var d2 = dx * dx + dy * dy;
    var r = ent.radius;
    if (d2 < r * r) {
      var d = Math.sqrt(d2);
      if (d > 0.0001) {
        ent.x += (dx / d) * (r - d);
        ent.y += (dy / d) * (r - d);
      } else {
        ent.y -= r;
      }
      return true;
    }
    return false;
  }

  function keepInRoom(ent, isPlayer) {
    var r = ent.radius;
    ent.x = clamp(ent.x, ROOM.MIN_X + r, ROOM.MAX_X - r);
    ent.y = clamp(ent.y, ROOM.MIN_Y + r, ROOM.MAX_Y - r);
    if (!ent.flying) {
      for (var i = 0; i < run.activePillars.length; i++) {
        resolveCircleRect(ent, run.activePillars[i]);
      }
      if (isPlayer) {
        var room = currentRoom();
        for (var j = 0; j < room.urns.length; j++) {
          var u = room.urns[j];
          if (!u.alive) continue;
          var dx = ent.x - u.x;
          var dy = ent.y - u.y;
          var minD = ent.radius + 14;
          var d = Math.hypot(dx, dy);
          if (d < minD && d > 0.001) {
            ent.x += (dx / d) * (minD - d);
            ent.y += (dy / d) * (minD - d);
          }
        }
      }
    }
  }

  function breakUrn(u) {
    if (!u.alive) return;
    u.alive = false;
    Save.SFX.urnBreak();
    stampSplatter(u.x, u.y, '#6e4a3d', 6, 18);
    spawnBurst(u.x, u.y, '#9e725e', 9, 170, 3.8);
    var room = currentRoom();
    var r = Math.random();
    if (r < 0.34) {
      room.pickups.push({ kind: 'qp', amount: Math.random() < 0.2 ? 5 : 1, x: u.x, y: u.y });
    } else if (r < 0.44) {
      room.pickups.push({ kind: 'hp', amount: 1, x: u.x, y: u.y });
    } else if (r < 0.49) {
      room.pickups.push({ kind: 'np', amount: 1, x: u.x, y: u.y });
    }
  }

  function damagePlayer(amount) {
    var p = run.player;
    if (p.invuln > 0) return;
    p.invuln = D.ARCHER_BASE.invulnHit;
    triggerHitstop(0.055);
    triggerShake(9, 0.24);
    spawnRing(p.x, p.y, 58, p.wardHp > 0 ? '#ff94c8' : '#ff4e60', 0.26, 3.5);
    spawnBurst(p.x, p.y, '#ff4e60', 14, 240, 4);

    if (p.wardHp > 0) {
      p.wardHp = Math.max(0, p.wardHp - amount);
      Save.SFX.wardBreak();
      addFloatText(p.x, p.y - 26, 'WARD', '#ff9ecc');
    } else {
      p.hp = Math.max(0, p.hp - amount);
      Save.SFX.playerHit();
      addFloatText(p.x, p.y - 26, '-' + amount, '#ff4e60');
    }

    notifyHud();
    if (p.hp <= 0) {
      running = false;
      Save.clearRun();
      Save.recordRunBest(run.floorNum, run.roomsCleared, run.score);
      callbacks.onRunEnd({
        victory: false,
        floorNum: run.floorNum,
        roomsCleared: run.roomsCleared,
        score: run.score,
        items: p.items.slice()
      });
    }
  }

  function checkRoomCleared() {
    var room = currentRoom();
    if (room.cleared) return;
    if (run.enemies.length === 0 && !run.boss) {
      room.cleared = true;
      run.roomsCleared += 1;
      Save.SFX.doorOpen();

      // Recharge 1 NP pip per cleared combat/boss room
      var p = run.player;
      if (p.npCharges < p.npMaxCharges) {
        p.npCharges += 1;
      }

      if (room.type === 'boss') {
        room.stairs = true;
        room.pickups.push({ kind: 'ward', amount: 2, x: ROOM.W * 0.5 - 58, y: ROOM.H * 0.5 });
        room.pickups.push({ kind: 'qp', amount: 5, x: ROOM.W * 0.5 + 58, y: ROOM.H * 0.5 });
        callbacks.onToast('SANCTUM CLEARED! Step into the portal');
      } else if (Math.random() < 0.55) {
        room.pickups.push({
          kind: Math.random() < 0.35 ? 'hp' : 'qp',
          amount: Math.random() < 0.25 ? 5 : 1,
          x: ROOM.W * 0.5,
          y: ROOM.H * 0.5
        });
      }

      persistRun();
      notifyHud();
    }
  }

  function damageEnemy(e, dmg, index, isHeavy) {
    e.hp -= dmg;
    e.flash = 0.08;
    if (run.player.curseSlow > 0) e.slowTimer = 1.6 + run.player.curseSlow * 0.5;
    Save.SFX.hitEnemy(isHeavy);
    spawnSlash(e.x, e.y, Math.random() * Math.PI * 2, isHeavy ? '#ff8ca0' : '#ffffff', isHeavy ? 30 : 20);
    spawnBurst(e.x, e.y, isHeavy ? '#ffb3c0' : '#ffffff', isHeavy ? 8 : 4, 180, 3);
    addFloatText(e.x, e.y - e.radius - 8, Math.round(dmg).toString(), isHeavy ? '#ffe08a' : '#ffffff');

    if (e.hp <= 0) {
      run.enemies.splice(index, 1);
      run.score += e.score;
      Save.SFX.enemyDie();
      var decCol = e.kind === 'wisp' ? '#582e82' : (e.kind === 'mud' || e.kind === 'mudMini' ? '#1a0612' : '#cfc5b4');
      stampSplatter(e.x, e.y, decCol, 7, 20);
      spawnRing(e.x, e.y, 46, e.kind === 'wisp' ? '#c89bff' : '#ffe8c2', 0.24, 2.8);
      spawnBurst(e.x, e.y, e.kind === 'wisp' ? '#b06cff' : '#e6dfd1', 12, 210, 3.8);

      // Split Grail Sludge into 2 minis
      if (e.splits) {
        spawnEnemy('mudMini', e.x - 14, e.y, getAscensionMult(run.floorNum, run.ascension), Math.random());
        spawnEnemy('mudMini', e.x + 14, e.y, getAscensionMult(run.floorNum, run.ascension), Math.random());
      } else if (e.kind === 'wisp') {
        // Wisp death 3-orb crimson nova (slow & readable)
        for (var k = 0; k < 3; k++) {
          var a = (k * Math.PI * 2) / 3 + Math.random() * 0.5;
          run.projectiles.push({
            friendly: false,
            x: e.x, y: e.y,
            vx: Math.cos(a) * 165, vy: Math.sin(a) * 165,
            angle: a, radius: 6, color: '#c48bff', life: 2.2
          });
        }
      }

      // Drop pickups
      var room = currentRoom();
      if (Math.random() < e.qpChance) {
        room.pickups.push({ kind: 'qp', amount: Math.random() < 0.16 ? 5 : 1, x: e.x + randRange(-8, 8), y: e.y + randRange(-8, 8) });
      } else if (Math.random() < e.dropChance) {
        var r = Math.random();
        room.pickups.push({ kind: r < 0.58 ? 'hp' : (r < 0.84 ? 'np' : 'ward'), amount: r < 0.84 ? 1 : 2, x: e.x, y: e.y });
      }
      checkRoomCleared();
    }
  }

  function damageBoss(dmg, isHeavy) {
    var b = run.boss;
    if (!b) return;
    b.hp -= dmg;
    b.flash = 0.08;
    if (run.player.curseSlow > 0) b.slowTimer = 1.0;
    Save.SFX.hitEnemy(isHeavy);
    spawnBurst(b.x + randRange(-14, 14), b.y + randRange(-14, 14), '#ffd2a8', isHeavy ? 8 : 4, 210, 3.6);
    if (b.hp <= 0) {
      run.score += b.score;
      Save.SFX.npBoom();
      triggerShake(12, 0.35);
      triggerHitstop(0.08);
      stampScorch(b.x, b.y, 130);
      stampSplatter(b.x, b.y, '#330d18', 14, 42);
      spawnRing(b.x, b.y, 120, '#fff0c4', 0.34, 6);
      spawnRing(b.x, b.y, 165, '#ff5268', 0.5, 3.5);
      spawnBurst(b.x, b.y, '#ff7fb8', 28, 360, 5.5);
      run.boss = null;
      run.projectiles = run.projectiles.filter(function (pr) { return pr.friendly; });
      checkRoomCleared();
    }
  }

  function firePlayerVolley(angle) {
    var p = run.player;
    p.shotSeq += 1;
    var isOveredge = (p.shotSeq % 4 === 0);
    var count = p.shotCount;
    var spread = count > 1 ? 0.14 : 0;

    for (var i = 0; i < count; i++) {
      var off = (i - (count - 1) * 0.5) * spread;
      var a = angle + off;
      var bladeType = ((p.shotSeq + i) % 2 === 0) ? 'kanshou' : 'bakuya';
      run.projectiles.push({
        friendly: true,
        isNp: false,
        bladeType: bladeType,
        overedge: isOveredge,
        size: p.shotSize * (isOveredge ? 1.28 : 1.0),
        x: p.x + Math.cos(a) * 18,
        y: p.y + Math.sin(a) * 18,
        vx: Math.cos(a) * p.shotSpeed * (isOveredge ? 1.08 : 1),
        vy: Math.sin(a) * p.shotSpeed * (isOveredge ? 1.08 : 1),
        angle: a,
        radius: 8 * p.shotSize * (isOveredge ? 1.2 : 1),
        damage: p.damage * (isOveredge ? 1.35 : 1),
        life: p.range / p.shotSpeed,
        pierce: p.pierce + (isOveredge ? 1 : 0),
        homing: p.homing,
        hitIds: []
      });
    }
    Save.SFX.throwBlade(isOveredge);
  }

  // ---------- Boss AI ----------
  function updateBoss(dt) {
    var b = run.boss;
    if (!b) return;
    var p = run.player;
    b.flash = Math.max(0, b.flash - dt);
    b.slowTimer = Math.max(0, b.slowTimer - dt);
    var spdMult = b.slowTimer > 0 ? 0.62 : 1;
    var dx = p.x - b.x;
    var dy = p.y - b.y;
    var d = Math.hypot(dx, dy) || 1;
    b.aimAngle = Math.atan2(dy, dx);

    // Move steadily except during telegraphed windup
    if (!b.telegraph) {
      b.x += (dx / d) * b.speed * spdMult * dt;
      b.y += (dy / d) * b.speed * spdMult * dt;
      keepInRoom(b, false);
    }

    b.phaseTimer -= dt * spdMult;
    if (b.telegraph) {
      b.telegraph.timer -= dt;
      if (b.telegraph.timer <= 0) {
        var tg = b.telegraph;
        b.telegraph = null;
        if (b.bossId === 'dragontoothLord') {
          // Slam shockwave jump
          b.x = clamp(tg.x, ROOM.MIN_X + 46, ROOM.MAX_X - 46);
          b.y = clamp(tg.y, ROOM.MIN_Y + 46, ROOM.MAX_Y - 46);
          triggerShake(7, 0.2);
          spawnBurst(b.x, b.y, '#e6b85c', 16, 250, 4.2);
          for (var i = 0; i < 6; i++) {
            var a = (i * Math.PI * 2) / 6 + b.aimAngle;
            run.projectiles.push({
              friendly: false, x: b.x, y: b.y,
              vx: Math.cos(a) * 205, vy: Math.sin(a) * 205,
              angle: a, radius: 7, color: '#ff705c', life: 3.0
            });
          }
        } else {
          // Grail shadow teleport burst
          b.x = clamp(tg.x, ROOM.MIN_X + 54, ROOM.MAX_X - 54);
          b.y = clamp(tg.y, ROOM.MIN_Y + 54, ROOM.MAX_Y - 54);
          spawnBurst(b.x, b.y, '#ff4e68', 18, 280, 4.2);
          for (var g = 0; g < 8; g++) {
            var ga = (g * Math.PI * 2) / 8 + simTime;
            run.projectiles.push({
              friendly: false, x: b.x, y: b.y,
              vx: Math.cos(ga) * 215, vy: Math.sin(ga) * 215,
              angle: ga, radius: 7, color: '#ff4e68', life: 3.4
            });
          }
        }
        b.phaseTimer = 1.9;
      }
      return;
    }

    if (b.phaseTimer <= 0) {
      if (b.bossId === 'dragontoothLord') {
        if (!b.summoned && b.hp < b.maxHp * 0.6) {
          b.summoned = true;
          spawnEnemy('warrior', b.x - 62, b.y, getAscensionMult(run.floorNum, run.ascension), 11);
          spawnEnemy('warrior', b.x + 62, b.y, getAscensionMult(run.floorNum, run.ascension), 12);
          b.phaseTimer = 1.6;
        } else if (Math.random() < 0.45) {
          b.telegraph = { x: p.x, y: p.y, r: 52, timer: 0.72 };
        } else {
          // 5-blade bone fan
          for (var f = -2; f <= 2; f++) {
            var fa = b.aimAngle + f * 0.22;
            run.projectiles.push({
              friendly: false, x: b.x, y: b.y,
              vx: Math.cos(fa) * 240, vy: Math.sin(fa) * 240,
              angle: fa, radius: 7, color: '#ffd9b3', life: 2.8
            });
          }
          b.phaseTimer = 1.85;
        }
      } else if (b.bossId === 'wardGolem') {
        // 8-way sweeping mana ring
        var baseAng = simTime * 1.1;
        for (var w = 0; w < 8; w++) {
          var wa = baseAng + (w * Math.PI * 2) / 8;
          run.projectiles.push({
            friendly: false, x: b.x, y: b.y,
            vx: Math.cos(wa) * 205, vy: Math.sin(wa) * 205,
            angle: wa, radius: 7.5, color: '#82d89b', life: 3.4
          });
        }
        b.phaseTimer = 1.45;
      } else {
        // Shadow of the Grail
        if (Math.random() < 0.45) {
          b.telegraph = {
            x: clamp(randRange(ROOM.MIN_X + 90, ROOM.MAX_X - 90), ROOM.MIN_X + 90, ROOM.MAX_X - 90),
            y: clamp(randRange(ROOM.MIN_Y + 90, ROOM.MAX_Y - 90), ROOM.MIN_Y + 90, ROOM.MAX_Y - 90),
            r: 48,
            timer: 0.65
          };
        } else {
          for (var s = 0; s < 10; s++) {
            var sa = (s * Math.PI * 2) / 10 + simTime * 0.9;
            run.projectiles.push({
              friendly: false, x: b.x, y: b.y,
              vx: Math.cos(sa) * 225, vy: Math.sin(sa) * 225,
              angle: sa, radius: 6.5, color: '#ff4e68', life: 3.6
            });
          }
          b.phaseTimer = 1.35;
        }
      }
    }

    if (dist(b.x, b.y, p.x, p.y) < b.radius + p.radius - 4) {
      damagePlayer(1);
    }
  }

  // ---------- Main Fixed-Clamped Update ----------
  function update(dt) {
    simTime += dt;
    fadeAlpha = Math.max(0, fadeAlpha - dt * 2.4);

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }

    if (hitstop > 0) {
      hitstop = Math.max(0, hitstop - dt);
      return;
    }

    var p = run.player;
    var room = currentRoom();

    p.invuln = Math.max(0, p.invuln - dt);
    p.stepCdTimer = Math.max(0, p.stepCdTimer - dt);
    p.fireTimer = Math.max(0, p.fireTimer - dt);
    run.doorLock = Math.max(0, run.doorLock - dt);

    // Locomotion (snappy accel/decel from gamedev-locomotion)
    if (p.stepTimer > 0) {
      p.stepTimer = Math.max(0, p.stepTimer - dt);
      var stepSpeed = p.stepDist / p.stepDuration;
      p.vx = p.stepDirX * stepSpeed;
      p.vy = p.stepDirY * stepSpeed;
    } else {
      var mv = getMoveInput();
      var tx = mv.x * p.speed;
      var ty = mv.y * p.speed;
      var curLen = Math.hypot(p.vx, p.vy);
      var tgtLen = Math.hypot(tx, ty);
      var rate = tgtLen > curLen ? p.accel : p.decel;
      var dvx = tx - p.vx;
      var dvy = ty - p.vy;
      var dl = Math.hypot(dvx, dvy);
      if (dl <= rate * dt || dl < 0.001) {
        p.vx = tx; p.vy = ty;
      } else {
        p.vx += (dvx / dl) * rate * dt;
        p.vy += (dvy / dl) * rate * dt;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    keepInRoom(p, true);

    // Aiming & Firing
    var aim = getAimInput();
    p.showAimLine = aim.active;
    if (aim.active) {
      p.aimAngle = aim.angle;
      if (p.fireTimer <= 0) {
        p.fireTimer = 1 / p.fireRate;
        firePlayerVolley(p.aimAngle);
      }
    } else if (Math.hypot(p.vx, p.vy) > 40) {
      p.aimAngle = Math.atan2(p.vy, p.vx);
    }

    // Unlimited Blade Works orbiting shield blades & periodic rain
    if (p.hasUbw) {
      var orbCount = 2 + (p.ubwLevel || 1);
      for (var o = 0; o < orbCount; o++) {
        var oa = simTime * 3.1 + (o * Math.PI * 2) / orbCount;
        var ox = p.x + Math.cos(oa) * 46;
        var oy = p.y + Math.sin(oa) * 46;
        for (var prIdx = run.projectiles.length - 1; prIdx >= 0; prIdx--) {
          var ep = run.projectiles[prIdx];
          if (!ep.friendly && dist(ox, oy, ep.x, ep.y) < ep.radius + 13) {
            spawnBurst(ep.x, ep.y, '#ff9d47', 5, 130, 2.8);
            run.projectiles.splice(prIdx, 1);
          }
        }
      }
      p.ubwTimer -= dt;
      if (p.ubwTimer <= 0 && (run.enemies.length > 0 || run.boss)) {
        p.ubwTimer = Math.max(3.0, 5.8 - (p.ubwLevel || 1) * 0.5);
        var volleyCount = 3 + (p.ubwLevel || 1);
        for (var v = 0; v < volleyCount; v++) {
          var tgt = run.boss || pick(run.enemies);
          if (!tgt) break;
          var ang = Math.atan2(tgt.y - p.y, tgt.x - p.x) + randRange(-0.1, 0.1);
          run.projectiles.push({
            friendly: true, isNp: false, bladeType: 'bakuya', overedge: true,
            size: 1.25, x: p.x + randRange(-26, 26), y: p.y + randRange(-26, 26),
            vx: Math.cos(ang) * 620, vy: Math.sin(ang) * 620, angle: ang,
            radius: 10, damage: p.damage * 1.4, life: 1.1, pierce: 1, homing: 1, hitIds: []
          });
        }
        Save.SFX.throwBlade(true);
      }
    }

    // Enemies steering & firing
    for (var ei = 0; ei < run.enemies.length; ei++) {
      var e = run.enemies[ei];
      e.flash = Math.max(0, e.flash - dt);
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      var sm = e.slowTimer > 0 ? 0.56 : 1;
      var ex = p.x - e.x;
      var ey = p.y - e.y;
      var ed = Math.hypot(ex, ey) || 1;
      e.aimAngle = Math.atan2(ey, ex);

      var desiredVx = (ex / ed) * e.speed * sm;
      var desiredVy = (ey / ed) * e.speed * sm;

      if (e.kind === 'boneArcher') {
        if (ed < 190) { desiredVx *= -0.7; desiredVy *= -0.7; }
        else if (ed < 260) { desiredVx *= 0.15; desiredVy *= 0.15; }
        if (e.windupTimer > 0) {
          desiredVx = 0; desiredVy = 0;
          e.windupTimer -= dt * sm;
          if (e.windupTimer <= 0) {
            run.projectiles.push({
              friendly: false, x: e.x, y: e.y,
              vx: Math.cos(e.aimAngle) * 265, vy: Math.sin(e.aimAngle) * 265,
              angle: e.aimAngle, radius: 6.5, color: '#57c7d4', life: 2.6
            });
            e.fireCd = 2.4;
          }
        } else {
          e.fireCd -= dt * sm;
          if (e.fireCd <= 0) e.windupTimer = D.ENEMIES.boneArcher.windup;
        }
      } else if (e.kind === 'wisp') {
        desiredVx += Math.sin(simTime * 2.5 + e.idSeed) * 32;
        desiredVy += Math.cos(simTime * 2.2 + e.idSeed) * 32;
        e.fireCd -= dt * sm;
        if (e.fireCd <= 0) {
          e.fireCd = 2.9;
          run.projectiles.push({
            friendly: false, x: e.x, y: e.y,
            vx: Math.cos(e.aimAngle) * 195, vy: Math.sin(e.aimAngle) * 195,
            angle: e.aimAngle, radius: 6, color: '#c48bff', life: 2.8
          });
        }
      }

      // Soft separation force between enemies
      for (var oj = 0; oj < run.enemies.length; oj++) {
        if (oiSkip(ei, oj)) continue;
        var other = run.enemies[oj];
        var sdx = e.x - other.x;
        var sdy = e.y - other.y;
        var sd = Math.hypot(sdx, sdy);
        if (sd < 34 && sd > 0.01) {
          desiredVx += (sdx / sd) * 85;
          desiredVy += (sdy / sd) * 85;
        }
      }

      e.x += desiredVx * dt;
      e.y += desiredVy * dt;
      keepInRoom(e, false);

      if (dist(e.x, e.y, p.x, p.y) < e.radius + p.radius - 4) {
        damagePlayer(e.contactDmg);
      }
    }

    updateBoss(dt);

    // Projectiles update & collisions
    for (var pi = run.projectiles.length - 1; pi >= 0; pi--) {
      var pr = run.projectiles[pi];
      if (pr._dead) continue;
      pr.life -= dt;

      // Gentle Hrunting homing on friendly shots
      if (pr.friendly && pr.homing > 0 && !pr.isNp) {
        var ht = findNearestTarget(pr.x, pr.y);
        if (ht && dist(pr.x, pr.y, ht.x, ht.y) < 260) {
          var desired = Math.atan2(ht.y - pr.y, ht.x - pr.x);
          var diff = Math.atan2(Math.sin(desired - pr.angle), Math.cos(desired - pr.angle));
          var spd = Math.hypot(pr.vx, pr.vy);
          pr.angle += clamp(diff, -3.6 * pr.homing * dt, 3.6 * pr.homing * dt);
          pr.vx = Math.cos(pr.angle) * spd;
          pr.vy = Math.sin(pr.angle) * spd;
        }
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      // Wall collision
      var hitWall = pr.x < ROOM.MIN_X + 4 || pr.x > ROOM.MAX_X - 4 || pr.y < ROOM.MIN_Y + 4 || pr.y > ROOM.MAX_Y - 4;
      if (!hitWall && !pr.isNp) {
        for (var k = 0; k < run.activePillars.length; k++) {
          var pl = run.activePillars[k];
          if (pr.x > pl.x && pr.x < pl.x + pl.w && pr.y > pl.y && pr.y < pl.y + pl.h) {
            hitWall = true; break;
          }
        }
      }

      if (hitWall || pr.life <= 0) {
        if (pr.isNp) detonateNp(clamp(pr.x, ROOM.MIN_X + 16, ROOM.MAX_X - 16), clamp(pr.y, ROOM.MIN_Y + 16, ROOM.MAX_Y - 16), pr.damage, p.npSplash);
        else spawnBurst(pr.x, pr.y, pr.friendly ? '#f4f6fc' : (pr.color || '#ff4e60'), 3, 100, 2.2);
        pr._dead = true;
        continue;
      }

      if (pr.friendly) {
        var consumed = false;
        // Urns
        for (var ui = 0; ui < room.urns.length; ui++) {
          var u = room.urns[ui];
          if (u.alive && dist(pr.x, pr.y, u.x, u.y) < pr.radius + 14) {
            u.hp -= 1;
            if (u.hp <= 0) breakUrn(u);
            if (!pr.isNp) { consumed = true; break; }
          }
        }
        // Enemies
        for (var eIdx = run.enemies.length - 1; !consumed && eIdx >= 0; eIdx--) {
          var en = run.enemies[eIdx];
          if (pr.hitIds && pr.hitIds.indexOf(en) !== -1) continue;
          if (dist(pr.x, pr.y, en.x, en.y) < pr.radius + en.radius) {
            if (pr.isNp) {
              detonateNp(pr.x, pr.y, pr.damage, p.npSplash);
              consumed = true;
              break;
            }
            pr.hitIds.push(en);
            damageEnemy(en, pr.damage, eIdx, pr.overedge);
            if (pr.pierce > 0) pr.pierce -= 1;
            else consumed = true;
          }
        }
        // Boss
        if (!consumed && run.boss && (!pr.hitIds || pr.hitIds.indexOf(run.boss) === -1)) {
          if (dist(pr.x, pr.y, run.boss.x, run.boss.y) < pr.radius + run.boss.radius) {
            if (pr.isNp) {
              detonateNp(pr.x, pr.y, pr.damage, p.npSplash);
              consumed = true;
            } else {
              pr.hitIds.push(run.boss);
              damageBoss(pr.damage, pr.overedge);
              if (pr.pierce > 0) pr.pierce -= 1;
              else consumed = true;
            }
          }
        }
        if (consumed) {
          pr._dead = true;
          continue;
        }
      } else {
        if (dist(pr.x, pr.y, p.x, p.y) < pr.radius + p.radius - 4) {
          damagePlayer(1);
          pr._dead = true;
          continue;
        }
      }
    }
    for (var sw = run.projectiles.length - 1; sw >= 0; sw--) {
      if (run.projectiles[sw]._dead) run.projectiles.splice(sw, 1);
    }

    // Pickups collection (with soft magnet when close)
    for (var pkIdx = room.pickups.length - 1; pkIdx >= 0; pkIdx--) {
      var pk = room.pickups[pkIdx];
      var pd = dist(p.x, p.y, pk.x, pk.y);
      if (pd < 88) {
        pk.x += ((p.x - pk.x) / (pd || 1)) * 210 * dt;
        pk.y += ((p.y - pk.y) / (pd || 1)) * 210 * dt;
      }
      if (pd < p.radius + 14) {
        var used = false;
        if (pk.kind === 'hp' && p.hp < p.maxHp) { p.hp = Math.min(p.maxHp, p.hp + pk.amount); used = true; }
        else if (pk.kind === 'ward') { p.wardHp = Math.min(12, p.wardHp + pk.amount); used = true; }
        else if (pk.kind === 'qp') { p.qp += pk.amount; used = true; }
        else if (pk.kind === 'np' && p.npCharges < p.npMaxCharges) { p.npCharges = Math.min(p.npMaxCharges, p.npCharges + pk.amount); used = true; }

        if (used) {
          Save.SFX.pickup();
          room.pickups.splice(pkIdx, 1);
          notifyHud();
        }
      }
    }

    // Pedestal items (Treasure / Shop)
    for (var pedIdx = 0; pedIdx < room.pedestals.length; pedIdx++) {
      var ped = room.pedestals[pedIdx];
      if (!ped.taken && dist(p.x, p.y, ped.x, ped.y) < 34) {
        if (p.qp < ped.price) continue;
        p.qp -= ped.price;
        ped.taken = true;
        if (ped.isConsumable) {
          if (ped.itemId === 'shop_heal') p.hp = Math.min(p.maxHp, p.hp + 4);
          else if (ped.itemId === 'shop_ward') p.wardHp = Math.min(12, p.wardHp + 2);
          else if (ped.itemId === 'shop_np') p.npCharges = Math.min(p.npMaxCharges, p.npCharges + 2);
          Save.SFX.pickup();
          callbacks.onToast(ped.name + '!');
        } else {
          var item = D.ITEMS[ped.itemId];
          if (item) {
            item.apply(p);
            p.items.push(item.id);
            Save.SFX.relic();
            spawnBurst(ped.x, ped.y, item.color, 18, 220, 4);
            callbacks.onToast(item.name + ' — ' + item.desc);
          }
        }
        persistRun();
        notifyHud();
      }
    }

    // Stairs to next floor (after clearing Boss)
    if (room.stairs && run.doorLock <= 0 && dist(p.x, p.y, ROOM.W * 0.5, ROOM.H * 0.5) < 34) {
      if (run.floorNum % 3 === 0) {
        running = false;
        Save.clearRun();
        Save.recordRunBest(run.floorNum, run.roomsCleared, run.score);
        callbacks.onRunEnd({
          victory: true,
          floorNum: run.floorNum,
          ascension: run.ascension,
          roomsCleared: run.roomsCleared,
          score: run.score,
          items: p.items.slice()
        });
      } else {
        startNewRun(run.ascension, p);
      }
      return;
    }

    // Door transitions when room is cleared
    if (room.cleared && run.doorLock <= 0) {
      var hw = ROOM.DOOR_W * 0.42;
      if (room.doors.N && Math.abs(p.x - ROOM.W * 0.5) < hw && p.y <= ROOM.MIN_Y + p.radius + 4) {
        enterRoom(room.doors.N, 'N');
      } else if (room.doors.S && Math.abs(p.x - ROOM.W * 0.5) < hw && p.y >= ROOM.MAX_Y - p.radius - 4) {
        enterRoom(room.doors.S, 'S');
      } else if (room.doors.W && Math.abs(p.y - ROOM.H * 0.5) < hw && p.x <= ROOM.MIN_X + p.radius + 4) {
        enterRoom(room.doors.W, 'W');
      } else if (room.doors.E && Math.abs(p.y - ROOM.H * 0.5) < hw && p.x >= ROOM.MAX_X - p.radius - 4) {
        enterRoom(room.doors.E, 'E');
      }
    }

    // Particles & floating text
    for (var f = run.particles.length - 1; f >= 0; f--) {
      var pt = run.particles[f];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
      if (pt.life <= 0) run.particles.splice(f, 1);
    }
    if (run.rings) {
      for (var rg = run.rings.length - 1; rg >= 0; rg--) {
        var rObj = run.rings[rg];
        rObj.life -= dt;
        var rp = 1 - Math.max(0, rObj.life / rObj.maxLife);
        rObj.r = 8 + (rObj.maxR - 8) * (1 - Math.pow(1 - rp, 2));
        if (rObj.life <= 0) run.rings.splice(rg, 1);
      }
    }
    if (run.slashes) {
      for (var sl = run.slashes.length - 1; sl >= 0; sl--) {
        run.slashes[sl].life -= dt;
        if (run.slashes[sl].life <= 0) run.slashes.splice(sl, 1);
      }
    }
    for (var t = run.floatTexts.length - 1; t >= 0; t--) {
      var ft = run.floatTexts[t];
      ft.life -= dt;
      ft.y -= 34 * dt;
      if (ft.life <= 0) run.floatTexts.splice(t, 1);
    }
  }

  function oiSkip(a, b) {
    return a === b;
  }

  // ---------- Rendering ----------
  function resize() {
    if (!canvas) return;
    viewW = global.innerWidth;
    viewH = global.innerHeight;
    dpr = Math.min(2, global.devicePixelRatio || 1);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);

    var portrait = viewH > viewW * 1.05;
    if (portrait) {
      // Reserve top band for slim HUD and bottom band for ergonomic touch pads!
      var topPad = 76;
      var availH = Math.max(200, viewH * 0.54);
      var scale = Math.min((viewW - 12) / ROOM.W, availH / ROOM.H);
      roomScale = scale;
      roomOffX = (viewW - ROOM.W * scale) * 0.5;
      roomOffY = topPad + Math.max(0, (availH - ROOM.H * scale) * 0.42);
    } else {
      var padX = 16;
      var padY = 66;
      var lScale = Math.min((viewW - padX * 2) / ROOM.W, (viewH - padY) / ROOM.H);
      roomScale = lScale;
      roomOffX = (viewW - ROOM.W * lScale) * 0.5;
      roomOffY = 56 + (viewH - 56 - ROOM.H * lScale) * 0.5;
    }
  }

  function render() {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0c0910';
    ctx.fillRect(0, 0, viewW, viewH);

    if (!run) return;
    var room = currentRoom();
    var theme = getFloorTheme(run.floorNum);

    var sx = 0;
    var sy = 0;
    if (shakeTime > 0 && !Save.meta.reduceShake) {
      sx = (Math.random() - 0.5) * 2 * shakeMag;
      sy = (Math.random() - 0.5) * 2 * shakeMag;
    }

    ctx.save();
    ctx.translate(roomOffX + sx, roomOffY + sy);
    ctx.scale(roomScale, roomScale);

    // Pre-baked static stone room backdrop (single drawImage call!)
    ctx.drawImage(Art.getRoomBackdrop(theme), 0, 0);
    if (decalCanvas) ctx.drawImage(decalCanvas, 0, 0);
    if (Art.drawRoomAtmosphere) Art.drawRoomAtmosphere(ctx, theme, room.type, simTime);

    // Doors
    Object.keys(room.doors).forEach(function (dir) {
      var tgtRoom = run.floorData.rooms[room.doors[dir]];
      Art.drawDoor(ctx, dir, tgtRoom ? tgtRoom.type : 'combat', room.cleared, simTime);
    });

    // Subtle start-room floor rune cue (zero text clutter)
    if (room.type === 'start' && Save.meta.showHints) {
      ctx.save();
      ctx.fillStyle = 'rgba(230, 184, 92, 0.34)';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CLEAR ROOMS · FIND TREASURE · DEFEAT BOSS', ROOM.W * 0.5, ROOM.H - 96);
      ctx.restore();
    }

    // Pillars & Urns
    for (var pi = 0; pi < run.activePillars.length; pi++) Art.drawPillar(ctx, run.activePillars[pi], theme);
    for (var ui = 0; ui < room.urns.length; ui++) {
      if (room.urns[ui].alive) Art.drawUrn(ctx, room.urns[ui]);
    }

    // Stairs portal
    if (room.stairs) Art.drawStairs(ctx, ROOM.W * 0.5, ROOM.H * 0.5, simTime);

    // Pedestals
    for (var pd = 0; pd < room.pedestals.length; pd++) {
      var ped = room.pedestals[pd];
      Art.drawPedestal(ctx, ped, simTime, run.player.qp >= ped.price);
    }

    // Pickups
    for (var pk = 0; pk < room.pickups.length; pk++) Art.drawPickup(ctx, room.pickups[pk], simTime);

    // Enemies & Boss
    for (var ei = 0; ei < run.enemies.length; ei++) Art.drawEnemy(ctx, run.enemies[ei], simTime);
    if (run.boss) Art.drawBoss(ctx, run.boss, simTime);

    // UBW orbiting swords
    var p = run.player;
    if (p.hasUbw) {
      var oc = 2 + (p.ubwLevel || 1);
      for (var o = 0; o < oc; o++) {
        var oa = simTime * 3.1 + (o * Math.PI * 2) / oc;
        ctx.save();
        ctx.translate(p.x + Math.cos(oa) * 46, p.y + Math.sin(oa) * 46);
        ctx.rotate(oa + Math.PI * 0.5);
        if (Art.drawUbwSword) {
          Art.drawUbwSword(ctx, 0, 0, 0);
        } else {
          ctx.fillStyle = '#ffd28a';
          ctx.strokeStyle = '#5a2810';
          ctx.lineWidth = 1.5;
          ctx.fillRect(-3, -12, 6, 24);
          ctx.strokeRect(-3, -12, 6, 24);
        }
        ctx.restore();
      }
    }

    // Archer (Player)
    Art.drawArcher(ctx, p, simTime);

    // Projectiles
    for (var pr = 0; pr < run.projectiles.length; pr++) Art.drawProjectile(ctx, run.projectiles[pr]);

    // Particles
    for (var f = 0; f < run.particles.length; f++) {
      var pt = run.particles[f];
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Expanding shockwave rings
    if (run.rings) {
      for (var rg = 0; rg < run.rings.length; rg++) {
        var rObj = run.rings[rg];
        var rf = Math.max(0, rObj.life / rObj.maxLife);
        ctx.globalAlpha = rf * 0.85;
        ctx.strokeStyle = rObj.color;
        ctx.lineWidth = rObj.w * rf + 0.8;
        ctx.beginPath(); ctx.arc(rObj.x, rObj.y, rObj.r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Directional hit slash arcs
    if (run.slashes) {
      for (var sl = 0; sl < run.slashes.length; sl++) {
        var sObj = run.slashes[sl];
        var sf = Math.max(0, sObj.life / sObj.maxLife);
        ctx.save();
        ctx.translate(sObj.x, sObj.y);
        ctx.rotate(sObj.angle);
        ctx.globalAlpha = sf;
        ctx.fillStyle = sObj.color;
        ctx.beginPath();
        ctx.moveTo(-sObj.size, 0); ctx.quadraticCurveTo(0, -5 * sf, sObj.size, 0);
        ctx.quadraticCurveTo(0, 5 * sf, -sObj.size, 0);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }

    // Floating damage/ward numbers with crisp pop scale
    ctx.textAlign = 'center';
    for (var t = 0; t < run.floatTexts.length; t++) {
      var ft = run.floatTexts[t];
      var lf = Math.max(0, ft.life / 0.55);
      var pop = lf > 0.8 ? 1 + (lf - 0.8) * 1.4 : 1;
      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.scale(pop, pop);
      ctx.globalAlpha = Math.min(1, lf * 1.5);
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillStyle = '#12080e';
      ctx.fillText(ft.text, 1.5, 1.5);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (Art.drawRoomMotesOverlay) Art.drawRoomMotesOverlay(ctx, theme, simTime);

    if (fadeAlpha > 0) {
      ctx.fillStyle = 'rgba(8, 5, 11, ' + fadeAlpha + ')';
      ctx.fillRect(0, 0, ROOM.W, ROOM.H);
    }

    ctx.restore();

    // Update thin cooldown overlay rings & minimap
    updateActionVisuals();
    drawMinimap();
  }

  function updateActionVisuals() {
    if (!run || !uiRefs.stepCdRing) return;
    var p = run.player;
    var stepPct = p.stepCooldown > 0 ? clamp(p.stepCdTimer / p.stepCooldown, 0, 1) * 100 : 0;
    uiRefs.stepCdRing.style.height = stepPct + '%';
    if (uiRefs.npBadge) uiRefs.npBadge.textContent = p.npCharges;
    if (uiRefs.btnNp) uiRefs.btnNp.classList.toggle('disabled', p.npCharges <= 0);
    if (run.boss && uiRefs.bossBarWrap) {
      uiRefs.bossBarWrap.classList.remove('hidden');
      uiRefs.bossName.textContent = run.boss.name;
      uiRefs.bossBarFill.style.width = clamp((run.boss.hp / run.boss.maxHp) * 100, 0, 100) + '%';
    } else if (uiRefs.bossBarWrap) {
      uiRefs.bossBarWrap.classList.add('hidden');
    }
  }

  function drawMinimap() {
    if (!minimapCtx || !run) return;
    var mw = minimapCanvas.width;
    var mh = minimapCanvas.height;
    minimapCtx.clearRect(0, 0, mw, mh);

    var rooms = run.floorData.rooms;
    var keysList = Object.keys(rooms);
    var cx = mw * 0.5;
    var cy = mh * 0.5;
    var cellW = 11;
    var cellH = 8;

    keysList.forEach(function (k) {
      var r = rooms[k];
      // Show visited rooms + adjacent unvisited rooms (classic Isaac sightline!)
      var adjacent = false;
      Object.keys(r.doors).forEach(function (d) {
        var nr = rooms[r.doors[d]];
        if (nr && nr.visited) adjacent = true;
      });
      if (!r.visited && !adjacent) return;

      var x = cx + r.gx * (cellW + 2) - cellW * 0.5;
      var y = cy + r.gy * (cellH + 2) - cellH * 0.5;
      if (k === run.roomKey) minimapCtx.fillStyle = '#ffffff';
      else if (r.type === 'boss') minimapCtx.fillStyle = '#ff4e60';
      else if (r.type === 'treasure') minimapCtx.fillStyle = '#e6b85c';
      else if (r.type === 'shop') minimapCtx.fillStyle = '#57c7d4';
      else minimapCtx.fillStyle = r.visited ? '#9d8fa6' : '#403647';

      minimapCtx.fillRect(Math.round(x), Math.round(y), cellW, cellH);
    });
  }

  function notifyHud() {
    if (!run) return;
    var p = run.player;
    callbacks.onHudUpdate({
      hp: p.hp,
      maxHp: p.maxHp,
      wardHp: p.wardHp,
      qp: p.qp,
      npCharges: p.npCharges,
      npMaxCharges: p.npMaxCharges,
      floorNum: run.floorNum,
      ascension: run.ascension,
      roomsCleared: run.roomsCleared,
      score: run.score,
      damage: p.damage,
      fireRate: p.fireRate,
      speed: p.speed,
      items: p.items.slice()
    });
  }

  function loop(ts) {
    rafId = global.requestAnimationFrame(loop);
    if (!lastTime) lastTime = ts;
    var rawDt = (ts - lastTime) / 1000;
    lastTime = ts;
    var dt = Math.min(0.05, Math.max(0.001, rawDt));
    fpsEst = fpsEst * 0.92 + (1 / Math.max(0.001, rawDt)) * 0.08;

    if (running && !paused && run) {
      update(dt);
    }
    render();
  }

  // ---------- Dedicated Non-Swapping PointerId Touch Controls ----------
  function bindTouchStick(zoneEl, baseEl, knobEl, stickObj, maxRadius) {
    if (!zoneEl || !baseEl || !knobEl) return;

    function resetKnob() {
      stickObj.id = null;
      stickObj.active = false;
      stickObj.dx = 0;
      stickObj.dy = 0;
      knobEl.style.transform = 'translate(0px, 0px)';
    }

    function updateKnob(cx, cy) {
      var ox = cx - stickObj.startX;
      var oy = cy - stickObj.startY;
      var d = Math.hypot(ox, oy);
      if (d > maxRadius) {
        ox = (ox / d) * maxRadius;
        oy = (oy / d) * maxRadius;
      }
      stickObj.dx = ox / maxRadius;
      stickObj.dy = oy / maxRadius;
      knobEl.style.transform = 'translate(' + ox.toFixed(1) + 'px, ' + oy.toFixed(1) + 'px)';
    }

    zoneEl.addEventListener('pointerdown', function (ev) {
      if (stickObj.id !== null) return; // ignore extra finger inside same zone
      Save.unlockAudio();
      ev.preventDefault();
      stickObj.id = ev.pointerId;
      stickObj.active = true;
      stickObj.startX = ev.clientX;
      stickObj.startY = ev.clientY;
      try { zoneEl.setPointerCapture(ev.pointerId); } catch (err) {}
      updateKnob(ev.clientX, ev.clientY);
    }, { passive: false });

    zoneEl.addEventListener('pointermove', function (ev) {
      if (ev.pointerId !== stickObj.id) return;
      ev.preventDefault();
      updateKnob(ev.clientX, ev.clientY);
    }, { passive: false });

    function onEnd(ev) {
      if (ev.pointerId !== stickObj.id) return;
      resetKnob();
    }

    zoneEl.addEventListener('pointerup', onEnd);
    zoneEl.addEventListener('pointercancel', onEnd);
    zoneEl.addEventListener('lostpointercapture', onEnd);
  }

  function bindInputs() {
    global.addEventListener('keydown', function (ev) {
      keys[ev.code] = true;
      if (ev.code === 'Space' || ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') {
        if (running && !paused) { ev.preventDefault(); tryStep(); }
      } else if (ev.code === 'KeyE' || ev.code === 'KeyQ') {
        if (running && !paused) { ev.preventDefault(); tryFireNp(); }
      } else if (ev.code === 'Escape' || ev.code === 'KeyP') {
        if (running) setPaused(!paused);
      } else if (ev.code === 'KeyM') {
        Save.meta.muted = !Save.meta.muted;
        Save.saveMeta();
        notifyHud();
      }
    });

    global.addEventListener('keyup', function (ev) {
      keys[ev.code] = false;
    });

    // Optional desktop mouse aiming on arena canvas (does not affect touch!)
    canvas.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType !== 'mouse' || !running || paused) return;
      Save.unlockAudio();
      mouseAim.active = true;
      mouseAim.x = (ev.clientX - roomOffX) / roomScale;
      mouseAim.y = (ev.clientY - roomOffY) / roomScale;
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!mouseAim.active || ev.pointerType !== 'mouse') return;
      mouseAim.x = (ev.clientX - roomOffX) / roomScale;
      mouseAim.y = (ev.clientY - roomOffY) / roomScale;
    });
    global.addEventListener('pointerup', function (ev) {
      if (ev.pointerType === 'mouse') mouseAim.active = false;
    });

    // Prevent stuck keys or lost progress when switching apps on Android
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && running) {
        keys = {};
        persistRun();
        if (!paused) setPaused(true);
      }
    });
    global.addEventListener('pagehide', function () {
      if (running) persistRun();
    });
    global.addEventListener('resize', resize);
  }

  function setPaused(val) {
    if (!running) return;
    paused = !!val;
    if (paused) {
      keys = {};
      moveStick.id = null; moveStick.active = false; moveStick.dx = 0; moveStick.dy = 0;
      aimStick.id = null; aimStick.active = false; aimStick.dx = 0; aimStick.dy = 0;
      persistRun();
    }
    callbacks.onPauseChange(paused);
  }

  function stopToTitle() {
    if (running) persistRun();
    running = false;
    paused = false;
    keys = {};
  }

  function init(refs, cbs) {
    canvas = refs.canvas;
    ctx = canvas.getContext('2d');
    minimapCanvas = refs.minimapCanvas;
    minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
    uiRefs = refs;
    if (cbs) callbacks = Object.assign(callbacks, cbs);

    bindTouchStick(refs.leftPadZone, refs.moveBase, refs.moveKnob, moveStick, 40);
    bindTouchStick(refs.rightPadZone, refs.aimBase, refs.aimKnob, aimStick, 40);
    if (refs.btnStep) {
      refs.btnStep.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        Save.unlockAudio();
        tryStep();
      }, { passive: false });
    }
    if (refs.btnNp) {
      refs.btnNp.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        Save.unlockAudio();
        tryFireNp();
      }, { passive: false });
    }

    bindInputs();
    resize();
    lastTime = 0;
    rafId = global.requestAnimationFrame(loop);
  }

  // Self-reporting debug instrumentation (gamedev-gameplay-systems / verification)
  global.TRACE_DEBUG = {
    getState: function () {
      if (!run) return { running: false };
      var r = currentRoom();
      return {
        running: running,
        paused: paused,
        fps: Math.round(fpsEst),
        floor: run.floorNum,
        roomKey: run.roomKey,
        roomType: r ? r.type : null,
        roomCleared: r ? r.cleared : null,
        player: { x: Math.round(run.player.x), y: Math.round(run.player.y), hp: run.player.hp, ward: run.player.wardHp, qp: run.player.qp, np: run.player.npCharges },
        enemies: run.enemies.length,
        hasBoss: !!run.boss,
        projectiles: run.projectiles.length,
        touches: { move: moveStick.id, aim: aimStick.id }
      };
    }
  };

  global.Engine = {
    init: init,
    startNewRun: startNewRun,
    resumeSavedRun: resumeSavedRun,
    setPaused: setPaused,
    stopToTitle: stopToTitle,
    tryStep: tryStep,
    tryFireNp: tryFireNp,
    isRunning: function () { return running; },
    isPaused: function () { return paused; }
  };
})(window);
