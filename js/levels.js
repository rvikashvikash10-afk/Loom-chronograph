/**
 * levels.js — Level registry & Tapestry Loft palette module (Phase 3)
 * Defines logical world dimensions, semantic dye/timber palette tokens,
 * left/right chute bounds, and starter level schemas.
 */
(function (root) {
  'use strict';

  var WORLD = {
    width: 960,
    height: 540,
    gridSize: 40,
    chutes: {
      left: { id: 'left', label: 'LEFT CHUTE', x: 14, y: 54, width: 64, height: 432 },
      right: { id: 'right', label: 'RIGHT CHUTE', x: 882, y: 54, width: 64, height: 432 }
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
      name: 'Loft 01 — Morning Linen',
      theme: makeTheme({
        linenLight: '#f4ebd8',
        linenMid: '#e8dac0',
        linenShade: '#d4c2a0'
      }),
      playerSpawn: { x: 480, y: 270, radius: 16, speed: 280 },
      markers: [
        { id: 'm1', x: 240, y: 170, radius: 12, value: 100 },
        { id: 'm2', x: 720, y: 170, radius: 12, value: 100 },
        { id: 'm3', x: 480, y: 410, radius: 12, value: 100 }
      ],
      obstacles: [
        { x: 205, y: 318, width: 120, height: 34, kind: 'tangled_warp' },
        { x: 635, y: 318, width: 120, height: 34, kind: 'tangled_warp' }
      ]
    },
    {
      id: 'level-2',
      name: 'Loft 02 — Indigo & Madder',
      theme: makeTheme({
        linenLight: '#f1e6d2',
        linenMid: '#e3d2b5',
        linenShade: '#ccb693',
        timberMid: '#563724'
      }),
      playerSpawn: { x: 160, y: 270, radius: 16, speed: 300 },
      markers: [
        { id: 'm1', x: 340, y: 120, radius: 12, value: 150 },
        { id: 'm2', x: 620, y: 420, radius: 12, value: 150 },
        { id: 'm3', x: 790, y: 140, radius: 12, value: 150 },
        { id: 'm4', x: 790, y: 400, radius: 12, value: 150 }
      ],
      obstacles: [
        { x: 458, y: 80, width: 44, height: 148, kind: 'tangled_warp' },
        { x: 458, y: 312, width: 44, height: 148, kind: 'tangled_warp' }
      ]
    },
    {
      id: 'level-3',
      name: 'Loft 03 — Gilded Tapestry',
      theme: makeTheme({
        linenLight: '#f0e3ca',
        linenMid: '#dfd0b0',
        linenShade: '#c6b08a',
        timberMid: '#4c3020',
        accent: '#cf9b3a'
      }),
      playerSpawn: { x: 480, y: 270, radius: 16, speed: 320 },
      markers: [
        { id: 'm1', x: 165, y: 115, radius: 12, value: 200 },
        { id: 'm2', x: 795, y: 115, radius: 12, value: 200 },
        { id: 'm3', x: 165, y: 425, radius: 12, value: 200 },
        { id: 'm4', x: 795, y: 425, radius: 12, value: 200 },
        { id: 'm5', x: 480, y: 105, radius: 12, value: 200 }
      ],
      obstacles: [
        { x: 268, y: 195, width: 42, height: 145, kind: 'tangled_warp' },
        { x: 650, y: 195, width: 42, height: 145, kind: 'tangled_warp' },
        { x: 390, y: 376, width: 180, height: 34, kind: 'tangled_warp' }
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
