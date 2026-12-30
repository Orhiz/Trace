/* TRACE ON: Fuyuki Sanctum — Sprite Atlas Loader & Procedural Vector Art
 * Supports sprite-tool.html exports (*-clean.png + *-frames.json) with:
 * - bottom-center feet alignment
 * - median-height scaling from idle/walk/run frames (prevents slash/aura distortion)
 * Zero ctx.shadowBlur inside hot entity draw loops.
 * Pre-baked offscreen room floor canvases keep 60 FPS on budget Android phones.
 */
(function (global) {
  'use strict';

  var ROOM = global.DATA.ROOM;

  // Keep empty until user uploads cleaned sprites to assets/ and shares exact filenames.
  // Example entry later:
  // archer: { image: 'assets/archer-clean.png', frames: 'assets/archer-frames.json', baseAnims: ['idle', 'walk', 'run'] }
  var ASSET_MANIFEST = {};

  var atlases = {};
  var backdropCache = {};

  function computeMedianHeight(framesList) {
    if (!framesList || !framesList.length) return 64;
    var hs = framesList.map(function (f) { return f.h || 64; }).sort(function (a, b) { return a - b; });
    var mid = Math.floor(hs.length / 2);
    return hs.length % 2 ? hs[mid] : (hs[mid - 1] + hs[mid]) * 0.5;
  }

  function loadAtlas(key, cfg) {
    var entry = { ready: false, img: null, data: null, medianH: 64 };
    atlases[key] = entry;
    if (!cfg || !cfg.image || !cfg.frames) return;

    var img = new Image();
    img.onload = function () {
      entry.img = img;
      if (entry.data) entry.ready = true;
    };
    img.onerror = function () {
      entry.ready = false;
    };
    img.src = cfg.image;

    fetch(cfg.frames)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (json) {
        if (!json || !Array.isArray(json.frames)) return;
        entry.data = json;
        var baseNames = cfg.baseAnims || ['idle', 'walk', 'run'];
        var baseFrames = json.frames.filter(function (f) {
          var label = (f.anim || f.name || '').toLowerCase();
          return baseNames.some(function (b) { return label.indexOf(b) !== -1; });
        });
        entry.medianH = computeMedianHeight(baseFrames.length ? baseFrames : json.frames);
        if (entry.img && entry.img.complete && entry.img.naturalWidth > 0) {
          entry.ready = true;
        }
      })
      .catch(function () {
        entry.ready = false;
      });
  }

  function initAssets() {
    Object.keys(ASSET_MANIFEST).forEach(function (k) {
      loadAtlas(k, ASSET_MANIFEST[k]);
    });
  }

  // Draws a sprite-tool.html frame anchored bottom-center by feet, scaled via median height
  function drawSpriteAnim(ctx, key, frameIndex, footX, footY, targetHeight, facingRight) {
    var entry = atlases[key];
    if (!entry || !entry.ready || !entry.data || !entry.data.frames.length) return false;
    var frames = entry.data.frames;
    var f = frames[Math.abs(frameIndex | 0) % frames.length];
    var scale = targetHeight / Math.max(1, entry.medianH);
    var dw = f.w * scale;
    var dh = f.h * scale;

    ctx.save();
    ctx.translate(footX, footY);
    if (facingRight === false) ctx.scale(-1, 1);
    ctx.drawImage(entry.img, f.x, f.y, f.w, f.h, -dw * 0.5, -dh, dw, dh);
    ctx.restore();
    return true;
  }

  // Deterministic pseudo-random helper for pre-baked floor stone details
  function hash2(x, y, seed) {
    var n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }

  function adjustHex(hex, amt) {
    var clean = hex.charAt(0) === '#' ? hex.slice(1) : hex;
    var num = parseInt(clean, 16);
    var r = Math.max(0, Math.min(255, ((num >> 16) & 255) + amt));
    var g = Math.max(0, Math.min(255, ((num >> 8) & 255) + amt));
    var b = Math.max(0, Math.min(255, (num & 255) + amt));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function getRoomBackdrop(floorTheme) {
    var key = 'f' + floorTheme.index;
    if (backdropCache[key]) return backdropCache[key];

    var c = document.createElement('canvas');
    c.width = ROOM.W;
    c.height = ROOM.H;
    var ctx = c.getContext('2d');
    var innerW = ROOM.W - ROOM.WALL * 2;
    var innerH = ROOM.H - ROOM.WALL * 2;
    var seed = floorTheme.index * 17;

    // Outer thick stone wall shell
    ctx.fillStyle = adjustHex(floorTheme.wallOuter, -6);
    ctx.fillRect(0, 0, ROOM.W, ROOM.H);

    // Staggered ashlar stone courses on outer walls
    function drawBrick(x, y, w, h, s) {
      var j = Math.round((s - 0.5) * 14);
      ctx.fillStyle = adjustHex(floorTheme.wallOuter, j + 4);
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,245,225,0.06)';
      ctx.fillRect(x + 1, y + 1, w - 2, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x + 1, y + h - 3, w - 2, 3);
      ctx.strokeStyle = 'rgba(0,0,0,0.52)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      if (s > 0.78) {
        ctx.strokeStyle = 'rgba(0,0,0,0.34)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.25, y + 2);
        ctx.lineTo(x + w * 0.42, y + h * 0.55);
        ctx.lineTo(x + w * 0.65, y + h - 3);
        ctx.stroke();
      }
    }

    var rowH = 24;
    for (var wy = 0; wy < ROOM.WALL - 14; wy += rowH) {
      var stagger = ((wy / rowH) % 2) * 32;
      for (var bx = -stagger; bx < ROOM.W; bx += 64) {
        drawBrick(bx, wy, 64, Math.min(rowH, ROOM.WALL - 14 - wy), hash2(bx, wy, seed + 1));
      }
    }
    for (var by = ROOM.H - ROOM.WALL + 14; by < ROOM.H; by += rowH) {
      var bStag = (Math.floor(by / rowH) % 2) * 32;
      for (var bbx = -bStag; bbx < ROOM.W; bbx += 64) {
        drawBrick(bbx, by, 64, Math.min(rowH, ROOM.H - by), hash2(bbx, by, seed + 2));
      }
    }
    for (var sy = ROOM.WALL - 14; sy < ROOM.H - ROOM.WALL + 14; sy += 34) {
      drawBrick(0, sy, ROOM.WALL - 14, 34, hash2(0, sy, seed + 3));
      drawBrick(ROOM.W - ROOM.WALL + 14, sy, ROOM.WALL - 14, 34, hash2(1, sy, seed + 4));
    }

    // Stepped 2.5D inner wall parapet / cornice lip
    ctx.fillStyle = adjustHex(floorTheme.wallTrim, -26);
    ctx.fillRect(ROOM.WALL - 16, ROOM.WALL - 16, innerW + 32, innerH + 32);
    ctx.fillStyle = adjustHex(floorTheme.wallTrim, 6);
    ctx.fillRect(ROOM.WALL - 14, ROOM.WALL - 14, innerW + 28, innerH + 28);
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(ROOM.WALL - 14, ROOM.WALL - 14, innerW + 28, innerH + 28);

    // Elevated upper stone wall inner face
    var lipTop = ctx.createLinearGradient(0, ROOM.WALL - 14, 0, ROOM.WALL);
    lipTop.addColorStop(0, adjustHex(floorTheme.wallTrim, 14));
    lipTop.addColorStop(1, adjustHex(floorTheme.wallOuter, -8));
    ctx.fillStyle = lipTop;
    ctx.fillRect(ROOM.WALL - 14, ROOM.WALL - 14, innerW + 28, 14);
    ctx.strokeStyle = 'rgba(255,235,205,0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ROOM.WALL - 12, ROOM.WALL - 12);
    ctx.lineTo(ROOM.W - ROOM.WALL + 12, ROOM.WALL - 12);
    ctx.stroke();

    // Clipped inner floor stonework
    ctx.save();
    ctx.beginPath();
    ctx.rect(ROOM.WALL, ROOM.WALL, innerW, innerH);
    ctx.clip();

    var ts = ROOM.TILE;
    var cols = Math.ceil(innerW / ts);
    var rows = Math.ceil(innerH / ts);

    for (var r = 0; r < rows; r++) {
      for (var col = 0; col < cols; col++) {
        var tx = ROOM.WALL + col * ts;
        var ty = ROOM.WALL + r * ts;
        var h = hash2(col, r, seed);
        var h2 = hash2(col + 13, r + 7, seed + 5);
        var alt = (r + col) % 2 === 0;
        var baseHex = alt ? floorTheme.floorA : floorTheme.floorB;
        var tone = Math.round((h - 0.5) * 10);

        ctx.fillStyle = adjustHex(baseHex, tone);
        ctx.fillRect(tx, ty, ts, ts);

        // Subtle weathered speckle grain (baked once = 0 runtime cost)
        for (var g = 0; g < 6; g++) {
          var gx = tx + hash2(col * 7 + g, r, seed) * (ts - 6) + 3;
          var gy = ty + hash2(col, r * 11 + g, seed + 2) * (ts - 6) + 3;
          ctx.fillStyle = g % 2 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.08)';
          ctx.fillRect(gx, gy, 2 + (g % 2), 2);
        }

        // Chamfered stone slab bevel & mortar groove
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(tx + 0.5, ty + 0.5, ts - 1, ts - 1);
        ctx.fillStyle = 'rgba(255,248,232,0.042)';
        ctx.fillRect(tx + 2, ty + 2, ts - 4, 2.5);
        ctx.fillRect(tx + 2, ty + 2, 2.5, ts - 4);
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.fillRect(tx + 2, ty + ts - 4, ts - 4, 2.5);

        // Branching weathered cracks
        if (h > 0.68) {
          ctx.strokeStyle = 'rgba(0,0,0,0.34)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(tx + ts * 0.2, ty + ts * (0.18 + (h - 0.68) * 1.1));
          ctx.lineTo(tx + ts * 0.48, ty + ts * 0.46);
          ctx.lineTo(tx + ts * 0.78, ty + ts * (0.64 - (h - 0.68) * 0.5));
          ctx.moveTo(tx + ts * 0.48, ty + ts * 0.46);
          ctx.lineTo(tx + ts * 0.58, ty + ts * 0.78);
          ctx.stroke();
          ctx.strokeStyle = floorTheme.index === 3 ? 'rgba(255,68,94,0.22)' : 'rgba(255,255,255,0.045)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(tx + ts * 0.2 + 1, ty + ts * (0.18 + (h - 0.68) * 1.1) + 1);
          ctx.lineTo(tx + ts * 0.48 + 1, ty + ts * 0.46 + 1);
          ctx.stroke();
        }

        // Biome floor storytelling
        if (floorTheme.index === 2 && h2 < 0.34) {
          ctx.fillStyle = 'rgba(74, 152, 94, 0.20)';
          ctx.beginPath();
          ctx.arc(tx + 6, ty + 6, 6 + h2 * 16, 0, Math.PI * 2);
          ctx.arc(tx + ts - 8, ty + ts - 8, 4 + h2 * 12, 0, Math.PI * 2);
          ctx.fill();
        } else if (floorTheme.index === 1 && h2 < 0.16) {
          ctx.fillStyle = 'rgba(235, 200, 150, 0.08)';
          ctx.beginPath();
          ctx.ellipse(tx + ts * h, ty + ts * (1 - h2), 3, 1.5, h * 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (floorTheme.index === 3 && h2 > 0.76) {
          ctx.strokeStyle = 'rgba(218, 46, 76, 0.24)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(tx + 4, ty + ts * h);
          ctx.lineTo(tx + ts * 0.55, ty + ts * 0.52);
          ctx.lineTo(tx + ts - 4, ty + ts * h2);
          ctx.stroke();
        }
      }
    }

    // Biome border runner / roots
    if (floorTheme.index === 1) {
      ctx.strokeStyle = 'rgba(214, 164, 91, 0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(ROOM.WALL + 14, ROOM.WALL + 14, innerW - 28, innerH - 28);
      ctx.strokeRect(ROOM.WALL + 20, ROOM.WALL + 20, innerW - 40, innerH - 40);
    } else if (floorTheme.index === 2) {
      ctx.strokeStyle = 'rgba(18, 30, 20, 0.45)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ROOM.WALL, ROOM.WALL + 52); ctx.quadraticCurveTo(ROOM.WALL + 36, ROOM.WALL + 64, ROOM.WALL + 72, ROOM.WALL + 22);
      ctx.moveTo(ROOM.W - ROOM.WALL, ROOM.H - ROOM.WALL - 58); ctx.quadraticCurveTo(ROOM.W - ROOM.WALL - 40, ROOM.H - ROOM.WALL - 62, ROOM.W - ROOM.WALL - 78, ROOM.H - ROOM.WALL - 18);
      ctx.stroke();
    }

    // Center temple magic circle motif
    var cx = ROOM.W * 0.5;
    var cy = ROOM.H * 0.5;
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.strokeStyle = floorTheme.accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(cx, cy, 118, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, 108, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 86, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 48, 0, Math.PI * 2); ctx.stroke();
    for (var i = 0; i < 6; i++) {
      var a = (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 86, cy + Math.sin(a) * 86);
      ctx.lineTo(cx + Math.cos(a + (Math.PI * 2) / 3) * 86, cy + Math.sin(a + (Math.PI * 2) / 3) * 86);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 108, cy + Math.sin(a) * 108, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (var d = 0; d < 24; d++) {
      var da = (d * Math.PI * 2) / 24;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(da) * 110, cy + Math.sin(da) * 110);
      ctx.lineTo(cx + Math.cos(da) * 117, cy + Math.sin(da) * 117);
      ctx.stroke();
    }
    ctx.restore();

    // Diagonal warm key / cool fill lighting wash
    var keyWash = ctx.createLinearGradient(ROOM.WALL, ROOM.WALL, ROOM.W - ROOM.WALL, ROOM.H - ROOM.WALL);
    keyWash.addColorStop(0, 'rgba(255, 224, 178, 0.065)');
    keyWash.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    keyWash.addColorStop(1, 'rgba(10, 6, 22, 0.22)');
    ctx.fillStyle = keyWash;
    ctx.fillRect(ROOM.WALL, ROOM.WALL, innerW, innerH);

    // Four-wall inner ambient occlusion gradients (zero shadowBlur)
    var gradTop = ctx.createLinearGradient(0, ROOM.WALL, 0, ROOM.WALL + 34);
    gradTop.addColorStop(0, 'rgba(0,0,0,0.56)');
    gradTop.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradTop;
    ctx.fillRect(ROOM.WALL, ROOM.WALL, innerW, 34);

    var gradBot = ctx.createLinearGradient(0, ROOM.H - ROOM.WALL, 0, ROOM.H - ROOM.WALL - 26);
    gradBot.addColorStop(0, 'rgba(0,0,0,0.42)');
    gradBot.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradBot;
    ctx.fillRect(ROOM.WALL, ROOM.H - ROOM.WALL - 26, innerW, 26);

    var gradLeft = ctx.createLinearGradient(ROOM.WALL, 0, ROOM.WALL + 26, 0);
    gradLeft.addColorStop(0, 'rgba(0,0,0,0.38)');
    gradLeft.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradLeft;
    ctx.fillRect(ROOM.WALL, ROOM.WALL, 26, innerH);

    var gradRight = ctx.createLinearGradient(ROOM.W - ROOM.WALL, 0, ROOM.W - ROOM.WALL - 26, 0);
    gradRight.addColorStop(0, 'rgba(0,0,0,0.38)');
    gradRight.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradRight;
    ctx.fillRect(ROOM.W - ROOM.WALL - 26, ROOM.WALL, 26, innerH);

    // Heavy octagonal corner brazier pedestals (flames animate in Pass 2)
    var corners = [
      [ROOM.WALL + 24, ROOM.WALL + 24],
      [ROOM.W - ROOM.WALL - 24, ROOM.WALL + 24],
      [ROOM.WALL + 24, ROOM.H - ROOM.WALL - 24],
      [ROOM.W - ROOM.WALL - 24, ROOM.H - ROOM.WALL - 24]
    ];
    corners.forEach(function (pt) {
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(pt[0] + 2, pt[1] + 5, 16, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#241c27';
      ctx.strokeStyle = floorTheme.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (var k = 0; k < 8; k++) {
        var ka = (k * Math.PI) / 4 + Math.PI / 8;
        var kx = pt[0] + Math.cos(ka) * 14;
        var ky = pt[1] + Math.sin(ka) * 14;
        if (k === 0) ctx.moveTo(kx, ky);
        else ctx.lineTo(kx, ky);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#120d14';
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#382018';
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 5, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
    backdropCache[key] = c;
    return c;
  }

  // ---------- Pre-Baked Glow Sprites, Braziers, Motes & Vignette ----------
  var glowCache = {};
  var vignetteCache = {};

  function hexToRgb(hex) {
    var clean = hex.charAt(0) === '#' ? hex.slice(1) : hex;
    var num = parseInt(clean, 16);
    return ((num >> 16) & 255) + ',' + ((num >> 8) & 255) + ',' + (num & 255);
  }

  function getGlowSprite(hex, size) {
    var s = size || 128;
    var key = hex + '_' + s;
    if (glowCache[key]) return glowCache[key];
    var c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    var gctx = c.getContext('2d');
    var rgb = hexToRgb(hex);
    var half = s * 0.5;
    var grad = gctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(' + rgb + ', 0.92)');
    grad.addColorStop(0.28, 'rgba(' + rgb + ', 0.42)');
    grad.addColorStop(0.65, 'rgba(' + rgb + ', 0.10)');
    grad.addColorStop(1, 'rgba(' + rgb + ', 0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, s, s);
    glowCache[key] = c;
    return c;
  }

  function getVignetteCanvas(floorTheme) {
    var key = 'v' + floorTheme.index;
    if (vignetteCache[key]) return vignetteCache[key];
    var c = document.createElement('canvas');
    c.width = ROOM.W;
    c.height = ROOM.H;
    var vctx = c.getContext('2d');
    var grad = vctx.createRadialGradient(ROOM.W * 0.5, ROOM.H * 0.48, ROOM.H * 0.28, ROOM.W * 0.5, ROOM.H * 0.5, ROOM.W * 0.62);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.7, 'rgba(8,5,14,0.12)');
    grad.addColorStop(1, floorTheme.vignette || 'rgba(8,5,14,0.44)');
    vctx.fillStyle = grad;
    vctx.fillRect(0, 0, ROOM.W, ROOM.H);
    vignetteCache[key] = c;
    return c;
  }

  function drawRoomAtmosphere(ctx, floorTheme, roomType, time) {
    var flameHex = floorTheme.index === 2 ? '#7be89a' : (floorTheme.index === 3 ? '#ff5268' : '#ff9f43');
    var coreHex = floorTheme.index === 2 ? '#e2fff0' : '#fff3c4';
    var glow = getGlowSprite(flameHex, 160);

    // Special room ambient center wash (subtle floor storytelling)
    if (roomType === 'treasure' || roomType === 'shop' || roomType === 'boss') {
      var rHex = roomType === 'treasure' ? '#ffd36b' : (roomType === 'shop' ? '#57d4e6' : '#ff334d');
      var rGlow = getGlowSprite(rHex, 256);
      var rPulse = (roomType === 'boss' ? 0.14 : 0.22) + Math.sin(time * 2.1) * 0.04;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = rPulse;
      var sz = roomType === 'boss' ? 460 : 340;
      ctx.drawImage(rGlow, ROOM.W * 0.5 - sz * 0.5, ROOM.H * 0.5 - sz * 0.5, sz, sz);
      ctx.restore();
    }

    // 4 animated corner brazier light pools & flickering flames
    var corners = [
      [ROOM.WALL + 24, ROOM.WALL + 24],
      [ROOM.W - ROOM.WALL - 24, ROOM.WALL + 24],
      [ROOM.WALL + 24, ROOM.H - ROOM.WALL - 24],
      [ROOM.W - ROOM.WALL - 24, ROOM.H - ROOM.WALL - 24]
    ];

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < corners.length; i++) {
      var pt = corners[i];
      var flick = 0.88 + Math.sin(time * 9.5 + i * 2.1) * 0.08 + Math.sin(time * 16.3 + i * 1.4) * 0.04;
      var rad = 112 * flick;
      ctx.globalAlpha = 0.24 * flick;
      ctx.drawImage(glow, pt[0] - rad, pt[1] - rad, rad * 2, rad * 2);
    }
    ctx.restore();

    for (var j = 0; j < corners.length; j++) {
      var bp = corners[j];
      var sway = Math.sin(time * 11 + j * 1.9) * 2.2;
      var h = 11 + Math.sin(time * 14 + j * 3.1) * 2.6;
      ctx.fillStyle = flameHex;
      ctx.beginPath();
      ctx.moveTo(bp[0] - 6, bp[1] + 1);
      ctx.quadraticCurveTo(bp[0] - 7, bp[1] - h * 0.6, bp[0] + sway, bp[1] - h);
      ctx.quadraticCurveTo(bp[0] + 7, bp[1] - h * 0.6, bp[0] + 6, bp[1] + 1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = coreHex;
      ctx.beginPath();
      ctx.ellipse(bp[0] + sway * 0.35, bp[1] - 3, 3.2, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRoomMotesOverlay(ctx, floorTheme, time) {
    // Pre-baked subtle outer vignette
    ctx.drawImage(getVignetteCanvas(floorTheme), 0, 0);

    // Lightweight deterministic floating dust / fireflies / embers
    var moteColor = floorTheme.index === 2 ? '#a8ffc4' : (floorTheme.index === 3 ? '#ff8294' : '#ffe2a6');
    var count = 10;
    ctx.save();
    ctx.fillStyle = moteColor;
    for (var i = 0; i < count; i++) {
      var sp = 0.08 + (i % 4) * 0.03;
      var mx = ROOM.WALL + 30 + (((i * 97 + time * 14 * sp * 10) % (ROOM.W - ROOM.WALL * 2 - 60)));
      var my = ROOM.H - ROOM.WALL - 24 - (((i * 61 + time * (16 + (i % 3) * 8)) % (ROOM.H - ROOM.WALL * 2 - 48)));
      var drift = Math.sin(time * 1.8 + i * 1.3) * 14;
      var alpha = 0.16 + 0.16 * (0.5 + 0.5 * Math.sin(time * 2.9 + i * 2.2));
      ctx.globalAlpha = alpha;
      var mr = 1.4 + (i % 3) * 0.7;
      ctx.beginPath();
      ctx.arc(mx + drift, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- Clean Vector Fallback Entity Renderers ----------
  function drawDoor(ctx, dir, targetType, open, time) {
    var dw = ROOM.DOOR_W;
    var depth = ROOM.DOOR_DEPTH;
    var cx = ROOM.W * 0.5;
    var cy = ROOM.H * 0.5;
    var x, y, w, h;

    if (dir === 'N') { x = cx - dw * 0.5; y = ROOM.WALL - depth; w = dw; h = depth; }
    else if (dir === 'S') { x = cx - dw * 0.5; y = ROOM.H - ROOM.WALL; w = dw; h = depth; }
    else if (dir === 'W') { x = ROOM.WALL - depth; y = cy - dw * 0.5; w = depth; h = dw; }
    else { x = ROOM.W - ROOM.WALL; y = cy - dw * 0.5; w = depth; h = dw; }

    var frameColor = '#7d6e84';
    var badgeColor = '#dfd2c4';
    var glowHex = '#c8b4d8';
    if (targetType === 'treasure') { frameColor = '#cf9e42'; badgeColor = '#ffe694'; glowHex = '#ffd25e'; }
    else if (targetType === 'shop') { frameColor = '#3da3b0'; badgeColor = '#9af6ff'; glowHex = '#4ee0f0'; }
    else if (targetType === 'boss') { frameColor = '#b82838'; badgeColor = '#ff7080'; glowHex = '#ff384e'; }

    // Carved doorway lintel & side pillars
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fillRect(x - 10, y - 9, w + 20, h + 18);

    ctx.fillStyle = adjustHex(frameColor, -26);
    ctx.fillRect(x - 8, y - 8, w + 16, h + 16);
    ctx.fillStyle = frameColor;
    ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
    ctx.fillStyle = 'rgba(255,245,225,0.22)';
    ctx.fillRect(x - 6, y - 6, w + 12, 3);
    ctx.strokeStyle = '#140e18';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 6, y - 6, w + 12, h + 12);

    // Corner brass/iron rivets
    ctx.fillStyle = badgeColor;
    var rivs = [[x - 3, y - 3], [x + w + 3, y - 3], [x - 3, y + h + 3], [x + w + 3, y + h + 3]];
    for (var rv = 0; rv < 4; rv++) {
      ctx.beginPath(); ctx.arc(rivs[rv][0], rivs[rv][1], 2.2, 0, Math.PI * 2); ctx.fill();
    }

    var mx = x + w * 0.5;
    var my = y + h * 0.5;

    if (open) {
      // Recessed dark passage tunnel
      ctx.fillStyle = '#07040a';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      if (dir === 'N' || dir === 'S') {
        ctx.fillRect(x + 8, y, 4, h);
        ctx.fillRect(x + w - 12, y, 4, h);
      } else {
        ctx.fillRect(x, y + 8, w, 4);
        ctx.fillRect(x, y + h - 12, w, 4);
      }

      // Soft radial glow spilling onto threshold
      var gSp = getGlowSprite(glowHex, 128);
      var pulse = 0.28 + Math.sin(time * 4.2) * 0.1;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = pulse;
      var gx = mx;
      var gy = my;
      if (dir === 'N') gy = y + h + 10;
      else if (dir === 'S') gy = y - 10;
      else if (dir === 'W') gx = x + w + 10;
      else gx = x - 10;
      ctx.drawImage(gSp, gx - 58, gy - 58, 116, 116);
      ctx.restore();

      // Crisp animated threshold pulse bar
      ctx.fillStyle = badgeColor;
      ctx.globalAlpha = 0.55 + Math.sin(time * 5.0) * 0.2;
      if (dir === 'N') ctx.fillRect(x + 14, y + h - 5, w - 28, 4);
      else if (dir === 'S') ctx.fillRect(x + 14, y + 1, w - 28, 4);
      else if (dir === 'W') ctx.fillRect(x + w - 5, y + 14, 4, h - 28);
      else ctx.fillRect(x + 1, y + 14, 4, h - 28);
      ctx.globalAlpha = 1;
    } else {
      // Locked iron portcullis bars + center crossbar
      ctx.fillStyle = '#150f19';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#6c5a74';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      if (dir === 'N' || dir === 'S') {
        for (var i = 1; i <= 4; i++) {
          var lx = x + (w * i) / 5;
          ctx.moveTo(lx, y); ctx.lineTo(lx, y + h);
        }
        ctx.moveTo(x, y + h * 0.5); ctx.lineTo(x + w, y + h * 0.5);
      } else {
        for (var j = 1; j <= 4; j++) {
          var ly = y + (h * j) / 5;
          ctx.moveTo(x, ly); ctx.lineTo(x + w, ly);
        }
        ctx.moveTo(x + w * 0.5, y); ctx.lineTo(x + w * 0.5, y + h);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Center lock seal
      ctx.fillStyle = '#2d2232';
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(mx, my, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Shape-distinct room emblem
    ctx.save();
    ctx.translate(mx, my);
    ctx.fillStyle = badgeColor;
    ctx.strokeStyle = '#1a0f18';
    ctx.lineWidth = 1.6;
    if (targetType === 'treasure') {
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(10, 0); ctx.lineTo(0, 10); ctx.lineTo(-10, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff8dc';
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(4, 0); ctx.lineTo(0, 5); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
    } else if (targetType === 'shop') {
      ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, Math.PI * 2); ctx.strokeStyle = badgeColor; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = badgeColor;
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(4, 0); ctx.lineTo(0, 5); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
    } else if (targetType === 'boss') {
      // Spiked skull emblem
      ctx.beginPath();
      ctx.moveTo(-10, -8); ctx.lineTo(-5, -3); ctx.lineTo(0, -10); ctx.lineTo(5, -3); ctx.lineTo(10, -8);
      ctx.lineTo(8, 3); ctx.lineTo(5, 9); ctx.lineTo(-5, 9); ctx.lineTo(-8, 3);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1c0509';
      ctx.fillRect(-4.5, -2, 3, 3.2);
      ctx.fillRect(1.5, -2, 3, 3.2);
    }
    ctx.restore();
  }

  function drawPillar(ctx, p, theme) {
    // Directional cast shadow (top-left key light)
    ctx.fillStyle = 'rgba(0,0,0,0.40)';
    ctx.beginPath();
    ctx.moveTo(p.x + p.w, p.y + 6);
    ctx.lineTo(p.x + p.w + 10, p.y + 14);
    ctx.lineTo(p.x + p.w + 10, p.y + p.h + 10);
    ctx.lineTo(p.x + 10, p.y + p.h + 10);
    ctx.lineTo(p.x, p.y + p.h);
    ctx.closePath();
    ctx.fill();

    // 2.5D extruded front wall face
    ctx.fillStyle = adjustHex(theme.wallOuter, -8);
    ctx.fillRect(p.x, p.y + p.h - 14, p.w, 14);
    ctx.fillStyle = adjustHex(theme.wallOuter, 6);
    ctx.fillRect(p.x + 3, p.y + p.h - 12, p.w - 6, 10);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(p.x + 12, p.y + p.h - 14, 2, 14);
    ctx.fillRect(p.x + p.w - 14, p.y + p.h - 14, 2, 14);

    // Lit upper cap slab
    ctx.fillStyle = adjustHex(theme.wallTrim, 12);
    ctx.fillRect(p.x, p.y, p.w, p.h - 12);
    ctx.fillStyle = adjustHex(theme.wallTrim, -4);
    ctx.fillRect(p.x + 4, p.y + 4, p.w - 8, p.h - 20);

    // Rim bevel highlight
    ctx.fillStyle = 'rgba(255,244,224,0.22)';
    ctx.fillRect(p.x + 2, p.y + 2, p.w - 4, 3);
    ctx.fillRect(p.x + 2, p.y + 2, 3, p.h - 16);

    // Ink outline
    ctx.strokeStyle = '#120d16';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + p.h - 13);
    ctx.lineTo(p.x + p.w, p.y + p.h - 13);
    ctx.stroke();

    // Carved geometric sanctum rune in cap center
    var rcx = p.x + p.w * 0.5;
    var rcy = p.y + (p.h - 13) * 0.5;
    ctx.save();
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.52;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rcx, rcy - 8); ctx.lineTo(rcx + 8, rcy); ctx.lineTo(rcx, rcy + 8); ctx.lineTo(rcx - 8, rcy);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = theme.accent;
    ctx.beginPath(); ctx.arc(rcx, rcy, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawUrn(ctx, u) {
    ctx.save();
    ctx.translate(u.x, u.y);
    // Directional cast shadow
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(3, 14, 16, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shaded terracotta body
    var bg = ctx.createLinearGradient(-14, -10, 14, 14);
    bg.addColorStop(0, '#a66b52');
    bg.addColorStop(0.55, '#764839');
    bg.addColorStop(1, '#44261f');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(0, 2, 14, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f120e';
    ctx.lineWidth = 2.1;
    ctx.stroke();

    // Painted gold Fuyuki band
    ctx.strokeStyle = '#e0b05c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-12.5, 2); ctx.quadraticCurveTo(0, 7.5, 12.5, 2);
    ctx.stroke();

    // Ceramic specular glint
    ctx.fillStyle = 'rgba(255,236,214,0.36)';
    ctx.beginPath();
    ctx.ellipse(-6, -3, 3.2, 6, -0.3, 0, Math.PI * 2);
    ctx.fill();

    // Hollow top rim
    ctx.fillStyle = '#9c6750';
    ctx.beginPath();
    ctx.ellipse(0, -11, 9.5, 4.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1f120e';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#24130f';
    ctx.beginPath();
    ctx.ellipse(0, -11, 6.2, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Jagged cracks when damaged
    if (u.hp < 2) {
      ctx.strokeStyle = '#180c08';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -8); ctx.lineTo(2, 0); ctx.lineTo(-3, 9);
      ctx.moveTo(2, 0); ctx.lineTo(8, 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawArcher(ctx, p, time) {
    // Eye of the Mind STEP cyan afterimages
    if (p.stepTimer > 0) {
      for (var gh = 2; gh >= 1; gh--) {
        ctx.save();
        ctx.globalAlpha = gh === 2 ? 0.16 : 0.28;
        ctx.translate(p.x - (p.stepDirX || 0) * gh * 16, p.y - (p.stepDirY || 0) * gh * 16);
        ctx.fillStyle = '#70ecff';
        ctx.beginPath();
        ctx.moveTo(-12, -4); ctx.lineTo(12, -4); ctx.lineTo(15, 17); ctx.lineTo(-15, 17); ctx.closePath();
        ctx.fill();
        ctx.beginPath(); ctx.arc(0, -14, 10, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }

    // Soft grounded contact shadow + subtle crimson hero aura
    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.beginPath();
    ctx.ellipse(p.x + 1, p.y + 17, 18, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Optional uploaded sprite sheet (bottom-center aligned by feet)
    var facingRight = Math.cos(p.aimAngle) >= 0;
    var speed = Math.hypot(p.vx, p.vy);
    var animIdx = speed > 25 ? Math.floor(time * 9) : Math.floor(time * 3);
    if (drawSpriteAnim(ctx, 'archer', animIdx, p.x, p.y + 18, 48, facingRight)) {
      return;
    }

    // Subtle hero readability halo under feet (helps track Archer during busy bullets)
    var hGlow = getGlowSprite(p.shotSeq % 4 === 3 ? '#ff5268' : '#d6a45b', 96);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.14;
    ctx.drawImage(hGlow, p.x - 30, p.y - 18, 60, 60);
    ctx.restore();

    // Hurt blink / step ghosting
    if (p.invuln > 0 && Math.floor(time * 18) % 2 === 0 && p.stepTimer <= 0) {
      ctx.globalAlpha = 0.45;
    } else if (p.stepTimer > 0) {
      ctx.globalAlpha = 0.78;
    }

    var moving = speed > 22;
    var stride = moving ? Math.sin(time * 16) : 0;
    var bob = moving ? Math.abs(Math.sin(time * 16)) * -2.6 : Math.sin(time * 3.4) * 0.9;
    var sway = Math.max(-1, Math.min(1, p.vx / 220));
    var flutter = moving ? Math.sin(time * 18) * 2.5 : Math.sin(time * 4.2) * 1.2;

    ctx.save();
    ctx.translate(p.x, p.y + bob);

    // Upgraded aim projection line with crisp arrow reticle
    if (p.showAimLine) {
      var overReady = (p.shotSeq % 4 === 3);
      ctx.save();
      ctx.strokeStyle = overReady ? 'rgba(255, 84, 108, 0.56)' : 'rgba(230, 240, 255, 0.36)';
      ctx.lineWidth = overReady ? 2.4 : 1.8;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(Math.cos(p.aimAngle) * 24, Math.sin(p.aimAngle) * 24);
      ctx.lineTo(Math.cos(p.aimAngle) * 106, Math.sin(p.aimAngle) * 106);
      ctx.stroke();
      ctx.setLineDash([]);
      var rx = Math.cos(p.aimAngle) * 112;
      var ry = Math.sin(p.aimAngle) * 112;
      ctx.translate(rx, ry);
      ctx.rotate(p.aimAngle);
      ctx.fillStyle = overReady ? '#ff5268' : '#e8f0ff';
      ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -4); ctx.lineTo(-2, 0); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    // Animated dark boots stride
    ctx.fillStyle = '#18141d';
    ctx.strokeStyle = '#09060c';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(-5, 14 + stride * 3.2, 4.2, 3.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(5, 14 - stride * 3.2, 4.2, 3.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Inner shadowed red Holy Shroud back lining
    ctx.fillStyle = '#6f111e';
    ctx.beginPath();
    ctx.moveTo(-10, -2); ctx.lineTo(10, -2);
    ctx.lineTo(14 - sway * 8, 17);
    ctx.lineTo(-14 - sway * 8, 17);
    ctx.closePath(); ctx.fill();

    // Outer layered red Holy Shroud split coat-tails
    ctx.fillStyle = '#c82438';
    ctx.strokeStyle = '#18080f';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(-11, -5);
    ctx.lineTo(11, -5);
    ctx.lineTo(16 - sway * 7 + flutter * 0.5, 16);
    ctx.lineTo(8 - sway * 5, 13);
    ctx.lineTo(5 - sway * 4, 17);
    ctx.lineTo(0 - sway * 4 + flutter * 0.3, 12);
    ctx.lineTo(-5 - sway * 4, 17);
    ctx.lineTo(-8 - sway * 5, 13);
    ctx.lineTo(-16 - sway * 7 - flutter * 0.5, 16);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Top-left rim highlight on red shroud shoulder
    ctx.fillStyle = 'rgba(255, 132, 142, 0.38)';
    ctx.beginPath();
    ctx.moveTo(-10.5, -5); ctx.lineTo(-4, -5); ctx.lineTo(-7, 12); ctx.lineTo(-13.5, 12);
    ctx.closePath(); ctx.fill();

    // Fitted black armor cuirass
    ctx.fillStyle = '#201c26';
    ctx.strokeStyle = '#0e0a12';
    ctx.lineWidth = 1.6;
    ctx.fillRect(-8.5, -8, 17, 16);
    ctx.strokeRect(-8.5, -8, 17, 16);

    // Silver metallic armor straps & belt buckle
    ctx.strokeStyle = '#b4bccf';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-8, -7); ctx.lineTo(8, 3);
    ctx.moveTo(8, -7); ctx.lineTo(-8, 3);
    ctx.stroke();
    ctx.fillStyle = '#383040';
    ctx.fillRect(-9, 3.5, 18, 3.2);
    ctx.fillStyle = '#e6c57a';
    ctx.fillRect(-2.5, 3, 5, 4.2);

    // Flared high crimson collar
    ctx.fillStyle = '#dc2e44';
    ctx.strokeStyle = '#18080f';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-11, -7); ctx.lineTo(-7, -11); ctx.lineTo(0, -6); ctx.lineTo(7, -11); ctx.lineTo(11, -7);
    ctx.lineTo(7, -4); ctx.lineTo(-7, -4); ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Curved Kanshou (black) & Bakuya (white) with ribbons
    var ax = Math.cos(p.aimAngle);
    var ay = Math.sin(p.aimAngle);
    var px = -ay;
    var py = ax;
    var kick = p.fireTimer > 0.08 ? Math.sin(p.fireTimer * 28) * 3 : 0;
    var kOff = (p.shotSeq % 2 === 0) ? kick : 0;
    var bOff = (p.shotSeq % 2 === 1) ? kick : 0;

    // Kanshou (black cleaver blade + red cord)
    ctx.save();
    ctx.translate(ax * (10 + kOff) + px * 12, ay * (10 + kOff) + py * 12);
    ctx.rotate(p.aimAngle + 0.16);
    ctx.strokeStyle = '#d9384a'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-10 - sway * 3, 3.5); ctx.stroke();
    ctx.fillStyle = '#171923';
    ctx.strokeStyle = '#dce2f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4, -2.4); ctx.lineTo(10, -4.6); ctx.lineTo(19, -0.5); ctx.lineTo(13, 3.2); ctx.lineTo(-4, 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -1.5); ctx.lineTo(14, -1.5); ctx.stroke();
    ctx.restore();

    // Bakuya (ivory white cleaver blade + red cord)
    ctx.save();
    ctx.translate(ax * (10 + bOff) - px * 12, ay * (10 + bOff) - py * 12);
    ctx.rotate(p.aimAngle - 0.16);
    ctx.strokeStyle = '#d9384a'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-10 - sway * 3, -3.5); ctx.stroke();
    ctx.fillStyle = '#f5f7fc';
    ctx.strokeStyle = '#1f1b2b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4, -2); ctx.lineTo(13, -3.2); ctx.lineTo(19, 0.5); ctx.lineTo(10, 4.6); ctx.lineTo(-4, 2.4);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(30,28,44,0.42)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 1.5); ctx.lineTo(14, 1.5); ctx.stroke();
    ctx.restore();

    // Tanned head & ear shadow
    ctx.fillStyle = '#c89572';
    ctx.strokeStyle = '#1b1010';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -15, 9.6, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    // Expressive sharp eyes
    var ex = ax * 2.3;
    var ey = ay * 1.1;
    ctx.fillStyle = '#1a1620';
    ctx.fillRect(-4.6 + ex, -15.4 + ey, 3.2, 1.6);
    ctx.fillRect(1.4 + ex, -15.4 + ey, 3.2, 1.6);
    ctx.fillStyle = '#dce2f0';
    ctx.fillRect(-4.2 + ex, -14.2 + ey, 2.4, 2.2);
    ctx.fillRect(1.8 + ex, -14.2 + ey, 2.4, 2.2);

    // Layered swept-back silver-white hair
    ctx.fillStyle = '#cfd5e4';
    ctx.strokeStyle = '#201b29';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-10, -16); ctx.lineTo(-12, -23); ctx.lineTo(-6, -22); ctx.lineTo(-4, -27);
    ctx.lineTo(0, -24); ctx.lineTo(4, -28); ctx.lineTo(7, -22); ctx.lineTo(12, -23); ctx.lineTo(10, -16);
    ctx.quadraticCurveTo(0, -21, -10, -16);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    // Bright crown rim highlight on hair
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-8, -19); ctx.lineTo(-4, -25.5); ctx.lineTo(0, -22.5); ctx.lineTo(4, -26); ctx.lineTo(7, -20.5);
    ctx.quadraticCurveTo(0, -22, -8, -19);
    ctx.closePath(); ctx.fill();

    ctx.restore();
    ctx.globalAlpha = 1;

    // Faceted Rho Aias rotating petal shield (when wardHp > 0)
    if (p.wardHp > 0) {
      var petals = Math.min(7, Math.ceil(p.wardHp * 0.5));
      ctx.save();
      ctx.translate(p.x, p.y - 2);
      for (var k = 0; k < petals; k++) {
        var ang = time * 1.55 + (k * Math.PI * 2) / petals;
        ctx.save();
        ctx.rotate(ang);
        ctx.translate(27, 0);
        ctx.fillStyle = 'rgba(255, 130, 192, 0.42)';
        ctx.strokeStyle = '#ffd6ec';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -7); ctx.lineTo(4.5, 0); ctx.lineTo(0, 7); ctx.lineTo(-2.5, 0);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawEnemy(ctx, e, time) {
    ctx.save();
    ctx.translate(e.x, e.y);

    // Grounded shadow
    ctx.fillStyle = 'rgba(0,0,0,0.40)';
    ctx.beginPath();
    ctx.ellipse(1, e.flying ? 21 : 14, e.radius * 0.92, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bone Archer tightening telegraph sightline
    if (e.kind === 'boneArcher' && e.windupTimer > 0) {
      var hot = e.windupTimer < 0.22;
      ctx.save();
      ctx.strokeStyle = hot ? 'rgba(255, 78, 96, 0.92)' : 'rgba(98, 224, 240, 0.58)';
      ctx.lineWidth = hot ? 2.6 : 1.6;
      ctx.setLineDash(hot ? [] : [8, 6]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(e.aimAngle) * 340, Math.sin(e.aimAngle) * 340);
      ctx.stroke();
      ctx.restore();
    }

    var flash = e.flash > 0;
    var bob = e.flying ? Math.sin(time * 6 + e.idSeed) * 5 - 8 : Math.sin(time * 10 + e.idSeed) * 1.6;
    ctx.translate(0, bob);

    if (e.kind === 'warrior') {
      // Dragon Tooth Warrior: tattered cape, horned skull & serrated sword
      ctx.fillStyle = flash ? '#fff' : '#4a355e';
      ctx.strokeStyle = '#140c1a';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-11, -3); ctx.lineTo(11, -3); ctx.lineTo(14, 15); ctx.lineTo(4, 11); ctx.lineTo(0, 16); ctx.lineTo(-5, 11); ctx.lineTo(-14, 15);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      // Ribbed bone cuirass
      ctx.fillStyle = flash ? '#fff' : '#ded6c6';
      ctx.fillRect(-7, -3, 14, 11);
      ctx.fillStyle = '#322638';
      ctx.fillRect(-6, 0, 12, 1.8);
      ctx.fillRect(-6, 4, 12, 1.8);

      // Horned ivory skull helm
      ctx.fillStyle = flash ? '#fff' : '#ece5d6';
      ctx.beginPath(); ctx.arc(0, -10, 9.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = flash ? '#fff' : '#cfc5b0';
      ctx.beginPath(); ctx.moveTo(-7, -15); ctx.lineTo(-13, -24); ctx.lineTo(-3, -18); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(7, -15); ctx.lineTo(13, -24); ctx.lineTo(3, -18); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff384e';
      ctx.fillRect(-4.6, -12, 3.2, 3.2);
      ctx.fillRect(1.4, -12, 3.2, 3.2);

      // Serrated bone sabre
      ctx.save();
      ctx.rotate(e.aimAngle + Math.sin(time * 7 + e.idSeed) * 0.1);
      ctx.fillStyle = flash ? '#fff' : '#ded7c8';
      ctx.strokeStyle = '#1b141a'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(9, -3); ctx.lineTo(25, -4); ctx.lineTo(30, 0); ctx.lineTo(23, 3.5); ctx.lineTo(9, 2.5);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(11, -1.6, 13, 1.2);
      ctx.restore();
    } else if (e.kind === 'boneArcher') {
      // Hooded slate-teal cloak & skull pauldrons
      ctx.fillStyle = flash ? '#fff' : '#1f323f';
      ctx.strokeStyle = '#0d151c'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-13, 14); ctx.lineTo(-10, -11); ctx.lineTo(0, -22); ctx.lineTo(10, -11); ctx.lineTo(13, 14);
      ctx.lineTo(5, 11); ctx.lineTo(0, 15); ctx.lineTo(-5, 11); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(130, 224, 240, 0.25)';
      ctx.beginPath(); ctx.moveTo(-9, -10); ctx.lineTo(0, -21); ctx.lineTo(-3, -6); ctx.closePath(); ctx.fill();

      // Skull face & glowing cyan eyes
      ctx.fillStyle = flash ? '#fff' : '#e4ddd0';
      ctx.beginPath(); ctx.arc(0, -9, 7.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5ee8f5';
      ctx.fillRect(-3.8, -11, 2.6, 2.6);
      ctx.fillRect(1.2, -11, 2.6, 2.6);

      // Composite recurve bow & drawn mana arrow on windup
      ctx.save();
      ctx.rotate(e.aimAngle);
      ctx.strokeStyle = '#c49b6c'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(6, 0, 12, -1.15, 1.15); ctx.stroke();
      ctx.strokeStyle = 'rgba(220,240,255,0.5)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(10.5, -11); ctx.lineTo(e.windupTimer > 0 ? 1 : 9, 0); ctx.lineTo(10.5, 11); ctx.stroke();
      if (e.windupTimer > 0) {
        ctx.strokeStyle = e.windupTimer < 0.22 ? '#ff6478' : '#7ef4ff';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(1, 0); ctx.lineTo(22, 0); ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(25, 0); ctx.lineTo(18, -3.5); ctx.lineTo(18, 3.5); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    } else if (e.kind === 'wisp') {
      var wGlow = getGlowSprite('#b06cff', 96);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.42;
      ctx.drawImage(wGlow, -34, -34, 68, 68);
      ctx.restore();

      // Trailing spirit ribbons
      ctx.strokeStyle = 'rgba(210, 166, 255, 0.55)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, 8); ctx.quadraticCurveTo(-10, 18, -3 + Math.sin(time * 8 + e.idSeed) * 4, 24);
      ctx.moveTo(6, 8); ctx.quadraticCurveTo(10, 17, 3 - Math.sin(time * 8 + e.idSeed) * 4, 22);
      ctx.stroke();

      // Rotating rune diamond ring
      ctx.save();
      ctx.rotate(time * 1.9 + e.idSeed);
      ctx.strokeStyle = '#e5ccff'; ctx.lineWidth = 1.4;
      ctx.strokeRect(-12, -12, 24, 24);
      ctx.restore();

      // Crystalline octahedron body
      var p = 1 + Math.sin(time * 8 + e.idSeed) * 0.09;
      ctx.save();
      ctx.scale(p, p);
      ctx.fillStyle = flash ? '#fff' : '#c68eff';
      ctx.strokeStyle = '#2d1348'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -14.5); ctx.lineTo(11, 0); ctx.lineTo(0, 14.5); ctx.lineTo(-11, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(5, 0); ctx.lineTo(0, 2); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    } else if (e.kind === 'mud' || e.kind === 'mudMini') {
      var r = e.radius;
      var wob = Math.sin(time * 7 + e.idSeed) * 1.6;
      ctx.fillStyle = flash ? '#fff' : '#160913';
      ctx.strokeStyle = '#d92848'; ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.ellipse(0, 2, r + wob * 0.6, r * 0.88 - wob * 0.4, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      // Glossy tar sheen
      ctx.fillStyle = 'rgba(255, 160, 185, 0.28)';
      ctx.beginPath(); ctx.ellipse(-r * 0.34, -r * 0.28, r * 0.28, r * 0.14, -0.5, 0, Math.PI * 2); ctx.fill();
      // Glowing Angra Mainyu fissures & eyes
      ctx.fillStyle = '#ff3d5c';
      ctx.beginPath();
      ctx.ellipse(-r * 0.26, -r * 0.04, r * 0.19, r * 0.12, -0.2, 0, Math.PI * 2);
      ctx.ellipse(r * 0.28, r * 0.08, r * 0.16, r * 0.11, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd6dc';
      ctx.fillRect(-r * 0.3, -r * 0.06, 2.2, 2.2);
      ctx.fillRect(r * 0.24, r * 0.05, 2.2, 2.2);
    }

    // Slow/curse rune ring
    if (e.slowTimer > 0) {
      ctx.save();
      ctx.rotate(-time * 2.5);
      ctx.strokeStyle = '#c48eff'; ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 6, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Crisp framed HP bar when damaged
    if (e.hp < e.maxHp) {
      var bw = Math.max(26, e.radius * 1.7);
      var frac = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.78)';
      ctx.fillRect(e.x - bw * 0.5 - 1, e.y - e.radius - 21, bw + 2, 6);
      ctx.fillStyle = '#ff4258';
      ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 20, bw * frac, 4);
    }
  }

  function drawBoss(ctx, b, time) {
    // Concentric rune telegraph reticle
    if (b.telegraph) {
      var t = b.telegraph;
      ctx.save();
      ctx.translate(t.x, t.y);
      var pulse = 0.2 + Math.sin(time * 18) * 0.08;
      ctx.fillStyle = 'rgba(255, 58, 82, ' + pulse + ')';
      ctx.beginPath(); ctx.arc(0, 0, t.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ff5268'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, t.r, 0, Math.PI * 2); ctx.stroke();
      ctx.rotate(time * 2.4);
      ctx.strokeStyle = 'rgba(255, 224, 150, 0.78)'; ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(0, 0, t.r * 0.72, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(b.x, b.y);
    // Heavy boss shadow + cached ominous aura
    var auraHex = b.bossId === 'wardGolem' ? '#5fe69c' : (b.bossId === 'grailShadow' ? '#ff2a48' : '#e6a850');
    var bGlow = getGlowSprite(auraHex, 192);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.24 + Math.sin(time * 3.4) * 0.06;
    ctx.drawImage(bGlow, -82, -82, 164, 164);
    ctx.restore();

    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath(); ctx.ellipse(2, 28, b.radius * 1.12, 14, 0, 0, Math.PI * 2); ctx.fill();

    var flash = b.flash > 0;
    var bob = Math.sin(time * 4.8) * 3.2;
    ctx.translate(0, bob);

    if (b.bossId === 'dragontoothLord') {
      // Tattered crimson-plum commander cloak
      ctx.fillStyle = flash ? '#fff' : '#4a1829';
      ctx.strokeStyle = '#14060c'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-34, 28); ctx.lineTo(-27, -18); ctx.lineTo(27, -18); ctx.lineTo(34, 28);
      ctx.lineTo(16, 21); ctx.lineTo(0, 30); ctx.lineTo(-16, 21); ctx.closePath();
      ctx.fill(); ctx.stroke();

      // Gold-trimmed layered pauldrons
      ctx.fillStyle = flash ? '#fff' : '#2b202b';
      ctx.strokeStyle = '#e6b85c'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(-26, -12, 13, 10, -0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(26, -12, 13, 10, 0.35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Giant horned crowned skull
      ctx.fillStyle = flash ? '#fff' : '#efe7d6';
      ctx.strokeStyle = '#180a10'; ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(0, -21, 20.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillRect(-10, -7, 20, 9); ctx.strokeRect(-10, -7, 20, 9);
      ctx.fillStyle = '#e6b85c';
      ctx.beginPath();
      ctx.moveTo(-19, -32); ctx.lineTo(-15, -49); ctx.lineTo(-6, -38); ctx.lineTo(0, -52); ctx.lineTo(6, -38); ctx.lineTo(15, -49); ctx.lineTo(19, -32);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff2a40';
      ctx.fillRect(-10.5, -24, 6.5, 5.5);
      ctx.fillRect(4, -24, 6.5, 5.5);

      // Rune-etched serrated bone greatsword
      ctx.save();
      ctx.rotate(b.aimAngle);
      ctx.fillStyle = flash ? '#fff' : '#ded6c6'; ctx.strokeStyle = '#1a0c10'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(18, -7); ctx.lineTo(54, -8); ctx.lineTo(64, 0); ctx.lineTo(54, 8); ctx.lineTo(18, 7); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#ff6478'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(52, 0); ctx.stroke();
      ctx.restore();
    } else if (b.bossId === 'wardGolem') {
      // Orbiting beveled basalt monolith segments
      ctx.save();
      ctx.rotate(time * 0.52);
      for (var i = 0; i < 6; i++) {
        var a = (i * Math.PI) / 3;
        ctx.save();
        ctx.translate(Math.cos(a) * 32, Math.sin(a) * 32);
        ctx.rotate(a);
        ctx.fillStyle = flash ? '#fff' : '#26342c'; ctx.strokeStyle = '#7de8a0'; ctx.lineWidth = 2.4;
        ctx.fillRect(-10, -11, 20, 22); ctx.strokeRect(-10, -11, 20, 22);
        ctx.fillStyle = 'rgba(180,255,210,0.35)'; ctx.fillRect(-3, -6, 6, 12);
        ctx.restore();
      }
      ctx.restore();
      ctx.fillStyle = flash ? '#fff' : '#3a4e42'; ctx.strokeStyle = '#101a14'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#8ef5ad'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#c4ffda';
      ctx.beginPath(); ctx.arc(0, 0, 10 + Math.sin(time * 7) * 2, 0, Math.PI * 2); ctx.fill();
    } else {
      // Shadow of the Grail: writhing Angra Mainyu silhouette + tracking eye
      ctx.save();
      ctx.fillStyle = flash ? '#fff' : '#12050a'; ctx.strokeStyle = '#ff3854'; ctx.lineWidth = 3;
      ctx.beginPath();
      for (var lb = 0; lb < 16; lb++) {
        var la = (lb * Math.PI * 2) / 16;
        var lr = lb % 2 === 0 ? 37 + Math.sin(time * 6 + lb) * 4 : 29 + Math.cos(time * 5 + lb) * 3;
        if (lb === 0) ctx.moveTo(Math.cos(la) * lr, Math.sin(la) * lr);
        else ctx.lineTo(Math.cos(la) * lr, Math.sin(la) * lr);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.rotate(-time * 1.45);
      ctx.strokeStyle = '#e6b85c'; ctx.lineWidth = 2.6;
      for (var s = 0; s < 4; s++) {
        var sa = (s * Math.PI) / 2;
        ctx.beginPath(); ctx.moveTo(Math.cos(sa) * 16, Math.sin(sa) * 16); ctx.lineTo(Math.cos(sa) * 47, Math.sin(sa) * 47); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,78,104,0.75)'; ctx.lineWidth = 1.8;
      ctx.strokeRect(-22, -22, 44, 44);
      ctx.restore();

      // Tracking eclipse eye
      var ex = Math.cos(b.aimAngle) * 4;
      var ey = Math.sin(b.aimAngle) * 4;
      ctx.fillStyle = '#ff2a48';
      ctx.beginPath(); ctx.arc(ex, ey, 12.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#180206';
      ctx.beginPath(); ctx.ellipse(ex, ey, 4, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe6ea';
      ctx.beginPath(); ctx.arc(ex - 4, ey - 4, 3, 0, Math.PI * 2); ctx.fill();
    }

    ctx.restore();
  }

  function drawProjectile(ctx, pr) {
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.angle);

    if (pr.isNp) {
      // Caladbolg II spiral drill + cached additive halo
      var npGlow = getGlowSprite('#b06cff', 96);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.56;
      ctx.drawImage(npGlow, -52, -34, 104, 68);
      ctx.restore();

      // Speed-line wake
      ctx.fillStyle = 'rgba(218, 168, 255, 0.36)';
      ctx.beginPath();
      ctx.moveTo(-4, -10); ctx.lineTo(-48, 0); ctx.lineTo(-4, 10); ctx.closePath();
      ctx.fill();

      // Spiral bolt body
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#a04bff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(28, 0); ctx.lineTo(-20, -9.5); ctx.lineTo(-10, 0); ctx.lineTo(-20, 9.5); ctx.closePath();
      ctx.fill(); ctx.stroke();

      // Helical rotating bands
      ctx.strokeStyle = '#ff7fb8'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-16, -7.5); ctx.quadraticCurveTo(-2, 0, 12, 7.5);
      ctx.moveTo(-4, -8.5); ctx.quadraticCurveTo(8, 0, 20, 4.5);
      ctx.stroke();
    } else if (pr.friendly) {
      var s = pr.size || 1;
      ctx.scale(s, s);

      // Tapered crescent motion trail
      ctx.fillStyle = pr.overedge ? 'rgba(255, 82, 104, 0.36)' : (pr.bladeType === 'kanshou' ? 'rgba(180, 192, 224, 0.24)' : 'rgba(255, 255, 255, 0.30)');
      ctx.beginPath();
      ctx.moveTo(2, -4.5); ctx.lineTo(-24, 0); ctx.lineTo(2, 4.5); ctx.closePath();
      ctx.fill();

      if (pr.overedge) {
        var ovGlow = getGlowSprite('#ff4e68', 64);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.42;
        ctx.drawImage(ovGlow, -26, -18, 52, 36);
        ctx.restore();
        ctx.strokeStyle = 'rgba(255, 214, 220, 0.78)'; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(4, 0, 14, -0.75, 0.75); ctx.stroke();
      }

      ctx.fillStyle = pr.bladeType === 'kanshou' ? '#171923' : '#f7f9ff';
      ctx.strokeStyle = pr.overedge ? '#ff6478' : (pr.bladeType === 'kanshou' ? '#dde3f2' : '#262133');
      ctx.lineWidth = pr.overedge ? 2.1 : 1.5;
      ctx.beginPath();
      ctx.moveTo(-11, -2.8); ctx.lineTo(8, -4.4); ctx.lineTo(16, 0); ctx.lineTo(8, 4.4); ctx.lineTo(-11, 2.6);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = pr.bladeType === 'kanshou' ? 'rgba(255,255,255,0.45)' : 'rgba(40,36,56,0.3)';
      ctx.fillRect(-4, -1.2, 13, 1.3);
    } else {
      // High-contrast enemy orb: dark outer rim, saturated aura, comet tail, blazing white core
      var r = pr.radius;
      var col = pr.color || '#ff4e60';
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.34;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.7); ctx.lineTo(-r * 2.5, 0); ctx.lineTo(0, r * 0.7); ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.strokeStyle = '#18060e'; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = col; ctx.strokeStyle = '#fff6f8'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(1.1, -0.6, r * 0.44, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawUbwSword(ctx, x, y, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(255, 198, 92, 0.25)';
    ctx.fillRect(-4, -16, 8, 32);
    // Blade
    ctx.fillStyle = '#fff4d6'; ctx.strokeStyle = '#703812'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(3.6, -7); ctx.lineTo(3.2, 6); ctx.lineTo(-3.2, 6); ctx.lineTo(-3.6, -7); ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Guard & hilt
    ctx.fillStyle = '#e6b85c';
    ctx.fillRect(-6, 5, 12, 2.6); ctx.strokeRect(-6, 5, 12, 2.6);
    ctx.fillStyle = '#3b1e16';
    ctx.fillRect(-1.8, 7.6, 3.6, 6);
    ctx.restore();
  }

  function drawPickup(ctx, pk, time) {
    var bob = Math.sin(time * 5 + pk.x * 0.1) * 3;
    var gHex = pk.kind === 'hp' ? '#ff4e60' : (pk.kind === 'ward' ? '#ff7fb8' : (pk.kind === 'np' ? '#b06cff' : '#ffd26b'));
    var pkGlow = getGlowSprite(gHex, 64);

    ctx.save();
    ctx.translate(pk.x, pk.y + bob);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.26 + Math.sin(time * 4.5 + pk.x) * 0.08;
    ctx.drawImage(pkGlow, -22, -22, 44, 44);
    ctx.restore();

    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath(); ctx.ellipse(0, 11 - bob, 10, 4.2, 0, 0, Math.PI * 2); ctx.fill();

    if (pk.kind === 'hp') {
      ctx.fillStyle = '#e62e46'; ctx.strokeStyle = '#fff0f4'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-3.6, -2, 5.2, 0, Math.PI * 2); ctx.arc(3.6, -2, 5.2, 0, Math.PI * 2);
      ctx.moveTo(-8.6, 0); ctx.lineTo(0, 9.5); ctx.lineTo(8.6, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.arc(-4.2, -3.5, 1.8, 0, Math.PI * 2); ctx.fill();
    } else if (pk.kind === 'ward') {
      ctx.fillStyle = '#ff6eb0'; ctx.strokeStyle = '#fff5fa'; ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(0, -10.5); ctx.lineTo(9, -3); ctx.lineTo(6, 9); ctx.lineTo(-6, 9); ctx.lineTo(-9, -3); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(4, -2); ctx.lineTo(0, 3); ctx.lineTo(-4, -2); ctx.closePath(); ctx.fill();
    } else if (pk.kind === 'qp') {
      var big = pk.amount >= 5;
      ctx.fillStyle = big ? '#ffe88c' : '#e6b85c'; ctx.strokeStyle = '#33200a'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, big ? -10 : -8.5); ctx.lineTo(big ? 8.5 : 7, 0); ctx.lineTo(0, big ? 10 : 8.5); ctx.lineTo(big ? -8.5 : -7, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.moveTo(0, -5.5); ctx.lineTo(3, -1); ctx.lineTo(0, 1); ctx.lineTo(-3, -1); ctx.closePath(); ctx.fill();
    } else if (pk.kind === 'np') {
      ctx.fillStyle = '#a85cff'; ctx.strokeStyle = '#f5ebff'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(6.5, -1); ctx.lineTo(0, 10); ctx.lineTo(-6.5, -1); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, -2, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawPedestal(ctx, pd, time, canAfford) {
    var bob = Math.sin(time * 3.8 + pd.x) * 4;
    var col = pd.color || '#e6b85c';
    ctx.save();
    ctx.translate(pd.x, pd.y);

    // Base cast shadow
    ctx.fillStyle = 'rgba(0,0,0,0.44)';
    ctx.beginPath(); ctx.ellipse(2, 16, 28, 10, 0, 0, Math.PI * 2); ctx.fill();

    // Tiered stone altar plinth
    ctx.fillStyle = '#241b2c';
    ctx.fillRect(-26, 6, 52, 10);
    ctx.strokeStyle = '#120c18'; ctx.lineWidth = 2; ctx.strokeRect(-26, 6, 52, 10);
    ctx.fillStyle = '#5c4e68';
    ctx.fillRect(-21, -2, 42, 10);
    ctx.fillStyle = '#8b7899';
    ctx.fillRect(-22, -4, 44, 5);
    ctx.strokeStyle = '#e6b85c';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-22, -4, 44, 6);

    if (!pd.taken) {
      // Cached light halo + vertical shaft
      var pGlow = getGlowSprite(col.charAt(0) === '#' ? col : '#e6b85c', 128);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.28 + Math.sin(time * 3.2) * 0.08;
      ctx.drawImage(pGlow, -48, -68 + bob, 96, 96);
      ctx.fillStyle = 'rgba(255,244,214,0.09)';
      ctx.fillRect(-14, -76, 28, 72);
      ctx.restore();

      // Rotating outer filigree ring
      ctx.save();
      ctx.translate(0, -22 + bob);
      ctx.save();
      ctx.rotate(time * 1.1);
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-14, -14, 28, 28);
      ctx.restore();

      // Faceted relic core jewel
      ctx.fillStyle = col;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -14); ctx.lineTo(11, 0); ctx.lineTo(0, 14); ctx.lineTo(-11, 0);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(5, -1); ctx.lineTo(0, 2); ctx.lineTo(-5, -1);
      ctx.closePath(); ctx.fill();
      ctx.restore();

      // Crisp name / price pill
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      var label = pd.price > 0 ? pd.name + ' (' + pd.price + '◆)' : pd.name;
      var tw = Math.max(82, ctx.measureText(label).width + 18);
      ctx.fillStyle = 'rgba(10, 7, 15, 0.90)';
      ctx.fillRect(-tw * 0.5, -66, tw, 20);
      ctx.strokeStyle = canAfford ? '#e6b85c' : '#d94c60';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-tw * 0.5, -66, tw, 20);
      ctx.fillStyle = canAfford ? '#ffebb5' : '#ff8c9b';
      ctx.fillText(label, 0, -52);
    }
    ctx.restore();
  }

  function drawStairs(ctx, x, y, time) {
    ctx.save();
    ctx.translate(x, y);

    // Radial golden vortex glow
    var stGlow = getGlowSprite('#f5c962', 160);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.34 + Math.sin(time * 3.8) * 0.1;
    ctx.drawImage(stGlow, -68, -68, 136, 136);
    ctx.restore();

    // Carved octagonal stone well rim
    ctx.fillStyle = '#1e1624';
    ctx.strokeStyle = '#e6b85c';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 35, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#07040b';
    ctx.beginPath(); ctx.arc(0, 0, 29, 0, Math.PI * 2); ctx.fill();

    // 8 inlaid brass pips
    ctx.fillStyle = '#ffe18f';
    for (var p = 0; p < 8; p++) {
      var pa = (p * Math.PI) / 4;
      ctx.beginPath(); ctx.arc(Math.cos(pa) * 32, Math.sin(pa) * 32, 2.1, 0, Math.PI * 2); ctx.fill();
    }

    // Counter-rotating Grail descent arcs
    ctx.save();
    ctx.rotate(time * 1.6);
    ctx.strokeStyle = '#ffd978';
    ctx.lineWidth = 2.6;
    for (var i = 0; i < 3; i++) {
      var a0 = (i * Math.PI * 2) / 3;
      ctx.beginPath(); ctx.arc(0, 0, 22, a0, a0 + 1.15); ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.rotate(-time * 2.2);
    ctx.strokeStyle = '#ff6478';
    ctx.lineWidth = 2.2;
    for (var j = 0; j < 2; j++) {
      var b0 = j * Math.PI;
      ctx.beginPath(); ctx.arc(0, 0, 14, b0, b0 + 1.5); ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(0, 0, 5 + Math.sin(time * 6) * 1.5, 0, Math.PI * 2); ctx.fill();

    // Crisp pill badge
    ctx.fillStyle = 'rgba(10, 7, 15, 0.88)';
    ctx.fillRect(-44, 38, 88, 18);
    ctx.strokeStyle = '#e6b85c'; ctx.lineWidth = 1.2; ctx.strokeRect(-44, 38, 88, 18);
    ctx.fillStyle = '#ffebb5';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NEXT FLOOR', 0, 51);
    ctx.restore();
  }

  initAssets();

  global.Art = {
    ASSET_MANIFEST: ASSET_MANIFEST,
    getRoomBackdrop: getRoomBackdrop,
    getGlowSprite: getGlowSprite,
    drawRoomAtmosphere: drawRoomAtmosphere,
    drawRoomMotesOverlay: drawRoomMotesOverlay,
    drawSpriteAnim: drawSpriteAnim,
    drawDoor: drawDoor,
    drawPillar: drawPillar,
    drawUrn: drawUrn,
    drawArcher: drawArcher,
    drawEnemy: drawEnemy,
    drawBoss: drawBoss,
    drawProjectile: drawProjectile,
    drawUbwSword: drawUbwSword,
    drawPickup: drawPickup,
    drawPedestal: drawPedestal,
    drawStairs: drawStairs
  };
})(window);
