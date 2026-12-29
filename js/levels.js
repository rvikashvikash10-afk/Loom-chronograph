/**
 * levels.js — Level registry & data module (Phase 1 Skeleton)
 * Defines the logical world dimensions and starter level schemas.
 * Replace or expand entity/layout data in Phase 2 without changing engine contracts.
 */
(function (root) {
  'use strict';

  var WORLD = {
    width: 960,
    height: 540,
    gridSize: 40
  };

  var LEVEL_DEFINITIONS = [
    {
      id: 'level-1',
      name: 'Sector 01 — Baseline Grid',
      theme: {
        bgTop: '#0d1526',
        bgBottom: '#0a101d',
        grid: 'rgba(148, 163, 184, 0.08)',
        accent: '#38bdf8',
        player: '#e0f2fe',
        marker: '#34d399'
      },
      playerSpawn: { x: 480, y: 270, radius: 16, speed: 280 },
      markers: [
        { id: 'm1', x: 240, y: 180, radius: 11, value: 100 },
        { id: 'm2', x: 720, y: 180, radius: 11, value: 100 },
        { id: 'm3', x: 480, y: 400, radius: 11, value: 100 }
      ],
      obstacles: []
    },
    {
      id: 'level-2',
      name: 'Sector 02 — Split Corridor',
      theme: {
        bgTop: '#10192b',
        bgBottom: '#09111f',
        grid: 'rgba(96, 165, 250, 0.09)',
        accent: '#818cf8',
        player: '#ede9fe',
        marker: '#fbbf24'
      },
      playerSpawn: { x: 140, y: 270, radius: 16, speed: 300 },
      markers: [
        { id: 'm1', x: 340, y: 120, radius: 11, value: 150 },
        { id: 'm2', x: 620, y: 420, radius: 11, value: 150 },
        { id: 'm3', x: 820, y: 140, radius: 11, value: 150 },
        { id: 'm4', x: 820, y: 400, radius: 11, value: 150 }
      ],
      obstacles: [
        { x: 460, y: 80, width: 40, height: 150 },
        { x: 460, y: 310, width: 40, height: 150 }
      ]
    },
    {
      id: 'level-3',
      name: 'Sector 03 — Signal Vault',
      theme: {
        bgTop: '#0d1b24',
        bgBottom: '#081219',
        grid: 'rgba(45, 212, 191, 0.08)',
        accent: '#2dd4bf',
        player: '#ccfbf1',
        marker: '#fb7185'
      },
      playerSpawn: { x: 480, y: 270, radius: 16, speed: 320 },
      markers: [
        { id: 'm1', x: 140, y: 110, radius: 11, value: 200 },
        { id: 'm2', x: 820, y: 110, radius: 11, value: 200 },
        { id: 'm3', x: 140, y: 430, radius: 11, value: 200 },
        { id: 'm4', x: 820, y: 430, radius: 11, value: 200 },
        { id: 'm5', x: 480, y: 100, radius: 11, value: 200 }
      ],
      obstacles: [
        { x: 260, y: 200, width: 40, height: 140 },
        { x: 660, y: 200, width: 40, height: 140 },
        { x: 390, y: 370, width: 180, height: 32 }
      ]
    }
  ];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  root.Game = root.Game || {};
  root.Game.Levels = {
    WORLD: WORLD,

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
