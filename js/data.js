(function () {
  "use strict";

  // Room dimensions: 11x9 tiles (interior playable grid: cols 1..9, rows 1..7)
  // Doorway openings sit at center col 5 (top/bottom) and center row 4 (left/right).
  const GAME_DATA = {
    TILE_SIZE: 64,
    ROOM_COLS: 11,
    ROOM_ROWS: 9,

    PLAYER: {
      id: "archer",
      name: "Archer (EMIYA)",
      maxHp: 6,           // half-heart units (6 = 3 full hearts)
      speed: 220,
      damage: 12,
      fireRate: 3.9,      // shots per second
      shotSpeed: 490,
      range: 440,
      radius: 16,
      activeMaxCharge: 3, // room clears needed for UBW
      activeName: "UNLIMITED BLADE WORKS",
      startKeys: 0,
      startBombs: 1
    },

    // Pickup drop rates inspired by The Binding of Isaac
    DROP_RATES: {
      roomClearChance: 0.65,
      enemyDropChance: 0.12,
      rockDropChance: 0.10,
      roomClearWeights: { shard: 45, key: 20, bomb: 15, heart: 15, bundle: 5 },
      enemyWeights: { shard: 40, bomb: 25, key: 20, heart: 15 },
      rockWeights: { shard: 40, bomb: 20, key: 20, heart: 20 }
    },

    // Lean Fate relic pool for Treasure Room & Boss drops
    ITEMS: [
      {
        id: "reinforcement",
        name: "Reinforcement",
        tag: "Projection DMG +",
        color: "#38d6e8",
        accent: "#e8fcff",
        apply: function (p) {
          p.damage += 6;
          p.shotScale = Math.min(1.6, p.shotScale + 0.18);
        }
      },
      {
        id: "jewel_pendant",
        name: "Jewel Pendant",
        tag: "+1 Heart & Full Heal",
        color: "#e0314b",
        accent: "#ffc2cb",
        apply: function (p) {
          p.maxHp = Math.min(12, p.maxHp + 2);
          p.hp = p.maxHp;
        }
      },
      {
        id: "hawk_eye",
        name: "Hawk Eye",
        tag: "Range & Shot Speed +",
        color: "#f5b942",
        accent: "#fff4cf",
        apply: function (p) {
          p.range += 120;
          p.shotSpeed += 110;
          p.speed = Math.min(300, p.speed + 18);
        }
      },
      {
        id: "overedge",
        name: "Overedge",
        tag: "Twin Blades + Fire Rate",
        color: "#e6ebf5",
        accent: "#1e222e",
        apply: function (p) {
          p.twinShot = true;
          p.fireRate = Math.min(8.5, p.fireRate + 0.9);
        }
      },
      {
        id: "rho_aias",
        name: "Rho Aias Petal",
        tag: "Blocks 1 Hit Each Room",
        color: "#f06595",
        accent: "#ffe0ec",
        apply: function (p) {
          p.hasRhoAias = true;
          p.rhoAiasActive = true;
        }
      },
      {
        id: "caladbolg_core",
        name: "Caladbolg Core",
        tag: "Piercing Spiral Blades",
        color: "#ff922b",
        accent: "#ffe8cc",
        apply: function (p) {
          p.pierce = true;
          p.damage += 5;
        }
      }
    ],

    ENEMIES: {
      skeleton: {
        id: "skeleton",
        name: "Dragon Tooth Warrior",
        hp: 34,
        speed: 102,
        radius: 17,
        score: 25
      },
      wisp: {
        id: "wisp",
        name: "Shadow Wisp",
        hp: 26,
        speed: 74,
        radius: 15,
        fireCooldown: 2.15,
        shotSpeed: 215,
        score: 35
      },
      golem: {
        id: "golem",
        name: "Bone Brute",
        hp: 62,
        speed: 58,
        radius: 21,
        fireCooldown: 2.65,
        shotSpeed: 225,
        score: 50
      }
    },

    BOSS: {
      lancer: {
        id: "lancer",
        name: "LANCER // CÚ CHULAINN",
        hp: 290,
        hpPerFloor: 145,
        speed: 120,
        radius: 22,
        score: 250
      }
    },

    // Interior obstacle templates [col, row] inside 1..9 x 1..7.
    // Center lanes around doors (5,1), (5,7), (1,4), (9,4) remain open.
    ROOM_LAYOUTS: [
      [],
      [[3, 2], [7, 2], [3, 6], [7, 6]],
      [[5, 4], [2, 2], [8, 2], [2, 6], [8, 6]],
      [[3, 3], [3, 5], [7, 3], [7, 5]],
      [[4, 2], [6, 2], [4, 6], [6, 6]],
      [[2, 3], [8, 3], [2, 5], [8, 5], [5, 4]],
      [[3, 2], [4, 2], [6, 6], [7, 6]]
    ]
  };

  window.GAME_DATA = GAME_DATA;
})();
