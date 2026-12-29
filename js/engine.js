/**
 * engine.js — Core simulation loop, state machine, and input layer (Phase 1 Skeleton)
 * Fixed-timestep update loop decoupled from DOM rendering details.
 */
(function (root) {
  'use strict';

  var FIXED_DT = 1 / 60;
  var MAX_FRAME_DT = 0.05;
  var MAX_SUBSTEPS = 5;
  var WALL_PADDING = 14;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function circleIntersectsRect(cx, cy, r, rect) {
    var closestX = clamp(cx, rect.x, rect.x + rect.width);
    var closestY = clamp(cy, rect.y, rect.y + rect.height);
    var dx = cx - closestX;
    var dy = cy - closestY;
    return dx * dx + dy * dy < r * r;
  }

  function Engine(options) {
    var opts = options || {};
    this.levels = opts.levels;
    this.renderer = opts.renderer;
    this.audio = opts.audio;
    this.world = this.levels.WORLD;

    this.onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function () {};
    this.onHudUpdate = typeof opts.onHudUpdate === 'function' ? opts.onHudUpdate : function () {};

    this.state = 'menu';
    this.levelIndex = 0;
    this.level = null;
    this.player = { x: 480, y: 270, prevX: 480, prevY: 270, vx: 0, vy: 0, radius: 16, speed: 280 };
    this.markers = [];
    this.obstacles = [];
    this.score = 0;
    this.debug = false;

    this.time = 0;
    this.accumulator = 0;
    this.lastFrameTime = 0;
    this.rafId = null;
    this.fps = 60;
    this.fpsTimer = 0;
    this.fpsFrames = 0;
    this.timing = {
      rawDt: 0,
      clampedDt: 0,
      fixedDt: FIXED_DT,
      alpha: 0,
      steps: 0,
      clamped: false
    };

    this.keys = {};
    this.pointer = { x: this.world.width * 0.5, y: this.world.height * 0.5, active: false };

    this._boundLoop = this.loop.bind(this);
    this._boundKeyDown = this.handleKeyDown.bind(this);
    this._boundKeyUp = this.handleKeyUp.bind(this);
    this._boundPointerMove = this.handlePointerMove.bind(this);
    this._boundResize = this.handleResize.bind(this);
    this._boundVisibilityChange = this.handleVisibilityChange.bind(this);
    this._boundBlur = this.clearKeys.bind(this);

    this.loadLevel(0, { preserveScore: false });
    this.attachEvents();
    this.startLoop();
    this.emitHud();
    this.emitState();
  }

  Engine.prototype.attachEvents = function () {
    root.addEventListener('keydown', this._boundKeyDown);
    root.addEventListener('keyup', this._boundKeyUp);
    root.addEventListener('resize', this._boundResize);
    root.addEventListener('blur', this._boundBlur);
    if (root.document) {
      root.document.addEventListener('visibilitychange', this._boundVisibilityChange);
    }
    if (this.renderer && this.renderer.canvas) {
      this.renderer.canvas.addEventListener('pointermove', this._boundPointerMove);
    }
  };

  Engine.prototype.destroy = function () {
    if (this.rafId !== null) {
      root.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    root.removeEventListener('keydown', this._boundKeyDown);
    root.removeEventListener('keyup', this._boundKeyUp);
    root.removeEventListener('resize', this._boundResize);
    root.removeEventListener('blur', this._boundBlur);
    if (root.document) {
      root.document.removeEventListener('visibilitychange', this._boundVisibilityChange);
    }
    if (this.renderer && this.renderer.canvas) {
      this.renderer.canvas.removeEventListener('pointermove', this._boundPointerMove);
    }
    if (this.renderer && typeof this.renderer.destroy === 'function') {
      this.renderer.destroy();
    }
  };

  Engine.prototype.clearKeys = function () {
    this.keys = {};
  };

  Engine.prototype.handleVisibilityChange = function () {
    if (!root.document) return;
    if (root.document.hidden) {
      this.clearKeys();
      this.accumulator = 0;
    } else {
      this.lastFrameTime = 0;
      this.accumulator = 0;
    }
  };

  Engine.prototype.handleKeyDown = function (event) {
    var code = event.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      (code === 'Space' && (!event.target || event.target.tagName !== 'BUTTON'))
    ) {
      event.preventDefault();
    }
    this.keys[code] = true;
  };

  Engine.prototype.handleKeyUp = function (event) {
    this.keys[event.code] = false;
  };

  Engine.prototype.handlePointerMove = function (event) {
    if (!this.renderer) return;
    var pos = this.renderer.screenToWorld(event.clientX, event.clientY);
    this.pointer.x = pos.x;
    this.pointer.y = pos.y;
    this.pointer.active = true;
  };

  Engine.prototype.handleResize = function () {
    if (this.renderer) {
      this.renderer.resize();
    }
  };

  Engine.prototype.loadLevel = function (index, options) {
    var opts = options || {};
    var count = this.levels.getCount();
    this.levelIndex = ((index % count) + count) % count;
    this.level = this.levels.getByIndex(this.levelIndex);

    var spawn = this.level.playerSpawn;
    this.player = {
      x: spawn.x,
      y: spawn.y,
      prevX: spawn.x,
      prevY: spawn.y,
      vx: 0,
      vy: 0,
      radius: spawn.radius || 16,
      speed: spawn.speed || 280
    };
    this.accumulator = 0;

    this.markers = (this.level.markers || []).map(function (m) {
      return {
        id: m.id,
        x: m.x,
        y: m.y,
        radius: m.radius || 11,
        value: m.value || 100,
        collected: false
      };
    });

    this.obstacles = (this.level.obstacles || []).map(function (o) {
      return {
        x: o.x,
        y: o.y,
        width: o.width,
        height: o.height,
        kind: o.kind || 'tangled_warp'
      };
    });

    if (!opts.preserveScore) {
      this.score = 0;
    }

    this.emitHud();
  };

  Engine.prototype.selectLevel = function (index) {
    this.loadLevel(index, { preserveScore: false });
  };

  Engine.prototype.setState = function (nextState) {
    if (this.state === nextState) return;
    this.state = nextState;
    this.emitState();
    this.emitHud();
  };

  Engine.prototype.start = function () {
    if (this.audio) {
      this.audio.unlock();
      this.audio.playStart();
    }
    this.loadLevel(this.levelIndex, { preserveScore: false });
    this.setState('playing');
  };

  Engine.prototype.restart = function () {
    if (this.audio) {
      this.audio.unlock();
      this.audio.playStart();
    }
    this.loadLevel(this.levelIndex, { preserveScore: false });
    this.setState('playing');
  };

  Engine.prototype.pause = function () {
    if (this.state !== 'playing') return;
    if (this.audio) this.audio.playPause();
    this.setState('paused');
  };

  Engine.prototype.resume = function () {
    if (this.state !== 'paused') return;
    if (this.audio) this.audio.playClick();
    this.lastFrameTime = 0;
    this.accumulator = 0;
    this.setState('playing');
  };

  Engine.prototype.togglePause = function () {
    if (this.state === 'playing') {
      this.pause();
    } else if (this.state === 'paused') {
      this.resume();
    }
  };

  Engine.prototype.goToMenu = function () {
    if (this.audio) this.audio.playClick();
    this.loadLevel(this.levelIndex, { preserveScore: false });
    this.setState('menu');
  };

  Engine.prototype.nextLevel = function () {
    if (this.audio) {
      this.audio.unlock();
      this.audio.playStart();
    }
    var nextIndex = (this.levelIndex + 1) % this.levels.getCount();
    this.loadLevel(nextIndex, { preserveScore: nextIndex !== 0 });
    this.setState('playing');
  };

  Engine.prototype.triggerGameOver = function () {
    if (this.audio) this.audio.playGameOver();
    this.setState('gameover');
  };

  Engine.prototype.toggleDebug = function () {
    this.debug = !this.debug;
    return this.debug;
  };

  Engine.prototype.getRemainingMarkers = function () {
    var remaining = 0;
    for (var i = 0; i < this.markers.length; i += 1) {
      if (!this.markers[i].collected) remaining += 1;
    }
    return remaining;
  };

  Engine.prototype.getSnapshot = function () {
    return {
      state: this.state,
      time: this.time,
      fps: this.fps,
      alpha: this.timing.alpha,
      timing: this.timing,
      debug: this.debug,
      score: this.score,
      levelIndex: this.levelIndex,
      levelCount: this.levels.getCount(),
      level: this.level,
      player: this.player,
      markers: this.markers,
      remainingMarkers: this.getRemainingMarkers(),
      obstacles: this.obstacles,
      pointer: this.pointer
    };
  };

  Engine.prototype.emitState = function () {
    this.onStateChange(this.getSnapshot());
  };

  Engine.prototype.emitHud = function () {
    this.onHudUpdate(this.getSnapshot());
  };

  Engine.prototype.update = function (dt) {
    this.time += dt;
    this.player.prevX = this.player.x;
    this.player.prevY = this.player.y;
    if (this.state !== 'playing') return;

    var moveX = 0;
    var moveY = 0;

    if (this.keys.KeyA || this.keys.ArrowLeft) moveX -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) moveX += 1;
    if (this.keys.KeyW || this.keys.ArrowUp) moveY -= 1;
    if (this.keys.KeyS || this.keys.ArrowDown) moveY += 1;

    if (moveX !== 0 || moveY !== 0) {
      var length = Math.hypot(moveX, moveY);
      moveX /= length;
      moveY /= length;
    }

    this.player.vx = moveX * this.player.speed;
    this.player.vy = moveY * this.player.speed;

    var minX = WALL_PADDING + this.player.radius;
    var maxX = this.world.width - WALL_PADDING - this.player.radius;
    var minY = WALL_PADDING + this.player.radius;
    var maxY = this.world.height - WALL_PADDING - this.player.radius;

    // Axis-separated movement for smooth obstacle sliding.
    var nextX = clamp(this.player.x + this.player.vx * dt, minX, maxX);
    if (!this.collidesObstacle(nextX, this.player.y, this.player.radius)) {
      this.player.x = nextX;
    }

    var nextY = clamp(this.player.y + this.player.vy * dt, minY, maxY);
    if (!this.collidesObstacle(this.player.x, nextY, this.player.radius)) {
      this.player.y = nextY;
    }

    this.checkMarkerPickups();
  };

  Engine.prototype.collidesObstacle = function (cx, cy, radius) {
    for (var i = 0; i < this.obstacles.length; i += 1) {
      if (circleIntersectsRect(cx, cy, radius, this.obstacles[i])) {
        return true;
      }
    }
    return false;
  };

  Engine.prototype.checkMarkerPickups = function () {
    var pickedAny = false;

    for (var i = 0; i < this.markers.length; i += 1) {
      var m = this.markers[i];
      if (m.collected) continue;

      var dx = this.player.x - m.x;
      var dy = this.player.y - m.y;
      var hitDist = this.player.radius + m.radius;
      if (dx * dx + dy * dy <= hitDist * hitDist) {
        m.collected = true;
        this.score += m.value;
        pickedAny = true;
        if (this.audio) this.audio.playPickup();
      }
    }

    if (pickedAny) {
      this.emitHud();
      if (this.getRemainingMarkers() === 0 && this.markers.length > 0) {
        if (this.audio) this.audio.playLevelComplete();
        this.setState('level_complete');
      }
    }
  };

  Engine.prototype.startLoop = function () {
    this.lastFrameTime = 0;
    this.accumulator = 0;
    this.rafId = root.requestAnimationFrame(this._boundLoop);
  };

  Engine.prototype.loop = function (now) {
    if (!this.lastFrameTime) {
      this.lastFrameTime = now;
    }

    var rawDt = Math.max(0, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    var clamped = rawDt > MAX_FRAME_DT;
    var frameDt = clamped ? MAX_FRAME_DT : rawDt;

    this.fpsTimer += frameDt;
    this.fpsFrames += 1;
    if (this.fpsTimer >= 0.5 && this.fpsTimer > 0) {
      this.fps = this.fpsFrames / this.fpsTimer;
      this.fpsTimer = 0;
      this.fpsFrames = 0;
    }

    this.accumulator += frameDt;
    var steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      this.update(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps += 1;
    }

    // Drop residual backlog if MAX_SUBSTEPS was hit to prevent spiral of death.
    if (steps === MAX_SUBSTEPS && this.accumulator >= FIXED_DT) {
      this.accumulator = 0;
      clamped = true;
    }

    this.timing.rawDt = rawDt;
    this.timing.clampedDt = frameDt;
    this.timing.fixedDt = FIXED_DT;
    this.timing.steps = steps;
    this.timing.alpha = clamp(this.accumulator / FIXED_DT, 0, 1);
    this.timing.clamped = clamped;

    if (this.renderer) {
      this.renderer.render(this.getSnapshot());
    }

    this.rafId = root.requestAnimationFrame(this._boundLoop);
  };

  root.Game = root.Game || {};
  root.Game.Engine = Engine;
})(window);
