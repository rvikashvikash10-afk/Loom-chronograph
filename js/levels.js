/**
 * levels.js — Level registry, Tapestry Loft palette & Phase 5 entity/state schemas
 * Defines:
 *   - Shuttle-weft arrays (`shuttleWefts`)
 *   - Split lap-hand (`lapHand`: phase, splitOffset)
 *   - Staggered relays (`relays`: beatIndex, synced)
 *   - Chute throughput counter (`chuteThroughput`: chuteA, chuteB, balanceDelta)
 *   - Warp tangle hazards (`warpTangles`)
 */
(function (root) {
  'use strict';

  var WORLD = {
    width: 960,
    height: 540,
    gridSize: 40,
    chutes: {
      left: { id: 'chuteA', label: 'CHUTE A · LEFT', x: 14, y: 54, width: 64, height: 432 },
      right: { id: 'chuteB', label: 'CHUTE B · RIGHT', x: 882, y: 54, width: 64, height: 432 }
    }
  };

  /**
   * Centralized Tapestry Loft palette (warm timber, unbleached linen,
   * indigo/madder chute dyes, brass relay beat rings, tangled warp hazards).
   */
  var PALETTE = {
    loft: {
      deep: '#19110c',
      mid: '#2a1c14',
      lamp: 'rgba(244, 198, 122, 0.14)',
      plankSeam: 'rgba(12, 7, 4, 0.42)'
    },
    timber: {
      dark: '#382417',
      mid: '#5f3e28',
      light: '#8a5d3b',
      highlight: '#b58458',
      shadow: 'rgba(18, 10, 6, 0.58)'
    },
    brass: {
      dark: '#7d5921',
      mid: '#c49238',
      bright: '#e8c46e',
      cream: '#fff1c9'
    },
    linen: {
      light: '#f4ebd8',
      mid: '#e7d9bc',
      shade: '#d2c09b',
      ink: '#3a2a1e',
      inkMuted: 'rgba(58, 42, 30, 0.55)',
      warp: 'rgba(96, 65, 42, 0.11)',
      weft: 'rgba(132, 94, 58, 0.09)',
      warpMajor: 'rgba(96, 65, 42, 0.2)',
      weftMajor: 'rgba(132, 94, 58, 0.17)'
    },
    leftChute: {
      core: '#2c5d8f',
      bright: '#4f86bd',
      tint: 'rgba(44, 93, 143, 0.15)',
      stripe: 'rgba(44, 93, 143, 0.28)',
      ink: '#1f456b'
    },
    rightChute: {
      core: '#a84432',
      bright: '#d16a52',
      tint: 'rgba(168, 68, 50, 0.15)',
      stripe: 'rgba(168, 68, 50, 0.28)',
      ink: '#7a2c1f'
    },
    beatRing: {
      core: '#b88220',
      mid: '#dda93d',
      glow: 'rgba(221, 169, 61, 0.36)',
      flash: '#fff2c9'
    },
    hazard: {
      knot: '#5e1f30',
      fray: '#a63850',
      threadLight: '#c95c70',
      shadow: 'rgba(52, 16, 26, 0.22)',
      pin: '#2b1914'
    },
    shuttle: {
      body: '#4a2e1c',
      rim: '#7c5134',
      bobbin: '#f6eedb',
      brass: '#dfb252',
      shadow: 'rgba(42, 26, 15, 0.32)'
    }
  };

  /* ---------- Phase 5 Schema Factories ---------- */

  function createShuttleWeft(raw) {
    var src = raw || {};
    var chute = src.chute === 'B' ? 'B' : 'A';
    return {
      id: src.id || 'weft-0',
      lane: typeof src.lane === 'number' ? src.lane : 0,
      chute: chute,
      direction: chute === 'A' ? 1 : -1,
      x: typeof src.x === 'number' ? src.x : WORLD.width * 0.5,
      y: typeof src.y === 'number' ? src.y : WORLD.height * 0.5,
      vx: typeof src.vx === 'number' ? src.vx : 0,
      vy: typeof src.vy === 'number' ? src.vy : 0,
      length: typeof src.length === 'number' ? src.length : 48,
      progress: typeof src.progress === 'number' ? src.progress : 0,
      color: src.color || (chute === 'A' ? PALETTE.leftChute.bright : PALETTE.rightChute.bright),
      active: src.active !== false,
      synced: Boolean(src.synced),
      tangled: Boolean(src.tangled)
    };
  }

  function createLapHand(raw) {
    var src = raw || {};
    var bpm = typeof src.bpm === 'number' && src.bpm > 0 ? src.bpm : 60;
    return {
      phase: typeof src.phase === 'number' ? src.phase : 0, // normalized [0, 1)
      splitOffset: typeof src.splitOffset === 'number' ? src.splitOffset : 0.5, // normalized offset [0, 1)
      splitPhase: typeof src.splitPhase === 'number' ? src.splitPhase : 0.5,
      bpm: bpm,
      beatsPerLap: typeof src.beatsPerLap === 'number' ? src.beatsPerLap : 4,
      running: src.running !== false,
      splitLocked: Boolean(src.splitLocked),
      lapCount: typeof src.lapCount === 'number' ? src.lapCount : 0,
      lastSplitTime: typeof src.lastSplitTime === 'number' ? src.lastSplitTime : 0
    };
  }

  function createRelay(raw, index) {
    var src = raw || {};
    var beatIndex = typeof src.beatIndex === 'number' ? src.beatIndex : (index || 0);
    return {
      id: src.id || 'relay-' + beatIndex,
      beatIndex: beatIndex,
      synced: Boolean(src.synced),
      collected: Boolean(src.synced || src.collected),
      x: typeof src.x === 'number' ? src.x : WORLD.width * 0.5,
      y: typeof src.y === 'number' ? src.y : WORLD.height * 0.5,
      radius: typeof src.radius === 'number' ? src.radius : 12,
      chute: src.chute === 'B' ? 'B' : 'A',
      phaseOffset: typeof src.phaseOffset === 'number' ? src.phaseOffset : (beatIndex * 0.25) % 1,
      syncWindow: typeof src.syncWindow === 'number' ? src.syncWindow : 0.14,
      value: typeof src.value === 'number' ? src.value : 100,
      lastSyncedAt: typeof src.lastSyncedAt === 'number' ? src.lastSyncedAt : null
    };
  }

  function createChuteThroughput(raw) {
    var src = raw || {};
    var chuteA = typeof src.chuteA === 'number' ? src.chuteA : 0;
    var chuteB = typeof src.chuteB === 'number' ? src.chuteB : 0;
    return {
      chuteA: chuteA,
      chuteB: chuteB,
      balanceDelta: chuteA - chuteB,
      total: chuteA + chuteB,
      maxImbalance: typeof src.maxImbalance === 'number' ? src.maxImbalance : 3,
      targetTotal: typeof src.targetTotal === 'number' ? src.targetTotal : 0
    };
  }

  function createWarpTangle(raw, index) {
    var src = raw || {};
    return {
      id: src.id || 'tangle-' + (index || 0),
      x: typeof src.x === 'number' ? src.x : 0,
      y: typeof src.y === 'number' ? src.y : 0,
      width: typeof src.width === 'number' ? src.width : 80,
      height: typeof src.height === 'number' ? src.height : 32,
      kind: src.kind || 'tangled_warp',
      severity: typeof src.severity === 'number' ? src.severity : 0.6,
      active: src.active !== false,
      snareCount: typeof src.snareCount === 'number' ? src.snareCount : 0,
      cooldown: typeof src.cooldown === 'number' ? src.cooldown : 0,
      pulsePhase: typeof src.pulsePhase === 'number' ? src.pulsePhase : (index || 0) * 1.1,
      seed: typeof src.seed === 'number' ? src.seed : (index || 1) * 31.7,
      vx: typeof src.vx === 'number' ? src.vx : 0,
      vy: typeof src.vy === 'number' ? src.vy : 0,
      minX: typeof src.minX === 'number' ? src.minX : 0,
      maxX: typeof src.maxX === 'number' ? src.maxX : WORLD.width,
      minY: typeof src.minY === 'number' ? src.minY : 0,
      maxY: typeof src.maxY === 'number' ? src.maxY : WORLD.height
    };
  }

  var SCHEMAS = {
    createShuttleWeft: createShuttleWeft,
    createLapHand: createLapHand,
    createRelay: createRelay,
    createChuteThroughput: createChuteThroughput,
    createWarpTangle: createWarpTangle
  };

  function makeTheme(overrides) {
    var base = {
      loftDeep: PALETTE.loft.deep,
      loftMid: PALETTE.loft.mid,
      timberDark: PALETTE.timber.dark,
      timberMid: PALETTE.timber.mid,
      timberLight: PALETTE.timber.light,
      linenLight: PALETTE.linen.light,
      linenMid: PALETTE.linen.mid,
      linenShade: PALETTE.linen.shade,
      warp: PALETTE.linen.warp,
      weft: PALETTE.linen.weft,
      accent: PALETTE.brass.mid,
      accentBright: PALETTE.brass.bright,
      leftChute: PALETTE.leftChute,
      rightChute: PALETTE.rightChute,
      beatRing: PALETTE.beatRing,
      hazard: PALETTE.hazard,
      shuttle: PALETTE.shuttle
    };

    if (overrides) {
      Object.keys(overrides).forEach(function (key) {
        base[key] = overrides[key];
      });
    }
    return base;
  }

  var LEVEL_DEFINITIONS = [
    {
      id: 'level-1',
      name: 'Loft 01 — Introductory Loom',
      introSubtitle: 'Two-node chronograph: sync both staggered relays onto the master beat.',
      theme: makeTheme({
        linenLight: '#f4ebd8',
        linenMid: '#e8dac0',
        linenShade: '#d4c2a0'
      }),
      playerSpawn: { x: 480, y: 270, radius: 16, speed: 280 },
      lapHand: { phase: 0, splitOffset: 0.5, bpm: 56, beatsPerLap: 4 },
      chuteThroughput: { chuteA: 0, chuteB: 0, maxImbalance: 2, targetTotal: 2 },
      shuttleWefts: [
        { id: 'w1', lane: 0, chute: 'A', x: 78, y: 270, length: 52, progress: 0 },
        { id: 'w2', lane: 1, chute: 'B', x: 882, y: 270, length: 52, progress: 0 }
      ],
      relays: [
        { id: 'm1', beatIndex: 0, synced: false, chute: 'A', phaseOffset: 0, syncWindow: 0.24, x: 260, y: 270, radius: 13, value: 100 },
        { id: 'm2', beatIndex: 1, synced: false, chute: 'B', phaseOffset: 0.5, syncWindow: 0.24, x: 700, y: 270, radius: 13, value: 100 }
      ],
      warpTangles: [],
      guides: [
        { x: 260, y: 214, text: '1. CLICK RELAY · TYPE "LOCK"' },
        { x: 700, y: 214, text: '2. "NUDGE" · "SPLIT" · "BAL"' }
      ]
    },
    {
      id: 'level-2',
      name: 'Loft 02 — High-Pressure Finale',
      introSubtitle: 'Moving tangled warps, tight ±1 chute balance, and 4 staggered relays.',
      theme: makeTheme({
        linenLight: '#f1e6d2',
        linenMid: '#e3d2b5',
        linenShade: '#ccb693',
        timberMid: '#563724'
      }),
      playerSpawn: { x: 160, y: 270, radius: 16, speed: 310 },
      lapHand: { phase: 0, splitOffset: 0.25, bpm: 72, beatsPerLap: 4 },
      chuteThroughput: { chuteA: 0, chuteB: 0, maxImbalance: 2, targetTotal: 4 },
      shuttleWefts: [
        { id: 'w1', lane: 0, chute: 'A', x: 78, y: 120, length: 56, progress: 0 },
        { id: 'w2', lane: 1, chute: 'B', x: 882, y: 140, length: 56, progress: 0 },
        { id: 'w3', lane: 2, chute: 'A', x: 78, y: 400, length: 56, progress: 0 }
      ],
      relays: [
        { id: 'm1', beatIndex: 0, synced: false, chute: 'A', phaseOffset: 0, syncWindow: 0.18, x: 340, y: 120, radius: 12, value: 150 },
        { id: 'm2', beatIndex: 1, synced: false, chute: 'B', phaseOffset: 0.25, syncWindow: 0.18, x: 620, y: 420, radius: 12, value: 150 },
        { id: 'm3', beatIndex: 2, synced: false, chute: 'B', phaseOffset: 0.5, syncWindow: 0.18, x: 790, y: 140, radius: 12, value: 150 },
        { id: 'm4', beatIndex: 3, synced: false, chute: 'A', phaseOffset: 0.75, syncWindow: 0.18, x: 790, y: 400, radius: 12, value: 150 }
      ],
      warpTangles: [
        { id: 't1', x: 458, y: 76, width: 44, height: 120, kind: 'tangled_warp', severity: 0.8, vy: 78, minY: 64, maxY: 250 },
        { id: 't2', x: 458, y: 344, width: 44, height: 120, kind: 'tangled_warp', severity: 0.8, vy: -78, minY: 290, maxY: 476 },
        { id: 't3', x: 240, y: 254, width: 110, height: 32, kind: 'tangled_warp', severity: 0.85, vx: 95, minX: 200, maxX: 650 }
      ]
    }
  ];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  root.Game = root.Game || {};
  root.Game.Levels = {
    WORLD: WORLD,
    PALETTE: PALETTE,
    SCHEMAS: SCHEMAS,

    getAll: function () {
      return deepClone(LEVEL_DEFINITIONS);
    },

    getCount: function () {
      return LEVEL_DEFINITIONS.length;
    },

    getByIndex: function (index) {
      var clamped = Math.max(0, Math.min(LEVEL_DEFINITIONS.length - 1, index));
      return deepClone(LEVEL_DEFINITIONS[clamped]);
    },

    getById: function (id) {
      for (var i = 0; i < LEVEL_DEFINITIONS.length; i += 1) {
        if (LEVEL_DEFINITIONS[i].id === id) {
          return deepClone(LEVEL_DEFINITIONS[i]);
        }
      }
      return null;
    }
  };
})(window);
