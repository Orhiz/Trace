(function () {
  "use strict";

  const DATA = window.GAME_DATA;

  // Populate later when cleaned *-clean.png + *-frames.json sheets are uploaded to assets/
  const ASSET_MANIFEST = {};

  const loadedSheets = {};
  const roomBackdrops = {};

  function computeMedianHeight(frames, animNames) {
    const heights = [];
    for (let i = 0; i < animNames.length; i++) {
      const list = frames[animNames[i]];
      if (!list) continue;
      for (let j = 0; j < list.length; j++) {
        heights.push(list[j].h);
      }
    }
    if (!heights.length) return 64;
    heights.sort(function (a, b) { return a - b; });
    return heights[Math.floor(heights.length / 2)];
  }

  function loadSheet(key, cfg) {
    return new Promise(function (resolve) {
      const img = new Image();
      let json = null;
      let done = 0;

      function finish() {
        done++;
        if (done < 2) return;
        if (img.naturalWidth > 0 && json && json.frames) {
          const refH = computeMedianHeight(json.frames, cfg.refAnims || ["idle", "walk", "run"]);
          loadedSheets[key] = { img: img, meta: json, refH: refH };
        }
        resolve();
      }

      img.onload = finish;
      img.onerror = finish;
      img.src = cfg.img;

      fetch(cfg.json)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { json = d; finish(); })
        .catch(function () { finish(); });
    });
  }

  function bakeRoomBackdrop(roomType) {
    const T = DATA.TILE_SIZE;
    const cols = DATA.ROOM_COLS;
    const rows = DATA.ROOM_ROWS;
    const W = cols * T;
    const H = rows * T;

    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    // Color themes inspired by Fuyuki Church/Temple & UBW steel tones
    let floorA = "#1c1c26";
    let floorB = "#181822";
    let wallTop = "#2a2835";
    let wallTrim = "#443f55";
    let accent = "rgba(56, 214, 232, 0.14)";

    if (roomType === "treasure") {
      floorA = "#231f24";
      floorB = "#1d1a1f";
      wallTop = "#332c28";
      wallTrim = "#8c6d3f";
      accent = "rgba(245, 185, 66, 0.2)";
    } else if (roomType === "boss") {
      floorA = "#26181f";
      floorB = "#201319";
      wallTop = "#361e26";
      wallTrim = "#8f273a";
      accent = "rgba(224, 49, 75, 0.24)";
    } else if (roomType === "start") {
      floorA = "#1d1f2b";
      floorB = "#191a25";
      wallTop = "#2d2f42";
      wallTrim = "#4d5270";
      accent = "rgba(56, 214, 232, 0.2)";
    }

    // Outer walls
    ctx.fillStyle = wallTop;
    ctx.fillRect(0, 0, W, H);

    // Subtle stone wall blocks along perimeter
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    for (let cx = 0; cx < cols; cx++) {
      ctx.fillRect(cx * T + 2, 2, T - 4, T - 10);
      ctx.fillRect(cx * T + 2, (rows - 1) * T + 8, T - 4, T - 10);
    }
    for (let ry = 1; ry < rows - 1; ry++) {
      ctx.fillRect(2, ry * T + 2, T - 10, T - 4);
      ctx.fillRect((cols - 1) * T + 8, ry * T + 2, T - 10, T - 4);
    }

    // Inner playable floor tiles
    for (let ry = 1; ry < rows - 1; ry++) {
      for (let cx = 1; cx < cols - 1; cx++) {
        ctx.fillStyle = (cx + ry) % 2 === 0 ? floorA : floorB;
        ctx.fillRect(cx * T, ry * T, T, T);

        // Tile bevel
        ctx.strokeStyle = "rgba(255,255,255,0.035)";
        ctx.lineWidth = 1;
        ctx.strokeRect(cx * T + 0.5, ry * T + 0.5, T - 1, T - 1);

        // Occasional subtle cracked stone mark
        if ((cx * 7 + ry * 13) % 11 === 0) {
          ctx.strokeStyle = "rgba(0,0,0,0.28)";
          ctx.beginPath();
          ctx.moveTo(cx * T + 14, ry * T + 18);
          ctx.lineTo(cx * T + 30, ry * T + 28);
          ctx.lineTo(cx * T + 44, ry * T + 22);
          ctx.stroke();
        }
      }
    }

    // Inner wall border trim
    ctx.strokeStyle = wallTrim;
    ctx.lineWidth = 4;
    ctx.strokeRect(T + 2, T + 2, (cols - 2) * T - 4, (rows - 2) * T - 4);

    // Center summoning circle motif (subtle, non-distracting)
    const midX = W * 0.5;
    const midY = H * 0.5;
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    const ringR = roomType === "boss" ? 132 : 96;
    ctx.beginPath();
    ctx.arc(midX, midY, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(midX, midY, ringR - 14, 0, Math.PI * 2);
    ctx.stroke();

    // Clean geometric star lines
    if (roomType === "start" || roomType === "boss" || roomType === "treasure") {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 - Math.PI / 2;
        const px = midX + Math.cos(a) * (ringR - 14);
        const py = midY + Math.sin(a) * (ringR - 14);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();

    return c;
  }

  const GameArt = {
    loadAll: function () {
      const keys = Object.keys(ASSET_MANIFEST);
      if (!keys.length) return Promise.resolve();
      return Promise.all(keys.map(function (k) { return loadSheet(k, ASSET_MANIFEST[k]); }));
    },

    getRoomBackdrop: function (roomType) {
      if (!roomBackdrops[roomType]) {
        roomBackdrops[roomType] = bakeRoomBackdrop(roomType);
      }
      return roomBackdrops[roomType];
    },

    // Bottom-center aligned sprite renderer scaled by median idle/walk height
    drawSprite: function (ctx, key, anim, time, x, yFeet, opts) {
      const sheet = loadedSheets[key];
      if (!sheet) return false;
      const list = sheet.meta.frames[anim] || sheet.meta.frames.idle;
      if (!list || !list.length) return false;

      const fps = (opts && opts.fps) || 8;
      const targetH = (opts && opts.height) || 52;
      const facing = (opts && opts.facing) || 1;
      const frame = list[Math.floor(time * fps) % list.length];
      const scale = targetH / sheet.refH;
      const dw = frame.w * scale;
      const dh = frame.h * scale;

      ctx.save();
      ctx.translate(x, yFeet);
      if (facing < 0) ctx.scale(-1, 1);
      ctx.drawImage(sheet.img, frame.x, frame.y, frame.w, frame.h, -dw * 0.5, -dh, dw, dh);
      ctx.restore();
      return true;
    },

    drawDoor: function (ctx, side, cx, cy, isOpen, roomType, isKeyLocked) {
      const T = DATA.TILE_SIZE;
      const w = side === "left" || side === "right" ? T : T + 10;
      const h = side === "top" || side === "bottom" ? T : T + 10;

      ctx.save();
      ctx.translate(cx, cy);

      let frameCol = "#5f657a";
      let innerCol = isOpen ? "#0a0a10" : "#262834";
      if (roomType === "treasure" && !isKeyLocked) {
        frameCol = "#f5b942";
        innerCol = isOpen ? "#1c1508" : "#4a3812";
      } else if (roomType === "boss") {
        frameCol = "#e0314b";
        innerCol = isOpen ? "#18060a" : "#47111a";
      }

      ctx.fillStyle = frameCol;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);

      ctx.fillStyle = innerCol;
      ctx.fillRect(-w * 0.36, -h * 0.36, w * 0.72, h * 0.72);

      if (isKeyLocked) {
        ctx.fillStyle = "#f5b942";
        ctx.strokeStyle = "#241905";
        ctx.lineWidth = 2;
        ctx.fillRect(-9, -4, 18, 14);
        ctx.strokeRect(-9, -4, 18, 14);
        ctx.beginPath();
        ctx.arc(0, -5, 6, Math.PI, 0);
        ctx.strokeStyle = "#ffe89e";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = "#1a1204";
        ctx.fillRect(-1.5, 1, 3, 5);
      } else if (!isOpen) {
        // Locked combat seal bars
        ctx.fillStyle = "#e0314b";
        ctx.fillRect(-w * 0.36, -4, w * 0.72, 3);
        ctx.fillRect(-w * 0.36, 4, w * 0.72, 3);
      } else {
        // Subtle open glow stripe
        ctx.fillStyle = roomType === "treasure"
          ? "rgba(245, 185, 66, 0.55)"
          : roomType === "boss"
            ? "rgba(224, 49, 75, 0.65)"
            : "rgba(56, 214, 232, 0.4)";
        ctx.fillRect(-w * 0.22, -h * 0.22, w * 0.44, h * 0.44);
      }

      // Boss diamond / Treasure coin emblem on frame
      if (roomType === "treasure") {
        ctx.fillStyle = "#ffe89e";
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
      } else if (roomType === "boss") {
        ctx.fillStyle = "#ffccd5";
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(8, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    },

    drawObstacle: function (ctx, x, y, w, h, roomType) {
      const topCol = roomType === "boss" ? "#4e2834" : roomType === "treasure" ? "#4e412e" : "#3a3e52";
      const sideCol = roomType === "boss" ? "#2e161d" : roomType === "treasure" ? "#2d2518" : "#222430";
      ctx.fillStyle = sideCol;
      ctx.fillRect(x + 3, y + 6, w - 6, h - 6);
      ctx.fillStyle = topCol;
      ctx.fillRect(x + 3, y + 2, w - 6, h - 14);
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 4, y + 3, w - 8, h - 16);
    },

    drawArcher: function (ctx, p, time) {
      const bob = p.moving ? Math.sin(time * 14) * 2.5 : Math.sin(time * 4) * 1;
      const feetY = p.y + p.radius;

      // Ground contact shadow
      ctx.fillStyle = "rgba(0,0,0,0.42)";
      ctx.beginPath();
      ctx.ellipse(p.x, feetY - 1, p.radius * 0.95, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Try real sprite sheet first
      if (this.drawSprite(ctx, "archer", p.moving ? "walk" : "idle", time, p.x, feetY, { height: 50, facing: p.facing })) {
        return;
      }

      // Flash cleanly while invulnerable
      if (p.invuln > 0 && Math.floor(time * 16) % 2 === 0) return;

      ctx.save();
      ctx.translate(p.x, p.y + bob);

      // UBW aura ring when active
      if (p.ubwTimer > 0) {
        ctx.strokeStyle = "#ff922b";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius + 9 + Math.sin(time * 20) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Rho Aias pink-gold orbiting petal shield
      if (p.hasRhoAias && p.rhoAiasActive) {
        const a = time * 3.1;
        const sx = Math.cos(a) * (p.radius + 11);
        const sy = Math.sin(a) * (p.radius + 11);
        ctx.fillStyle = "#f06595";
        ctx.strokeStyle = "#ffe0ec";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy - 7);
        ctx.lineTo(sx + 6, sy);
        ctx.lineTo(sx, sy + 7);
        ctx.lineTo(sx - 6, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Crimson shroud coat
      ctx.fillStyle = "#b81d33";
      ctx.strokeStyle = "#16161f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, -2);
      ctx.lineTo(12, -2);
      ctx.lineTo(15, 16);
      ctx.lineTo(-15, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Dark tactical chestplate
      ctx.fillStyle = "#262834";
      ctx.fillRect(-8, -3, 16, 12);
      ctx.fillStyle = "#e0314b";
      ctx.fillRect(-7, 2, 14, 3);

      // Head
      ctx.fillStyle = "#e8be9e";
      ctx.beginPath();
      ctx.arc(0, -10, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Silver-white spiked hair
      ctx.fillStyle = "#eef1f7";
      ctx.beginPath();
      ctx.moveTo(-10, -11);
      ctx.lineTo(-7, -21);
      ctx.lineTo(-2, -18);
      ctx.lineTo(3, -22);
      ctx.lineTo(8, -17);
      ctx.lineTo(11, -11);
      ctx.lineTo(4, -13);
      ctx.lineTo(0, -11);
      ctx.lineTo(-5, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Held twin blades (Kanshou black left, Bakuya white right)
      ctx.save();
      ctx.translate(-12 * p.facing, 4);
      ctx.rotate(-0.6 * p.facing);
      ctx.fillStyle = "#1c202b";
      ctx.fillRect(-2, -11, 4, 14);
      ctx.restore();

      ctx.save();
      ctx.translate(12 * p.facing, 3);
      ctx.rotate(0.6 * p.facing);
      ctx.fillStyle = "#f4f6fc";
      ctx.fillRect(-2, -11, 4, 14);
      ctx.restore();

      ctx.restore();
    },

    drawBladeProjectile: function (ctx, b) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);

      const s = b.scale || 1;
      ctx.scale(s, s);

      if (b.kind === "ubw") {
        ctx.fillStyle = "#ff922b";
        ctx.strokeStyle = "#fff3bf";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(-10, -4);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-10, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.pierce) {
        ctx.fillStyle = "#ff7a18";
        ctx.strokeStyle = "#ffe8cc";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(-8, -5);
        ctx.lineTo(-12, 0);
        ctx.lineTo(-8, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.variant === 0) {
        // Kanshou (obsidian blade with cyan edge)
        ctx.fillStyle = "#181c28";
        ctx.strokeStyle = "#38d6e8";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(2, -4.5);
        ctx.lineTo(-12, -2);
        ctx.lineTo(-12, 2);
        ctx.lineTo(2, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Bakuya (silver-white blade with dark outline)
        ctx.fillStyle = "#f4f6fc";
        ctx.strokeStyle = "#2b3040";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(2, -4.5);
        ctx.lineTo(-12, -2);
        ctx.lineTo(-12, 2);
        ctx.lineTo(2, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    },

    drawEnemy: function (ctx, e, time) {
      const feetY = e.y + e.radius;
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.beginPath();
      ctx.ellipse(e.x, feetY - 1, e.radius * 0.9, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      if (this.drawSprite(ctx, e.type, "idle", time, e.x, feetY, { height: e.type === "lancer" ? 60 : 46, facing: e.facing })) {
        return;
      }

      const flash = e.hitFlash > 0;
      ctx.save();
      ctx.translate(e.x, e.y);

      if (e.type === "skeleton") {
        // Dragon Tooth Warrior
        const wobble = Math.sin(time * 9 + e.seed) * 2;
        ctx.translate(0, wobble);
        ctx.fillStyle = flash ? "#ffffff" : "#d9d2c5";
        ctx.strokeStyle = "#18141c";
        ctx.lineWidth = 2;
        ctx.fillRect(-10, -4, 20, 18);
        ctx.strokeRect(-10, -4, 20, 18);
        // Skull head
        ctx.beginPath();
        ctx.arc(0, -10, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Amber glowing eyes
        ctx.fillStyle = "#ff922b";
        ctx.fillRect(-5, -12, 3, 3);
        ctx.fillRect(2, -12, 3, 3);
        // Bone blade
        ctx.fillStyle = "#c8cfd9";
        ctx.fillRect(10 * e.facing - 2, -12, 4, 20);
      } else if (e.type === "wisp") {
        // Shadow Wisp
        const floatY = Math.sin(time * 6 + e.seed) * 4;
        ctx.translate(0, floatY);
        ctx.fillStyle = flash ? "#ffffff" : e.telegraph > 0 ? "#ff8787" : "#6741d9";
        ctx.strokeStyle = "#1b102d";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius - 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffe3e3";
        ctx.beginPath();
        ctx.arc(0, -2, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.type === "golem") {
        // Bone Brute
        ctx.fillStyle = flash ? "#ffffff" : e.telegraph > 0 ? "#fcc419" : "#6c757d";
        ctx.strokeStyle = "#16171d";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-18, -16, 36, 32, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#e0314b";
        ctx.fillRect(-9, -6, 6, 4);
        ctx.fillRect(3, -6, 6, 4);
      } else if (e.type === "lancer") {
        // Boss: Lancer (Cu Chulainn) — cobalt armor + crimson Gae Bolg
        const bob = Math.sin(time * 7) * 2;
        ctx.translate(0, bob);
        // Cobalt bodysuit
        ctx.fillStyle = flash ? "#ffffff" : "#1c65b8";
        ctx.strokeStyle = "#0b192c";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-13, -6, 26, 26, 6);
        ctx.fill();
        ctx.stroke();
        // Silver pauldrons
        ctx.fillStyle = flash ? "#ffffff" : "#ced4da";
        ctx.fillRect(-16, -6, 8, 9);
        ctx.fillRect(8, -6, 8, 9);
        // Head & blue ponytail hair
        ctx.fillStyle = "#f0c9a8";
        ctx.beginPath();
        ctx.arc(0, -14, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#1e78db";
        ctx.beginPath();
        ctx.moveTo(-11, -15);
        ctx.lineTo(-4, -26);
        ctx.lineTo(10, -22);
        ctx.lineTo(11, -14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Red eyes
        ctx.fillStyle = "#e0314b";
        ctx.fillRect(-4, -15, 3, 2);
        ctx.fillRect(2, -15, 3, 2);
        // Crimson Gae Bolg spear
        ctx.save();
        ctx.rotate(e.spearAngle || 0);
        ctx.fillStyle = "#c92a2a";
        ctx.strokeStyle = "#1a0608";
        ctx.lineWidth = 1.5;
        ctx.fillRect(-20, -3, 54, 6);
        ctx.strokeRect(-20, -3, 54, 6);
        ctx.beginPath();
        ctx.moveTo(42, 0);
        ctx.lineTo(30, -7);
        ctx.lineTo(30, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    },

    drawPickup: function (ctx, pk, time) {
      const bob = Math.sin(time * 5 + pk.seed) * 3;
      ctx.save();
      ctx.translate(pk.x, pk.y + bob);
      if (pk.type === "heart") {
        ctx.fillStyle = "#e0314b";
        ctx.strokeStyle = "#ffe3e3";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.bezierCurveTo(-12, -2, -10, -10, 0, -4);
        ctx.bezierCurveTo(10, -10, 12, -2, 0, 8);
        ctx.fill();
        ctx.stroke();
      } else if (pk.type === "key") {
        // Golden Mystic Key
        ctx.strokeStyle = "#241905";
        ctx.fillStyle = "#f5b942";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -5, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#181822";
        ctx.beginPath();
        ctx.arc(0, -5, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffe89e";
        ctx.fillRect(-1.8, 0, 3.6, 11);
        ctx.fillRect(1.8, 6, 4, 2.5);
        ctx.fillRect(1.8, 9.5, 3, 2);
      } else if (pk.type === "bomb") {
        // Broken Phantasm Jewel Bomb
        ctx.fillStyle = "#ff6b35";
        ctx.strokeStyle = "#fff3bf";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 2, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#2b2d42";
        ctx.fillRect(-3, -8, 6, 4);
        ctx.fillStyle = "#ffe066";
        ctx.beginPath();
        ctx.arc(3, -10, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Cyan Mana Shard
        ctx.fillStyle = "#38d6e8";
        ctx.strokeStyle = "#e3fafc";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    },

    drawBlastMark: function (ctx, m) {
      ctx.save();
      ctx.fillStyle = "rgba(8, 6, 10, 0.52)";
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(40, 22, 16, 0.35)";
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },

    drawPlacedBomb: function (ctx, bm, time) {
      const pct = 1 - Math.max(0, bm.fuse / bm.maxFuse);
      const pulse = 1 + Math.sin(time * (10 + pct * 28)) * (0.08 + pct * 0.14);
      const flash = Math.sin(time * (14 + pct * 34)) > 0.35;

      ctx.save();
      ctx.translate(bm.x, bm.y);

      // Subtle blast zone indicator ring
      ctx.strokeStyle = flash ? "rgba(255, 107, 53, 0.45)" : "rgba(255, 107, 53, 0.18)";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, bm.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.scale(pulse, pulse);
      ctx.fillStyle = flash ? "#fff3bf" : "#e8590c";
      ctx.strokeStyle = "#1a100c";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#2b2d42";
      ctx.fillRect(-4, -14, 8, 5);
      ctx.fillStyle = "#ffe066";
      ctx.beginPath();
      ctx.arc(2 + Math.sin(time * 24) * 2, -17, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },

    drawPedestal: function (ctx, item, x, y, time) {
      const bob = Math.sin(time * 4) * 4;
      ctx.save();
      ctx.translate(x, y);

      // Pedestal stone
      ctx.fillStyle = "#3e4152";
      ctx.strokeStyle = "#181924";
      ctx.lineWidth = 2;
      ctx.fillRect(-18, 2, 36, 18);
      ctx.strokeRect(-18, 2, 36, 18);
      ctx.fillStyle = "#5c6078";
      ctx.fillRect(-22, -4, 44, 8);
      ctx.strokeRect(-22, -4, 44, 8);

      // Floating Fate relic icon
      ctx.translate(0, -22 + bob);
      ctx.fillStyle = item.color;
      ctx.strokeStyle = item.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner emblem
      ctx.fillStyle = item.accent;
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(5, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(-5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },

    drawPortal: function (ctx, x, y, time) {
      const pulse = 1 + Math.sin(time * 6) * 0.08;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(pulse, pulse);

      ctx.strokeStyle = "#f5b942";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(245, 185, 66, 0.25)";
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();

      // Chalice silhouette
      ctx.fillStyle = "#ffe066";
      ctx.beginPath();
      ctx.moveTo(-10, -10);
      ctx.lineTo(10, -10);
      ctx.lineTo(6, 2);
      ctx.lineTo(-6, 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-2, 2, 4, 8);
      ctx.fillRect(-8, 9, 16, 3);
      ctx.restore();
    }
  };

  window.GameArt = GameArt;
})();
