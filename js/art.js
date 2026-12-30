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

    var frameColor = '#8f7d94';
    var badgeColor = '#d6c6b8';
    if (targetType === 'treasure') { frameColor = '#e6b85c'; badgeColor = '#ffe08a'; }
    else if (targetType === 'shop') { frameColor = '#4dc1cf'; badgeColor = '#8cf2ff'; }
    else if (targetType === 'boss') { frameColor = '#d93648'; badgeColor = '#ff707e'; }

    // Door frame recess
    ctx.fillStyle = frameColor;
    ctx.fillRect(x - 6, y - 6, w + 12, h + 12);

    if (open) {
      ctx.fillStyle = '#09060d';
      ctx.fillRect(x, y, w, h);

      // Subtle beacon glow strip pointing inward
      var pulse = 0.35 + Math.sin(time * 4.5) * 0.14;
      ctx.fillStyle = badgeColor;
      ctx.globalAlpha = pulse;
      if (dir === 'N') ctx.fillRect(x + 12, y + h - 6, w - 24, 6);
      else if (dir === 'S') ctx.fillRect(x + 12, y, w - 24, 6);
      else if (dir === 'W') ctx.fillRect(x + w - 6, y + 12, 6, h - 24);
      else ctx.fillRect(x, y + 12, 6, h - 24);
      ctx.globalAlpha = 1;
    } else {
      // Locked iron bars
      ctx.fillStyle = '#1b1420';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#5c4b62';
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (dir === 'N' || dir === 'S') {
        for (var i = 1; i <= 4; i++) {
          var lx = x + (w * i) / 5;
          ctx.moveTo(lx, y);
          ctx.lineTo(lx, y + h);
        }
      } else {
        for (var j = 1; j <= 4; j++) {
          var ly = y + (h * j) / 5;
          ctx.moveTo(x, ly);
          ctx.lineTo(x + w, ly);
        }
      }
      ctx.stroke();
    }

    // Room emblem above/on frame
    ctx.fillStyle = badgeColor;
    var mx = x + w * 0.5;
    var my = y + h * 0.5;
    if (targetType === 'treasure') {
      // Gold diamond
      ctx.beginPath();
      ctx.moveTo(mx, my - 9); ctx.lineTo(mx + 9, my);
      ctx.lineTo(mx, my + 9); ctx.lineTo(mx - 9, my);
      ctx.closePath();
      ctx.fill();
    } else if (targetType === 'shop') {
      // Cyan chalice/coin ring
      ctx.beginPath();
      ctx.arc(mx, my, 8, 0, Math.PI * 2);
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (targetType === 'boss') {
      // Red skull silhouette
      ctx.beginPath();
      ctx.arc(mx, my - 2, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(mx - 5, my + 3, 10, 6);
      ctx.fillStyle = '#15080b';
      ctx.fillRect(mx - 4, my - 4, 3, 3);
      ctx.fillRect(mx + 1, my - 4, 3, 3);
    }
  }

  function drawPillar(ctx, p, theme) {
    // Contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(p.x + 5, p.y + 8, p.w, p.h);

    // Pillar side
    ctx.fillStyle = theme.wallOuter;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    // Top stone face
    ctx.fillStyle = theme.wallTrim;
    ctx.fillRect(p.x + 2, p.y + 2, p.w - 4, p.h - 10);

    // Accent groove
    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.lineWidth = 2;
    ctx.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.35;
    ctx.strokeRect(p.x + 10, p.y + 9, p.w - 20, p.h - 24);
    ctx.globalAlpha = 1;
  }

  function drawUrn(ctx, u) {
    ctx.save();
    ctx.translate(u.x, u.y);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 13, 15, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#6f4b3e';
    ctx.beginPath();
    ctx.ellipse(0, 2, 14, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2d1c17';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Rim
    ctx.fillStyle = '#926552';
    ctx.beginPath();
    ctx.ellipse(0, -11, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cracks if hit
    if (u.hp < 2) {
      ctx.strokeStyle = '#1b0f0c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -8); ctx.lineTo(2, 1); ctx.lineTo(-3, 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawArcher(ctx, p, time) {
    // Ground contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 16, 17, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Optional uploaded sprite sheet (bottom-center aligned by feet)
    var facingRight = Math.cos(p.aimAngle) >= 0;
    var animIdx = Math.hypot(p.vx, p.vy) > 25 ? Math.floor(time * 9) : Math.floor(time * 3);
    if (drawSpriteAnim(ctx, 'archer', animIdx, p.x, p.y + 18, 48, facingRight)) {
      return;
    }

    // Hurt blink / step ghosting
    if (p.invuln > 0 && Math.floor(time * 18) % 2 === 0 && p.stepTimer <= 0) {
      ctx.globalAlpha = 0.45;
    } else if (p.stepTimer > 0) {
      ctx.globalAlpha = 0.72;
    }

    var speed = Math.hypot(p.vx, p.vy);
    var bob = speed > 22 ? Math.sin(time * 14) * 2.2 : Math.sin(time * 3.5) * 0.9;
    var sway = Math.max(-1, Math.min(1, p.vx / 220));

    ctx.save();
    ctx.translate(p.x, p.y + bob);

    // Subtle aim direction projection line (helps mobile twin-stick accuracy!)
    if (p.showAimLine) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 92, 110, 0.36)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(Math.cos(p.aimAngle) * 24, Math.sin(p.aimAngle) * 24);
      ctx.lineTo(Math.cos(p.aimAngle) * 112, Math.sin(p.aimAngle) * 112);
      ctx.stroke();
      ctx.restore();
    }

    // Red shroud coat tails (signature silhouette)
    ctx.fillStyle = '#c42436';
    ctx.strokeStyle = '#180c12';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-11, -3);
    ctx.lineTo(11, -3);
    ctx.lineTo(15 - sway * 6, 17);
    ctx.lineTo(4 - sway * 4, 13);
    ctx.lineTo(0 - sway * 3, 18);
    ctx.lineTo(-5 - sway * 4, 13);
    ctx.lineTo(-15 - sway * 6, 17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Black fitted inner cuirass
    ctx.fillStyle = '#1e1b22';
    ctx.fillRect(-8, -7, 16, 15);
    ctx.strokeStyle = '#6c7080';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-7, -2); ctx.lineTo(7, -2);
    ctx.moveTo(0, -6); ctx.lineTo(0, 7);
    ctx.stroke();

    // Red scarf / collar
    ctx.fillStyle = '#e03446';
    ctx.beginPath();
    ctx.ellipse(0, -7, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Held Twin Blades (Kanshou black left, Bakuya white right) rotated around aim
    var ax = Math.cos(p.aimAngle);
    var ay = Math.sin(p.aimAngle);
    var px = -ay;
    var py = ax;

    // Kanshou (black cleaver blade)
    ctx.save();
    ctx.translate(ax * 10 + px * 11, ay * 10 + py * 11);
    ctx.rotate(p.aimAngle + 0.15);
    ctx.fillStyle = '#1a1b24';
    ctx.strokeStyle = '#d4d8e2';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-4, -2); ctx.lineTo(14, -4); ctx.lineTo(18, 0); ctx.lineTo(12, 3); ctx.lineTo(-4, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Bakuya (white cleaver blade)
    ctx.save();
    ctx.translate(ax * 10 - px * 11, ay * 10 - py * 11);
    ctx.rotate(p.aimAngle - 0.15);
    ctx.fillStyle = '#f2f4fa';
    ctx.strokeStyle = '#262330';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-4, -2); ctx.lineTo(14, -3); ctx.lineTo(18, 0); ctx.lineTo(12, 4); ctx.lineTo(-4, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Head (tanned skin)
    ctx.fillStyle = '#c89b79';
    ctx.strokeStyle = '#1b1111';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -14, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Swept-back white hair
    ctx.fillStyle = '#f0f2f7';
    ctx.beginPath();
    ctx.moveTo(-9, -15);
    ctx.lineTo(-10, -24);
    ctx.lineTo(-4, -21);
    ctx.lineTo(0, -26);
    ctx.lineTo(5, -21);
    ctx.lineTo(10, -23);
    ctx.lineTo(9, -15);
    ctx.quadraticCurveTo(0, -20, -9, -15);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#221e2b';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Subtle directional eyes
    var ex = ax * 2.5;
    var ey = ay * 1.2;
    ctx.fillStyle = '#d4d8e8';
    ctx.fillRect(-4 + ex, -14 + ey, 2.5, 2.5);
    ctx.fillRect(1.5 + ex, -14 + ey, 2.5, 2.5);

    ctx.restore();
    ctx.globalAlpha = 1;

    // Ward petal halo indicator when player has Rho Ward HP
    if (p.wardHp > 0) {
      var petals = Math.min(7, Math.ceil(p.wardHp * 0.5));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.strokeStyle = 'rgba(255, 127, 184, 0.55)';
      ctx.lineWidth = 2;
      for (var k = 0; k < petals; k++) {
        var ang = time * 1.6 + (k * Math.PI * 2) / petals;
        ctx.beginPath();
        ctx.arc(0, 0, 26, ang - 0.18, ang + 0.18);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawEnemy(ctx, e, time) {
    ctx.save();
    ctx.translate(e.x, e.y);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.beginPath();
    ctx.ellipse(0, e.flying ? 20 : 14, e.radius * 0.88, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bone Archer telegraph laser before shot
    if (e.kind === 'boneArcher' && e.windupTimer > 0) {
      ctx.save();
      ctx.strokeStyle = e.windupTimer < 0.2 ? 'rgba(255,80,96,0.9)' : 'rgba(255,180,96,0.55)';
      ctx.lineWidth = e.windupTimer < 0.2 ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(e.aimAngle) * 320, Math.sin(e.aimAngle) * 320);
      ctx.stroke();
      ctx.restore();
    }

    var flash = e.flash > 0;
    var bob = e.flying ? Math.sin(time * 6 + e.idSeed) * 5 - 8 : Math.sin(time * 9 + e.idSeed) * 1.5;
    ctx.translate(0, bob);

    if (e.kind === 'warrior') {
      // Dragon Tooth Warrior (ivory skeleton knight with tattered violet cloth + sword)
      ctx.fillStyle = flash ? '#ffffff' : '#58446e';
      ctx.fillRect(-10, -4, 20, 15);
      ctx.fillStyle = flash ? '#ffffff' : '#e6dfd1';
      ctx.strokeStyle = '#1b141a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -10, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Eyes
      ctx.fillStyle = '#ff4e60';
      ctx.fillRect(-4.5, -12, 3, 3);
      ctx.fillRect(1.5, -12, 3, 3);
      // Bone sword
      ctx.rotate(e.aimAngle);
      ctx.fillStyle = flash ? '#fff' : '#d2cab8';
      ctx.fillRect(10, -2.5, 16, 5);
    } else if (e.kind === 'boneArcher') {
      // Bone Archer (dark hooded skeleton with bow)
      ctx.fillStyle = flash ? '#ffffff' : '#263442';
      ctx.beginPath();
      ctx.moveTo(-12, 13); ctx.lineTo(-9, -12); ctx.lineTo(0, -20); ctx.lineTo(9, -12); ctx.lineTo(12, 13);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#10161d';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = flash ? '#fff' : '#dcd5c7';
      ctx.beginPath();
      ctx.arc(0, -9, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#57c7d4';
      ctx.fillRect(-3.5, -11, 2.5, 2.5);
      ctx.fillRect(1, -11, 2.5, 2.5);
      ctx.rotate(e.aimAngle);
      ctx.strokeStyle = '#b59268';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(6, 0, 11, -1.1, 1.1);
      ctx.stroke();
    } else if (e.kind === 'wisp') {
      // Floating Mana Wisp
      var p = 1 + Math.sin(time * 8 + e.idSeed) * 0.1;
      ctx.scale(p, p);
      ctx.fillStyle = flash ? '#fff' : 'rgba(176, 108, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flash ? '#fff' : '#d2a6ff';
      ctx.strokeStyle = '#2d1348';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -14); ctx.lineTo(11, 0); ctx.lineTo(0, 14); ctx.lineTo(-11, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'mud' || e.kind === 'mudMini') {
      // Grail Sludge blob with crimson veins
      var r = e.radius;
      ctx.fillStyle = flash ? '#fff' : '#1b0d17';
      ctx.strokeStyle = '#d92b4c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 2, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff4e68';
      ctx.beginPath();
      ctx.arc(-r * 0.25, -r * 0.1, r * 0.22, 0, Math.PI * 2);
      ctx.arc(r * 0.28, r * 0.15, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Slow/curse indicator ring
    if (e.slowTimer > 0) {
      ctx.strokeStyle = '#b06cff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Small crisp HP pip bar when damaged
    if (e.hp < e.maxHp) {
      var bw = Math.max(24, e.radius * 1.6);
      var frac = Math.max(0, e.hp / e.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 19, bw, 4);
      ctx.fillStyle = '#ff4e60';
      ctx.fillRect(e.x - bw * 0.5, e.y - e.radius - 19, bw * frac, 4);
    }
  }

  function drawBoss(ctx, b, time) {
    // Ground telegraph reticle (leap / slam / teleport destination)
    if (b.telegraph) {
      var t = b.telegraph;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 78, 96, 0.85)';
      ctx.fillStyle = 'rgba(255, 78, 96, 0.18)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 26, b.radius * 1.05, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    var flash = b.flash > 0;
    var bob = Math.sin(time * 5) * 3;
    ctx.translate(0, bob);

    if (b.bossId === 'dragontoothLord') {
      ctx.fillStyle = flash ? '#fff' : '#4a2030';
      ctx.beginPath();
      ctx.moveTo(-30, 26); ctx.lineTo(-24, -18); ctx.lineTo(24, -18); ctx.lineTo(30, 26);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#180c10';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Crowned giant skull
      ctx.fillStyle = flash ? '#fff' : '#efe7d6';
      ctx.beginPath();
      ctx.arc(0, -20, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e6b85c';
      ctx.beginPath();
      ctx.moveTo(-18, -32); ctx.lineTo(-12, -46); ctx.lineTo(-4, -36);
      ctx.lineTo(0, -48); ctx.lineTo(4, -36); ctx.lineTo(12, -46); ctx.lineTo(18, -32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Glowing eyes
      ctx.fillStyle = '#ff384e';
      ctx.fillRect(-10, -24, 6, 5);
      ctx.fillRect(4, -24, 6, 5);
      // Giant greatsword
      ctx.save();
      ctx.rotate(b.aimAngle);
      ctx.fillStyle = flash ? '#fff' : '#d2ccbf';
      ctx.fillRect(20, -6, 36, 12);
      ctx.strokeRect(20, -6, 36, 12);
      ctx.restore();
    } else if (b.bossId === 'wardGolem') {
      // Rotating stone sentinel with emerald runes
      ctx.rotate(time * 0.45);
      ctx.fillStyle = flash ? '#fff' : '#2f3d35';
      ctx.strokeStyle = '#82d89b';
      ctx.lineWidth = 3;
      for (var i = 0; i < 6; i++) {
        var a = (i * Math.PI) / 3;
        var px = Math.cos(a) * 28;
        var py = Math.sin(a) * 28;
        ctx.fillRect(px - 10, py - 10, 20, 20);
        ctx.strokeRect(px - 10, py - 10, 20, 20);
      }
      ctx.fillStyle = flash ? '#fff' : '#43584b';
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a8ffc4';
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Shadow of the Grail
      ctx.fillStyle = flash ? '#fff' : '#18080e';
      ctx.strokeStyle = '#ff4e68';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.rotate(-time * 1.4);
      ctx.strokeStyle = '#e6b85c';
      ctx.lineWidth = 2.5;
      for (var s = 0; s < 4; s++) {
        var sa = (s * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(sa) * 14, Math.sin(sa) * 14);
        ctx.lineTo(Math.cos(sa) * 44, Math.sin(sa) * 44);
        ctx.stroke();
      }
      ctx.fillStyle = '#ff2846';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawProjectile(ctx, pr) {
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.angle);

    if (pr.isNp) {
      // Caladbolg II spiral drill arrow
      ctx.fillStyle = 'rgba(176, 108, 255, 0.34)';
      ctx.beginPath();
      ctx.ellipse(-6, 0, 34, 15, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f5e8ff';
      ctx.strokeStyle = '#a04bff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(26, 0); ctx.lineTo(-18, -9); ctx.lineTo(-10, 0); ctx.lineTo(-18, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#ff7fb8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, -7); ctx.lineTo(10, 7);
      ctx.moveTo(-4, -8); ctx.lineTo(18, 4);
      ctx.stroke();
    } else if (pr.friendly) {
      // Kanshou (dark) or Bakuya (white) blade, enlarged/glowing on Overedge
      var s = pr.size || 1;
      ctx.scale(s, s);
      if (pr.overedge) {
        ctx.fillStyle = 'rgba(255, 78, 96, 0.38)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 19, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = pr.bladeType === 'kanshou' ? '#1f202c' : '#f4f6fc';
      ctx.strokeStyle = pr.overedge ? '#ff6478' : (pr.bladeType === 'kanshou' ? '#cfd4e4' : '#2a2434');
      ctx.lineWidth = pr.overedge ? 2 : 1.5;
      ctx.beginPath();
      ctx.moveTo(-11, -3);
      ctx.lineTo(9, -4);
      ctx.lineTo(15, 0);
      ctx.lineTo(9, 4);
      ctx.lineTo(-11, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Enemy mana orb / bone dart (high-contrast rim for instant mobile legibility)
      ctx.fillStyle = pr.color || '#ff4e60';
      ctx.strokeStyle = '#fff3f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPickup(ctx, pk, time) {
    var bob = Math.sin(time * 5 + pk.x * 0.1) * 3;
    ctx.save();
    ctx.translate(pk.x, pk.y + bob);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 10 - bob, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (pk.kind === 'hp') {
      ctx.fillStyle = '#ff4e60';
      ctx.strokeStyle = '#fff0f2';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-3.5, -2, 5, 0, Math.PI * 2);
      ctx.arc(3.5, -2, 5, 0, Math.PI * 2);
      ctx.moveTo(-8.2, 0);
      ctx.lineTo(0, 9);
      ctx.lineTo(8.2, 0);
      ctx.fill();
    } else if (pk.kind === 'ward') {
      ctx.fillStyle = '#ff7fb8';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(9, -3); ctx.lineTo(6, 9); ctx.lineTo(-6, 9); ctx.lineTo(-9, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (pk.kind === 'qp') {
      ctx.fillStyle = pk.amount >= 5 ? '#ffe07d' : '#e6b85c';
      ctx.strokeStyle = '#33200a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -8); ctx.lineTo(7, 0); ctx.lineTo(0, 8); ctx.lineTo(-7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (pk.kind === 'np') {
      ctx.fillStyle = '#b06cff';
      ctx.strokeStyle = '#f2e8ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -9); ctx.lineTo(6, -1); ctx.lineTo(0, 9); ctx.lineTo(-6, -1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPedestal(ctx, pd, time, canAfford) {
    var bob = Math.sin(time * 3.8 + pd.x) * 4;
    ctx.save();
    ctx.translate(pd.x, pd.y);

    // Stone pedestal base
    ctx.fillStyle = '#18121e';
    ctx.fillRect(-20, 4, 40, 14);
    ctx.fillStyle = '#6f6278';
    ctx.fillRect(-22, 0, 44, 8);
    ctx.strokeStyle = '#e6b85c';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-22, 0, 44, 8);

    if (!pd.taken) {
      // Relic floating emblem
      ctx.translate(0, -18 + bob);
      ctx.fillStyle = pd.color || '#e6b85c';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -14); ctx.lineTo(13, 0); ctx.lineTo(0, 14); ctx.lineTo(-13, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Label pill above pedestal
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10, 7, 14, 0.85)';
      var label = pd.price > 0 ? pd.name + ' (' + pd.price + '◆)' : pd.name;
      var tw = Math.max(76, ctx.measureText(label).width + 14);
      ctx.fillRect(-tw * 0.5, -40, tw, 18);
      ctx.fillStyle = canAfford ? '#ffe6a8' : '#ff7b8a';
      ctx.fillText(label, 0, -27);
    }
    ctx.restore();
  }

  function drawStairs(ctx, x, y, time) {
    ctx.save();
    ctx.translate(x, y);
    var pulse = 0.72 + Math.sin(time * 4.2) * 0.2;
    ctx.fillStyle = '#09060c';
    ctx.strokeStyle = '#e6b85c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = 'rgba(230, 184, 92, ' + pulse + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 20 + Math.sin(time * 5) * 2.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffe9b3';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NEXT FLOOR', 0, 44);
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
    drawPickup: drawPickup,
    drawPedestal: drawPedestal,
    drawStairs: drawStairs
  };
})(window);
