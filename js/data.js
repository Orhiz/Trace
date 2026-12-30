/* TRACE ON: Fuyuki Sanctum — Data & Balance Tables
 * All combat balance, room geometry, enemies, bosses, floors, and relics live here.
 */
(function (global) {
  'use strict';

  var ROOM = {
    W: 960,
    H: 540,
    WALL: 62,
    DOOR_W: 96,
    DOOR_DEPTH: 48,
    TILE: 60
  };

  ROOM.MIN_X = ROOM.WALL;
  ROOM.MAX_X = ROOM.W - ROOM.WALL;
  ROOM.MIN_Y = ROOM.WALL;
  ROOM.MAX_Y = ROOM.H - ROOM.WALL;

  // Player baseline spec (Archer / EMIYA)
  // Target TTK vs standard Dragon Tooth Warrior (52 HP) ~ 1.45s at ~36 DPS
  var ARCHER_BASE = {
    id: 'archer',
    name: 'Archer',
    maxHp: 6,           // 3 red hearts (2 HP = 1 full heart)
    wardHp: 2,          // 1 starting Rho Ward (soul heart)
    speed: 258,         // units/sec
    accel: 2600,
    decel: 3400,
    radius: 18,
    damage: 11.5,       // base blade damage
    fireRate: 3.15,     // blades per second
    shotSpeed: 545,
    range: 465,
    shotSize: 1.0,
    shotCount: 1,
    pierce: 0,
    homing: 0,
    curseSlow: 0,
    stepDist: 108,
    stepDuration: 0.15,
    stepIframes: 0.28,
    stepCooldown: 0.85,
    npMaxCharges: 3,
    npCharges: 3,
    npDamage: 92,
    npSplash: 118,
    invulnHit: 0.95
  };

  // Floor themes (Ryudo Temple -> Fuyuki Forest -> Subterranean Sanctum)
  var FLOORS = [
    {
      index: 1,
      name: 'RYUDO GATE',
      roomCount: 8,
      floorA: '#3a3440',
      floorB: '#332e39',
      wallOuter: '#221c26',
      wallTrim: '#75667a',
      accent: '#d6a45b',
      vignette: 'rgba(12, 8, 18, 0.35)',
      enemies: ['warrior', 'boneArcher', 'wisp'],
      bossId: 'dragontoothLord'
    },
    {
      index: 2,
      name: 'FUYUKI FOREST',
      roomCount: 10,
      floorA: '#28362e',
      floorB: '#222f28',
      wallOuter: '#17201b',
      wallTrim: '#5c7564',
      accent: '#82d89b',
      vignette: 'rgba(6, 16, 12, 0.38)',
      enemies: ['warrior', 'boneArcher', 'wisp', 'mud'],
      bossId: 'wardGolem'
    },
    {
      index: 3,
      name: 'GRAIL SANCTUM',
      roomCount: 11,
      floorA: '#37232c',
      floorB: '#2f1d26',
      wallOuter: '#1c1016',
      wallTrim: '#804556',
      accent: '#ff5268',
      vignette: 'rgba(20, 6, 10, 0.44)',
      enemies: ['warrior', 'boneArcher', 'wisp', 'mud'],
      bossId: 'grailShadow'
    }
  ];

  // Passive & Rare Fate Relics (Isaac-style run-defining upgrades)
  var ITEMS = {
    overedge: {
      id: 'overedge',
      name: 'Overedge Pattern',
      desc: '+3.5 DMG, larger piercing blades',
      color: '#f2f4fa',
      rarity: 'treasure',
      price: 15,
      apply: function (s) {
        s.damage += 3.5;
        s.shotSize += 0.25;
        s.pierce += 1;
      }
    },
    hawks_eye: {
      id: 'hawks_eye',
      name: "Hawk's Eye",
      desc: '+Range, +Shot Speed, +1.5 DMG',
      color: '#57c7d4',
      rarity: 'treasure',
      price: 14,
      apply: function (s) {
        s.range += 110;
        s.shotSpeed += 120;
        s.damage += 1.5;
      }
    },
    rho_petal: {
      id: 'rho_petal',
      name: 'Rho Aias Petal',
      desc: '+2 Wards, shorter step cooldown',
      color: '#ff7fb8',
      rarity: 'both',
      price: 12,
      apply: function (s) {
        s.wardHp = Math.min(12, s.wardHp + 2);
        s.stepCooldown = Math.max(0.42, s.stepCooldown - 0.14);
      }
    },
    rule_breaker: {
      id: 'rule_breaker',
      name: 'Rule Breaker',
      desc: '+0.95 Fire Rate, faster projection',
      color: '#b06cff',
      rarity: 'treasure',
      price: 15,
      apply: function (s) {
        s.fireRate = Math.min(6.5, s.fireRate + 0.95);
        s.shotSpeed += 50;
      }
    },
    hrunting: {
      id: 'hrunting',
      name: 'Hrunting Trace',
      desc: 'Blades gently curve toward enemies',
      color: '#ff4e60',
      rarity: 'treasure',
      price: 16,
      apply: function (s) {
        s.homing += 1;
        s.damage += 1.2;
      }
    },
    avalon_shard: {
      id: 'avalon_shard',
      name: 'Avalon Shard',
      desc: '+1 Heart Container & heal +2 HP',
      color: '#f5d273',
      rarity: 'both',
      price: 13,
      apply: function (s) {
        s.maxHp = Math.min(12, s.maxHp + 2);
        s.hp = Math.min(s.maxHp, s.hp + 2);
      }
    },
    mind_of_steel: {
      id: 'mind_of_steel',
      name: 'Mind of Steel',
      desc: '+Speed, longer Eye of the Mind step',
      color: '#88d4e0',
      rarity: 'both',
      price: 12,
      apply: function (s) {
        s.speed = Math.min(350, s.speed + 36);
        s.stepDist += 26;
      }
    },
    backup_circuit: {
      id: 'backup_circuit',
      name: 'Backup Circuit',
      desc: '+1 Max NP Charge & refill NP',
      color: '#9e88ff',
      rarity: 'both',
      price: 12,
      apply: function (s) {
        s.npMaxCharges = Math.min(5, s.npMaxCharges + 1);
        s.npCharges = s.npMaxCharges;
        s.npDamage += 20;
      }
    },
    triple_trace: {
      id: 'triple_trace',
      name: 'Triple Trace',
      desc: '+1 Extra fan blade per volley',
      color: '#ffd28a',
      rarity: 'treasure',
      price: 18,
      apply: function (s) {
        s.shotCount = Math.min(4, s.shotCount + 1);
        s.damage = Math.max(7.5, s.damage * 0.9);
      }
    },
    gandr_sigil: {
      id: 'gandr_sigil',
      name: 'Gandr Sigil',
      desc: 'Blades chill & slow struck enemies',
      color: '#a364ff',
      rarity: 'treasure',
      price: 14,
      apply: function (s) {
        s.curseSlow += 1;
        s.damage += 1.0;
      }
    },
    ubw_marble: {
      id: 'ubw_marble',
      name: 'Unlimited Blade Works',
      desc: 'Orbiting swords block shots & fire rain',
      color: '#ff9d47',
      rarity: 'treasure',
      price: 22,
      apply: function (s) {
        s.hasUbw = true;
        s.ubwLevel = (s.ubwLevel || 0) + 1;
        s.damage += 2.0;
      }
    }
  };

  var ITEM_IDS = Object.keys(ITEMS);

  // Shop quick consumables (plus 1 passive relic)
  var SHOP_CONSUMABLES = [
    {
      id: 'shop_heal',
      name: 'Vitality Vial',
      desc: 'Heal +2 Hearts',
      color: '#ff4e60',
      price: 5,
      isConsumable: true
    },
    {
      id: 'shop_ward',
      name: 'Rho Ward',
      desc: '+2 Ward Shield',
      color: '#ff7fb8',
      price: 6,
      isConsumable: true
    },
    {
      id: 'shop_np',
      name: 'Mana Crystal',
      desc: 'Refill NP +2',
      color: '#b06cff',
      price: 4,
      isConsumable: true
    }
  ];

  // Enemy definitions (balanced for clear telegraphs & fair mobile dodging)
  var ENEMIES = {
    warrior: {
      id: 'warrior',
      name: 'Dragon Tooth',
      hp: 50,
      speed: 96,
      radius: 17,
      contactDmg: 1,
      score: 100,
      qpChance: 0.42,
      dropChance: 0.16,
      flying: false
    },
    boneArcher: {
      id: 'boneArcher',
      name: 'Bone Archer',
      hp: 42,
      speed: 72,
      radius: 16,
      contactDmg: 1,
      score: 130,
      qpChance: 0.48,
      dropChance: 0.18,
      flying: false,
      fireCd: 2.3,
      windup: 0.68,
      projSpeed: 245
    },
    wisp: {
      id: 'wisp',
      name: 'Mana Wisp',
      hp: 34,
      speed: 86,
      radius: 14,
      contactDmg: 1,
      score: 120,
      qpChance: 0.4,
      dropChance: 0.2,
      flying: true,
      fireCd: 2.8,
      projSpeed: 195
    },
    mud: {
      id: 'mud',
      name: 'Grail Sludge',
      hp: 44,
      speed: 78,
      radius: 18,
      contactDmg: 1,
      score: 110,
      qpChance: 0.35,
      dropChance: 0.15,
      flying: false,
      splits: true
    },
    mudMini: {
      id: 'mudMini',
      name: 'Mud Shard',
      hp: 18,
      speed: 126,
      radius: 11,
      contactDmg: 1,
      score: 45,
      qpChance: 0.22,
      dropChance: 0.08,
      flying: false,
      splits: false
    }
  };

  var BOSSES = {
    dragontoothLord: {
      id: 'dragontoothLord',
      name: 'DRAGONTOOTH LORD',
      hp: 360,
      speed: 82,
      radius: 34,
      contactDmg: 1,
      score: 850,
      color: '#e8e0cf'
    },
    wardGolem: {
      id: 'wardGolem',
      name: 'CURSED WARD GOLEM',
      hp: 500,
      speed: 62,
      radius: 38,
      contactDmg: 1,
      score: 1150,
      color: '#7cd49c'
    },
    grailShadow: {
      id: 'grailShadow',
      name: 'SHADOW OF THE GRAIL',
      hp: 640,
      speed: 96,
      radius: 36,
      contactDmg: 1,
      score: 1550,
      color: '#ff4e68'
    }
  };

  // Symmetrical tactical room obstacle layouts (grid coords inside inner walls: cols 1..13, rows 1..6)
  // Doorways at top/bottom center (col 7) & left/right center (row 3-4) are always kept clear.
  var ROOM_TEMPLATES = [
    { id: 'open', pillars: [], urns: [[2, 1], [12, 1], [2, 6], [12, 6]] },
    { id: 'four_pillars', pillars: [[3, 2], [11, 2], [3, 5], [11, 5]], urns: [[1, 1], [13, 1], [1, 6], [13, 6]] },
    { id: 'cross_guard', pillars: [[5, 2], [9, 2], [5, 5], [9, 5]], urns: [[7, 3], [2, 2], [12, 5]] },
    { id: 'twin_lanes', pillars: [[4, 3], [4, 4], [10, 3], [10, 4]], urns: [[2, 1], [12, 6], [2, 6], [12, 1]] },
    { id: 'sanctum_ring', pillars: [[3, 1], [11, 1], [3, 6], [11, 6], [7, 3]], urns: [[1, 3], [13, 4], [7, 1]] },
    { id: 'corner_boxes', pillars: [[2, 2], [3, 2], [11, 2], [12, 2], [2, 5], [12, 5]], urns: [[5, 1], [9, 6]] }
  ];

  // Combat spawn patterns for regular rooms (relative coordinates kept away from doors)
  var ENCOUNTER_PACKS = [
    [{ t: 'warrior', x: 0.25, y: 0.3 }, { t: 'warrior', x: 0.75, y: 0.7 }, { t: 'boneArcher', x: 0.75, y: 0.3 }],
    [{ t: 'warrior', x: 0.3, y: 0.5 }, { t: 'wisp', x: 0.72, y: 0.28 }, { t: 'wisp', x: 0.72, y: 0.72 }],
    [{ t: 'boneArcher', x: 0.22, y: 0.26 }, { t: 'boneArcher', x: 0.78, y: 0.74 }, { t: 'warrior', x: 0.5, y: 0.5 }],
    [{ t: 'mud', x: 0.3, y: 0.32 }, { t: 'mud', x: 0.7, y: 0.68 }, { t: 'wisp', x: 0.5, y: 0.28 }],
    [{ t: 'warrior', x: 0.22, y: 0.72 }, { t: 'warrior', x: 0.78, y: 0.28 }, { t: 'mud', x: 0.5, y: 0.72 }, { t: 'boneArcher', x: 0.5, y: 0.25 }],
    [{ t: 'wisp', x: 0.24, y: 0.28 }, { t: 'wisp', x: 0.76, y: 0.28 }, { t: 'warrior', x: 0.5, y: 0.68 }, { t: 'warrior', x: 0.32, y: 0.68 }]
  ];

  global.DATA = {
    ROOM: ROOM,
    ARCHER_BASE: ARCHER_BASE,
    FLOORS: FLOORS,
    ITEMS: ITEMS,
    ITEM_IDS: ITEM_IDS,
    SHOP_CONSUMABLES: SHOP_CONSUMABLES,
    ENEMIES: ENEMIES,
    BOSSES: BOSSES,
    ROOM_TEMPLATES: ROOM_TEMPLATES,
    ENCOUNTER_PACKS: ENCOUNTER_PACKS
  };
})(window);
