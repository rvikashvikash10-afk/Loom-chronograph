/**
 * engine.js — Core simulation loop & guarded 8-state FSM (Phase 4)
 * States: TITLE, L1_INTRO, PLAYING_L1, L2_INTRO, PLAYING_L2, PAUSED, WIN, LOSE
 * Enforces explicit transition table, re-entrancy lock, and timed cooldown locks.
 */
(function (root) {
  'use strict';

  var FIXED_DT = 1 / 60;
  var MAX_FRAME_DT = 0.05;
  var MAX_SUBSTEPS = 5;
  var WALL_PADDING = 14;
  var INTRO_DURATION = 2.2;

  var STATES = Object.freeze({
    TITLE: 'TITLE',
    L1_INTRO: 'L1_INTRO',
    PLAYING_L1: 'PLAYING_L1',
    L2_INTRO: 'L2_INTRO',
    PLAYING_L2: 'PLAYING_L2',
    PAUSED: 'PAUSED',
    WIN: 'WIN',
    LOSE: 'LOSE'
  });

  var TRANSITIONS = Object.freeze({
    TITLE: [STATES.L1_INTRO, STATES.L2_INTRO],
    L1_INTRO: [STATES.PLAYING_L1, STATES.PAUSED, STATES.TITLE],
    PLAYING_L1: [STATES.L2_INTRO, STATES.PAUSED, STATES.LOSE, STATES.TITLE],
    L2_INTRO: [STATES.PLAYING_L2, STATES.PAUSED, STATES.TITLE],
    PLAYING_L2: [STATES.WIN, STATES.PAUSED, STATES.LOSE, STATES.TITLE],
    PAUSED: [STATES.L1_INTRO, STATES.PLAYING_L1, STATES.L2_INTRO, STATES.PLAYING_L2, STATES.TITLE],
    WIN: [STATES.TITLE, STATES.L1_INTRO, STATES.L2_INTRO],
    LOSE: [STATES.TITLE, STATES.L1_INTRO, STATES.L2_INTRO]
  });

  // Minimum seconds a newly entered state stays locked against rapid double-inputs.
  var STATE_LOCKS = Object.freeze({
    TITLE: 0.15,
    L1_INTRO: 0.35,
    PLAYING_L1: 0.12,
    L2_INTRO: 0.35,
    PLAYING_L2: 0.12,
    PAUSED: 0.18,
    WIN: 0.45,
    LOSE: 0.45
  });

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

  function isPlayingState(state) {
    return state === STATES.PLAYING_L1 || state === STATES.PLAYING_L2;
  }

  function isIntroState(state) {
    return state === STATES.L1_INTRO || state === STATES.L2_INTRO;
  }

  function Engine(options) {
    var opts = options || {};
    this.levels = opts.levels;
    this.renderer = opts.renderer;
    this.audio = opts.audio;
    this.world = this.levels.WORLD;

    this.onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function () {};
    this.onHudUpdate = typeof opts.onHudUpdate === 'function' ? opts.onHudUpdate : function () {};

    this.STATES = STATES;
    this.TRANSITIONS = TRANSITIONS;

    this.state = STATES.TITLE;
    this.previousState = null;
    this.stateTime = 0;
    this.transitionLock = 0;
    this._isTransitioning = false;
    this.lastRejectedTransition = null;
    this.stateHistory = [STATES.TITLE];

    this.introTimer = 0;
    this.introDuration = INTRO_DURATION;

    this.levelIndex = 0;
    this.level = null;
    this.player = { x: 480, y: 270, prevX: 480, prevY: 270, vx: 0, vy: 0, radius: 16, speed: 280 };
    this.shuttleWefts = [];
    this.lapHand = this.levels.SCHEMAS.createLapHand();
    this.relays = [];
    this.chuteThroughput = this.levels.SCHEMAS.createChuteThroughput();
    this.warpTangles = [];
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

  Engine.STATES = STATES;
  Engine.TRANSITIONS = TRANSITIONS;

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

  Engine.prototype.canTransition = function (nextState) {
    if (this._isTransitioning) return false;
    if (this.transitionLock > 0) return false;
    if (!STATES[nextState]) return false;
    if (this.state === nextState) return false;

    var allowed = TRANSITIONS[this.state] || [];
    return allowed.indexOf(nextState) !== -1;
  };

  Engine.prototype.isTransitionLocked = function () {
    return this._isTransitioning || this.transitionLock > 0;
  };

  Engine.prototype.transitionTo = function (nextState, options) {
    var opts = options || {};
    var fromState = this.state;

    if (!this.canTransition(nextState)) {
      var reason = this._isTransitioning
        ? 'reentrant'
        : this.transitionLock > 0
          ? 'cooldown(' + this.transitionLock.toFixed(2) + 's)'
          : 'disallowed';
      this.lastRejectedTransition = fromState + '->' + nextState + ' [' + reason + ']';
      return false;
    }

    this._isTransitioning = true;
    try {
      this.lastRejectedTransition = null;

      // Preserve the exact active state when pausing so Resume restores intros or play cleanly.
      if (nextState === STATES.PAUSED) {
        this.previousState = fromState;
      } else if (fromState === STATES.PAUSED && nextState === this.previousState) {
        // Resuming the paused state.
        this.previousState = null;
      } else {
        this.previousState = fromState;
      }

      this.state = nextState;
      this.stateTime = 0;
      this.transitionLock = STATE_LOCKS[nextState] || 0;
      this.accumulator = 0;

      // Clear held inputs on any state change involving non-playing screens.
      if (!isPlayingState(nextState) || !isPlayingState(fromState)) {
        this.clearKeys();
      }

      // Initialize intro timer only on fresh entry (not when resuming from PAUSED).
      if (isIntroState(nextState) && fromState !== STATES.PAUSED) {
        this.introTimer = 0;
        var targetLevel = nextState === STATES.L2_INTRO ? 1 : 0;
        this.loadLevel(targetLevel, { preserveScore: Boolean(opts.preserveScore) });
      }

      if (nextState === STATES.TITLE) {
        this.introTimer = 0;
        this.loadLevel(this.levelIndex, { preserveScore: false });
      }

      this.stateHistory.push(nextState);
      if (this.stateHistory.length > 6) {
        this.stateHistory.shift();
      }

      this.emitState();
      this.emitHud();
      return true;
    } finally {
      this._isTransitioning = false;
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

    var schemas = this.levels.SCHEMAS;
    this.shuttleWefts = (this.level.shuttleWefts || []).map(function (w) {
      return schemas.createShuttleWeft(w);
    });

    this.lapHand = schemas.createLapHand(this.level.lapHand);

    this.relays = (this.level.relays || this.level.markers || []).map(function (r, idx) {
      return schemas.createRelay(r, idx);
    });
    // Alias for renderer & legacy pickup checks.
    this.markers = this.relays;

    this.warpTangles = (this.level.warpTangles || this.level.obstacles || []).map(function (t, idx) {
      return schemas.createWarpTangle(t, idx);
    });
    // Alias for renderer & collision checks.
    this.obstacles = this.warpTangles;

    this.chuteThroughput = schemas.createChuteThroughput(
      Object.assign({}, this.level.chuteThroughput, {
        targetTotal: this.relays.length
      })
    );

    if (!opts.preserveScore) {
      this.score = 0;
    }

    this.emitHud();
  };

  Engine.prototype.selectLevel = function (index) {
    if (this.state !== STATES.TITLE) return false;
    this.loadLevel(index, { preserveScore: false });
    return true;
  };

  Engine.prototype.start = function () {
    var targetIntro = this.levelIndex === 1 ? STATES.L2_INTRO : STATES.L1_INTRO;
    if (!this.canTransition(targetIntro)) return false;
    if (this.audio) {
      this.audio.unlock();
      this.audio.playStart();
    }
    return this.transitionTo(targetIntro, { preserveScore: false });
  };

  Engine.prototype.beginActiveLevel = function () {
    var targetPlay = this.state === STATES.L1_INTRO
      ? STATES.PLAYING_L1
      : this.state === STATES.L2_INTRO
        ? STATES.PLAYING_L2
        : null;
    if (!targetPlay || !this.canTransition(targetPlay)) return false;
    if (this.audio) {
      this.audio.unlock();
      this.audio.playClick();
    }
    return this.transitionTo(targetPlay);
  };

  Engine.prototype.restart = function () {
    var targetIntro;
    if (this.state === STATES.WIN) {
      targetIntro = STATES.L1_INTRO;
    } else if (this.state === STATES.PAUSED) {
      targetIntro = (this.previousState === STATES.L2_INTRO || this.previousState === STATES.PLAYING_L2)
        ? STATES.L2_INTRO
        : STATES.L1_INTRO;
    } else {
      targetIntro = this.levelIndex === 1 ? STATES.L2_INTRO : STATES.L1_INTRO;
    }

    if (!this.canTransition(targetIntro)) return false;
    if (this.audio) {
      this.audio.unlock();
      this.audio.playStart();
    }
    return this.transitionTo(targetIntro, { preserveScore: false });
  };

  Engine.prototype.pause = function () {
    if (!this.canTransition(STATES.PAUSED)) return false;
    if (this.audio) this.audio.playPause();
    return this.transitionTo(STATES.PAUSED);
  };

  Engine.prototype.resume = function () {
    if (this.state !== STATES.PAUSED || !this.previousState) return false;
    var restoreState = this.previousState;
    if (!this.canTransition(restoreState)) return false;
    if (this.audio) this.audio.playClick();
    this.lastFrameTime = 0;
    this.accumulator = 0;
    return this.transitionTo(restoreState);
  };

  Engine.prototype.togglePause = function () {
    if (this.state === STATES.PAUSED) {
      return this.resume();
    }
    if (isPlayingState(this.state) || isIntroState(this.state)) {
      return this.pause();
    }
    return false;
  };

  Engine.prototype.goToMenu = function () {
    if (!this.canTransition(STATES.TITLE)) return false;
    if (this.audio) this.audio.playClick();
    return this.transitionTo(STATES.TITLE);
  };

  Engine.prototype.nextLevel = function () {
    if (this.state === STATES.PLAYING_L1 && this.canTransition(STATES.L2_INTRO)) {
      if (this.audio) this.audio.playLevelComplete();
      return this.transitionTo(STATES.L2_INTRO, { preserveScore: true });
    }
    if (this.state === STATES.PLAYING_L2 && this.canTransition(STATES.WIN)) {
      if (this.audio) this.audio.playLevelComplete();
      return this.transitionTo(STATES.WIN);
    }
    return false;
  };

  Engine.prototype.triggerWin = function () {
    if (!this.canTransition(STATES.WIN)) return false;
    if (this.audio) this.audio.playLevelComplete();
    return this.transitionTo(STATES.WIN);
  };

  Engine.prototype.triggerLose = function () {
    if (!this.canTransition(STATES.LOSE)) return false;
    if (this.audio) this.audio.playGameOver();
    return this.transitionTo(STATES.LOSE);
  };

  Engine.prototype.triggerGameOver = function () {
    return this.triggerLose();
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
      previousState: this.previousState,
      stateTime: this.stateTime,
      transitionLock: this.transitionLock,
      isLocked: this.isTransitionLocked(),
      lastRejectedTransition: this.lastRejectedTransition,
      stateHistory: this.stateHistory.slice(),
      introTimer: this.introTimer,
      introDuration: this.introDuration,
      introProgress: clamp(this.introTimer / this.introDuration, 0, 1),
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
      shuttleWefts: this.shuttleWefts,
      lapHand: this.lapHand,
      relays: this.relays,
      chuteThroughput: this.chuteThroughput,
      warpTangles: this.warpTangles,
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
    this.stateTime += dt;
    if (this.transitionLock > 0) {
      this.transitionLock = Math.max(0, this.transitionLock - dt);
    }

    this.player.prevX = this.player.x;
    this.player.prevY = this.player.y;

    if (isIntroState(this.state)) {
      this.introTimer = Math.min(this.introDuration, this.introTimer + dt);
      if (this.introTimer >= this.introDuration) {
        var playState = this.state === STATES.L1_INTRO ? STATES.PLAYING_L1 : STATES.PLAYING_L2;
        this.transitionTo(playState);
      }
      return;
    }

    if (!isPlayingState(this.state)) return;

    // Advance split lap-hand chronograph phase.
    if (this.lapHand && this.lapHand.running) {
      var lapsPerSecond = (this.lapHand.bpm / 60) / (this.lapHand.beatsPerLap || 4);
      var nextPhase = this.lapHand.phase + lapsPerSecond * dt;
      if (nextPhase >= 1) {
        this.lapHand.lapCount += Math.floor(nextPhase);
        nextPhase = nextPhase % 1;
      }
      this.lapHand.phase = nextPhase;
      this.lapHand.splitPhase = (nextPhase + this.lapHand.splitOffset) % 1;
    }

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
        m.synced = true;
        m.lastSyncedAt = this.time;
        this.score += m.value;

        if (m.chute === 'B') {
          this.chuteThroughput.chuteB += 1;
        } else {
          this.chuteThroughput.chuteA += 1;
        }
        this.chuteThroughput.total = this.chuteThroughput.chuteA + this.chuteThroughput.chuteB;
        this.chuteThroughput.balanceDelta = this.chuteThroughput.chuteA - this.chuteThroughput.chuteB;

        pickedAny = true;
        if (this.audio) this.audio.playPickup();
      }
    }

    if (pickedAny) {
      this.emitHud();
      if (this.getRemainingMarkers() === 0 && this.markers.length > 0) {
        this.nextLevel();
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
