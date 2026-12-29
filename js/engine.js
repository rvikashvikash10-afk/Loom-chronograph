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

  function resolveCircleRect(entity, rect) {
    var closestX = clamp(entity.x, rect.x, rect.x + rect.width);
    var closestY = clamp(entity.y, rect.y, rect.y + rect.height);
    var dx = entity.x - closestX;
    var dy = entity.y - closestY;
    var distSq = dx * dx + dy * dy;
    var r = entity.radius;

    if (distSq >= r * r) return false;

    var dist = Math.sqrt(distSq);
    if (dist > 0.0001) {
      var overlap = r - dist;
      entity.x += (dx / dist) * overlap;
      entity.y += (dy / dist) * overlap;
      return true;
    }

    // Center is inside the rect: push out along the shallowest axis.
    var leftPen = entity.x - rect.x;
    var rightPen = rect.x + rect.width - entity.x;
    var topPen = entity.y - rect.y;
    var bottomPen = rect.y + rect.height - entity.y;
    var minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

    if (minPen === leftPen) entity.x = rect.x - r;
    else if (minPen === rightPen) entity.x = rect.x + rect.width + r;
    else if (minPen === topPen) entity.y = rect.y - r;
    else entity.y = rect.y + rect.height + r;

    return true;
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
    this.inputBuffer = {
      text: '',
      maxLength: 10,
      locked: false,
      lockTimer: 0,
      lastCommand: '',
      lastResult: null,
      lastSubmittedAt: null,
      focus: null
    };
    this.feedback = {
      flashTimer: 0,
      flashDuration: 0.35,
      flashColor: '#dda93d',
      hitchTimer: 0,
      reason: ''
    };
    this.fx = {
      sparks: [],
      trails: [],
      beatPulses: [],
      lastBeatStep: -1,
      trailTimer: 0
    };
    this.runStats = {
      syncAttempts: 0,
      syncHits: 0
    };
    this.loseCause = '';

    this._boundLoop = this.loop.bind(this);
    this._boundKeyDown = this.handleKeyDown.bind(this);
    this._boundKeyUp = this.handleKeyUp.bind(this);
    this._boundPointerMove = this.handlePointerMove.bind(this);
    this._boundPointerDown = this.handlePointerDown.bind(this);
    this._boundResize = this.handleResize.bind(this);
    this._boundVisibilityChange = this.handleVisibilityChange.bind(this);
    this._boundBlur = this.handleBlur.bind(this);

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
      this.renderer.canvas.addEventListener('pointerdown', this._boundPointerDown);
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
      this.renderer.canvas.removeEventListener('pointerdown', this._boundPointerDown);
    }
    if (this.renderer && typeof this.renderer.destroy === 'function') {
      this.renderer.destroy();
    }
  };

  Engine.prototype.clearKeys = function () {
    this.keys = {};
  };

  Engine.prototype.handleBlur = function () {
    this.clearKeys();
    this.accumulator = 0;
    if (isPlayingState(this.state) || isIntroState(this.state)) {
      this.pause();
    }
  };

  Engine.prototype.handleVisibilityChange = function () {
    if (!root.document) return;
    if (root.document.hidden) {
      this.handleBlur();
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

  Engine.prototype.handlePointerDown = function (event) {
    if (!this.renderer) return;
    var pos = this.renderer.screenToWorld(event.clientX, event.clientY);
    this.pointer.x = pos.x;
    this.pointer.y = pos.y;
    this.pointer.active = true;
    this.focusAtWorldPoint(pos.x, pos.y);
  };

  Engine.prototype.focusAtWorldPoint = function (wx, wy) {
    // 1. Check nearby relays first (prefer unsynced relays within generous focus radius).
    var bestRelay = null;
    var bestDistSq = Infinity;
    for (var i = 0; i < this.relays.length; i += 1) {
      var r = this.relays[i];
      var hitR = (r.radius || 12) + 36;
      var dx = wx - r.x;
      var dy = wy - r.y;
      var dSq = dx * dx + dy * dy;
      if (dSq <= hitR * hitR) {
        var score = r.synced ? dSq + 10000 : dSq;
        if (score < bestDistSq) {
          bestDistSq = score;
          bestRelay = r;
        }
      }
    }

    if (bestRelay) {
      this.inputBuffer.focus = {
        type: 'relay',
        id: bestRelay.id,
        beatIndex: bestRelay.beatIndex,
        chute: bestRelay.chute,
        label: 'RELAY ' + bestRelay.beatIndex,
        x: bestRelay.x,
        y: bestRelay.y,
        radius: bestRelay.radius || 12
      };
      if (this.audio) this.audio.playClick();
      this.emitHud();
      return this.inputBuffer.focus;
    }

    // 2. Check left / right chutes (with forgiving margin).
    var chutes = this.world.chutes || {};
    var sides = [
      { key: 'left', data: chutes.left, label: 'CHUTE A' },
      { key: 'right', data: chutes.right, label: 'CHUTE B' }
    ];
    for (var s = 0; s < sides.length; s += 1) {
      var c = sides[s].data;
      if (!c) continue;
      var pad = 16;
      if (
        wx >= c.x - pad &&
        wx <= c.x + c.width + pad &&
        wy >= c.y - pad &&
        wy <= c.y + c.height + pad
      ) {
        this.inputBuffer.focus = {
          type: 'chute',
          id: c.id,
          side: sides[s].key,
          label: sides[s].label,
          x: c.x,
          y: c.y,
          width: c.width,
          height: c.height
        };
        if (this.audio) this.audio.playClick();
        this.emitHud();
        return this.inputBuffer.focus;
      }
    }

    // 3. Clicking empty linen clears focus.
    if (this.inputBuffer.focus !== null) {
      this.inputBuffer.focus = null;
      this.emitHud();
    }
    return null;
  };

  Engine.prototype.pushBufferChar = function (rawChar) {
    if (!isPlayingState(this.state)) return false;
    if (this.inputBuffer.locked) return false;
    if (typeof rawChar !== 'string' || rawChar.length !== 1) return false;
    var normalized = rawChar.toUpperCase();
    if (!/^[A-Z0-9 _-]$/.test(normalized)) return false;
    if (this.inputBuffer.text.length >= this.inputBuffer.maxLength) return false;
    this.inputBuffer.text += normalized;
    this.emitHud();
    return true;
  };

  Engine.prototype.backspaceBuffer = function () {
    if (this.inputBuffer.locked || this.inputBuffer.text.length === 0) return false;
    this.inputBuffer.text = this.inputBuffer.text.slice(0, -1);
    this.emitHud();
    return true;
  };

  Engine.prototype.clearBuffer = function () {
    if (this.inputBuffer.text.length === 0) return false;
    this.inputBuffer.text = '';
    this.emitHud();
    return true;
  };

  Engine.prototype.submitBuffer = function () {
    if (!isPlayingState(this.state)) return false;
    if (this.inputBuffer.locked) return false;
    var cmd = this.inputBuffer.text.trim();
    if (!cmd) return false;
    this.inputBuffer.lastCommand = cmd;
    this.inputBuffer.lastSubmittedAt = this.time;
    this.inputBuffer.text = '';
    this.inputBuffer.locked = true;
    this.inputBuffer.lockTimer = 0.25;
    this.inputBuffer.lastResult = this.executeCommand(cmd);
    if (this.audio) this.audio.playClick();
    this.emitHud();
    return true;
  };

  Engine.prototype.getTargetRelay = function () {
    if (this.inputBuffer.focus && this.inputBuffer.focus.type === 'relay') {
      for (var i = 0; i < this.relays.length; i += 1) {
        if (this.relays[i].id === this.inputBuffer.focus.id) {
          return this.relays[i];
        }
      }
    }
    for (var j = 0; j < this.relays.length; j += 1) {
      if (!this.relays[j].synced) return this.relays[j];
    }
    return null;
  };

  Engine.prototype.applyGentlePenalty = function (points, reason, hitchSec, flashColor) {
    var deduction = Math.max(0, points || 0);
    this.score = Math.max(0, this.score - deduction);
    this.feedback.flashTimer = this.feedback.flashDuration;
    this.feedback.flashColor = flashColor || '#dda93d';
    this.feedback.hitchTimer = Math.max(this.feedback.hitchTimer, hitchSec || 0.18);
    this.feedback.reason = reason || '';
    if (this.audio) {
      this.audio.playTone({ frequency: 240, endFrequency: 190, duration: 0.12, type: 'sine', volume: 0.08 });
    }
    this.emitHud();
  };

  Engine.prototype.spawnSyncSparks = function (x, y, color) {
    var count = 10;
    for (var i = 0; i < count; i += 1) {
      var angle = (Math.PI * 2 * i) / count + (i % 2) * 0.18;
      var speed = 75 + (i % 3) * 38;
      this.fx.sparks.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.42,
        maxLife: 0.42,
        size: 2.2 + (i % 2) * 1.1,
        color: color || '#e8c46e'
      });
    }
  };

  Engine.prototype.updateFx = function (dt) {
    var i;
    for (i = this.fx.sparks.length - 1; i >= 0; i -= 1) {
      var s = this.fx.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.94;
      s.vy *= 0.94;
      s.life -= dt;
      if (s.life <= 0) this.fx.sparks.splice(i, 1);
    }

    for (i = this.fx.trails.length - 1; i >= 0; i -= 1) {
      var t = this.fx.trails[i];
      t.life -= dt;
      if (t.life <= 0) this.fx.trails.splice(i, 1);
    }

    for (i = this.fx.beatPulses.length - 1; i >= 0; i -= 1) {
      var p = this.fx.beatPulses[i];
      p.life -= dt;
      if (p.life <= 0) this.fx.beatPulses.splice(i, 1);
    }
  };

  Engine.prototype.syncRelay = function (relay, bonus) {
    if (!relay || relay.synced) return false;
    this.runStats.syncAttempts += 1;
    this.runStats.syncHits += 1;
    relay.synced = true;
    relay.collected = true;
    relay.lastSyncedAt = this.time;
    this.score += (relay.value || 100) + (bonus || 0);

    if (relay.chute === 'B') {
      this.chuteThroughput.chuteB += 1;
    } else {
      this.chuteThroughput.chuteA += 1;
    }
    this.chuteThroughput.total = this.chuteThroughput.chuteA + this.chuteThroughput.chuteB;
    this.chuteThroughput.balanceDelta = this.chuteThroughput.chuteA - this.chuteThroughput.chuteB;

    if (Math.abs(this.chuteThroughput.balanceDelta) > (this.chuteThroughput.maxImbalance || 3)) {
      this.applyGentlePenalty(5, 'CHUTE IMBALANCE (-5)', 0.15, '#d16a52');
    }

    if (this.audio) this.audio.playPickup();
    this.spawnSyncSparks(relay.x, relay.y, relay.chute === 'B' ? '#d16a52' : '#e8c46e');
    if (this.inputBuffer.focus && this.inputBuffer.focus.type === 'relay' && this.inputBuffer.focus.id === relay.id) {
      this.inputBuffer.focus = null;
    }
    if (this.getRemainingMarkers() === 0 && this.relays.length > 0) {
      this.nextLevel();
    }
    return true;
  };

  Engine.prototype.executeCommand = function (rawCmd) {
    var cmd = String(rawCmd || '').trim().toUpperCase();

    // 1. Split lap-hand commands
    if (cmd === 'SPLIT' || cmd === 'S') {
      this.lapHand.splitLocked = !this.lapHand.splitLocked;
      if (this.lapHand.splitLocked) {
        this.lapHand.splitOffset = this.lapHand.phase;
        this.lapHand.lastSplitTime = this.time;
        return { ok: true, message: 'SPLIT LOCKED @ ' + this.lapHand.splitOffset.toFixed(2) };
      }
      return { ok: true, message: 'SPLIT RELEASED' };
    }

    if (cmd === 'RESET' || cmd === 'ZERO') {
      this.lapHand.splitOffset = 0.5;
      this.lapHand.splitLocked = false;
      return { ok: true, message: 'LAP HAND RESET' };
    }

    // 2. Staggered relay nudge / phase-lock commands
    if (cmd === 'NUDGE' || cmd === 'N+' || cmd === 'N-') {
      var nudgeRelay = this.getTargetRelay();
      if (!nudgeRelay) return { ok: false, message: 'NO RELAY TARGET' };
      var delta = cmd === 'N-' ? -0.125 : 0.125;
      nudgeRelay.phaseOffset = (nudgeRelay.phaseOffset + delta + 1) % 1;
      return {
        ok: true,
        message: 'RELAY ' + nudgeRelay.beatIndex + ' φ=' + nudgeRelay.phaseOffset.toFixed(2)
      };
    }

    if (cmd === 'SYNC' || cmd === 'LOCK' || cmd === 'BEAT') {
      var targetRelay = this.getTargetRelay();
      if (!targetRelay) return { ok: false, message: 'ALL RELAYS SYNCED' };
      var phaseDiff = Math.abs(this.lapHand.phase - targetRelay.phaseOffset);
      phaseDiff = Math.min(phaseDiff, 1 - phaseDiff);
      var window = Math.max(targetRelay.syncWindow || 0.18, 0.24);

      if (phaseDiff <= window) {
        targetRelay.phaseOffset = this.lapHand.phase;
        this.syncRelay(targetRelay, 50);
        return { ok: true, message: 'RELAY ' + targetRelay.beatIndex + ' PHASE-LOCKED' };
      }
      // Pull relay closer to master beat if outside lock window.
      this.runStats.syncAttempts += 1;
      targetRelay.phaseOffset = (targetRelay.phaseOffset + this.lapHand.phase) * 0.5 % 1;
      this.applyGentlePenalty(15, 'MISTIMED SYNC (-15)', 0.22, '#dda93d');
      return {
        ok: false,
        message: 'MISTIMED -15 · NUDGED RELAY ' + targetRelay.beatIndex
      };
    }

    // 3. Chute routing & supply balance commands
    if (cmd === 'CHUTE A' || cmd === 'A' || cmd === 'LEFT' || cmd === 'ROUTE A') {
      var relayA = this.getTargetRelay();
      if (relayA) {
        relayA.chute = 'A';
        return { ok: true, message: 'RELAY ' + relayA.beatIndex + ' -> CHUTE A' };
      }
      if (this.chuteThroughput.chuteB > 0) {
        this.chuteThroughput.chuteB -= 1;
        this.chuteThroughput.chuteA += 1;
        this.chuteThroughput.balanceDelta = this.chuteThroughput.chuteA - this.chuteThroughput.chuteB;
        return { ok: true, message: 'ROUTED 1 -> CHUTE A' };
      }
      return { ok: false, message: 'CHUTE A READY' };
    }

    if (cmd === 'CHUTE B' || cmd === 'B' || cmd === 'RIGHT' || cmd === 'ROUTE B') {
      var relayB = this.getTargetRelay();
      if (relayB) {
        relayB.chute = 'B';
        return { ok: true, message: 'RELAY ' + relayB.beatIndex + ' -> CHUTE B' };
      }
      if (this.chuteThroughput.chuteA > 0) {
        this.chuteThroughput.chuteA -= 1;
        this.chuteThroughput.chuteB += 1;
        this.chuteThroughput.balanceDelta = this.chuteThroughput.chuteA - this.chuteThroughput.chuteB;
        return { ok: true, message: 'ROUTED 1 -> CHUTE B' };
      }
      return { ok: false, message: 'CHUTE B READY' };
    }

    if (cmd === 'BALANCE' || cmd === 'BAL') {
      var tp = this.chuteThroughput;
      if (tp.balanceDelta > 0) {
        tp.chuteA -= 1;
        tp.chuteB += 1;
      } else if (tp.balanceDelta < 0) {
        tp.chuteB -= 1;
        tp.chuteA += 1;
      } else {
        return { ok: true, message: 'CHUTES BALANCED (Δ=0)' };
      }
      tp.balanceDelta = tp.chuteA - tp.chuteB;
      return { ok: true, message: 'BALANCED CHUTES (Δ=' + tp.balanceDelta + ')' };
    }

    this.applyGentlePenalty(10, 'TYPO (-10)', 0.18, '#c95c70');
    return { ok: false, message: 'TYPO -10: ' + cmd };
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
        if (this.inputBuffer) {
          this.inputBuffer.text = '';
          this.inputBuffer.locked = false;
          this.inputBuffer.lockTimer = 0;
        }
      }

      // Initialize intro timer only on fresh entry or restart (not when resuming a paused intro).
      var isResumingIntro = fromState === STATES.PAUSED && this.previousState === null;
      if (isIntroState(nextState) && !isResumingIntro) {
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

    // Cleanly reset transient FX, feedback, and input buffer on level load / rapid restart.
    this.fx.sparks = [];
    this.fx.trails = [];
    this.fx.beatPulses = [];
    this.fx.lastBeatStep = -1;
    this.fx.trailTimer = 0;
    this.feedback.flashTimer = 0;
    this.feedback.hitchTimer = 0;
    this.feedback.reason = '';
    this.inputBuffer.text = '';
    this.inputBuffer.locked = false;
    this.inputBuffer.lockTimer = 0;
    this.inputBuffer.lastResult = null;
    this.inputBuffer.focus = null;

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
    this.runStats = { syncAttempts: 0, syncHits: 0 };
    this.loseCause = '';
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

  Engine.prototype.triggerLose = function (cause) {
    if (!this.canTransition(STATES.LOSE)) return false;
    this.loseCause = cause || 'Warp thread snared';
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

  Engine.prototype.forceBeatSync = function () {
    if (!isPlayingState(this.state)) return false;
    var target = this.getTargetRelay();
    if (!target) return false;
    target.phaseOffset = this.lapHand.phase;
    return this.syncRelay(target, 25);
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
      pointer: this.pointer,
      inputBuffer: this.inputBuffer,
      feedback: this.feedback,
      fx: this.fx,
      loseCause: this.loseCause,
      winSummary: {
        beatAccuracy: this.runStats.syncAttempts > 0
          ? Math.round((this.runStats.syncHits / this.runStats.syncAttempts) * 100)
          : 100,
        balanceScore: Math.max(0, 100 - Math.abs(this.chuteThroughput.balanceDelta || 0) * 25),
        time: this.time,
        score: this.score
      }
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

    // Tick active command lock timer.
    if (this.inputBuffer && this.inputBuffer.lockTimer > 0) {
      this.inputBuffer.lockTimer = Math.max(0, this.inputBuffer.lockTimer - dt);
      if (this.inputBuffer.lockTimer === 0 && this.inputBuffer.locked) {
        this.inputBuffer.locked = false;
        this.emitHud();
      }
    }

    // Tick gentle feedback flash & brief weave hitch timers.
    var hitchScale = 1;
    if (this.feedback) {
      if (this.feedback.flashTimer > 0) {
        this.feedback.flashTimer = Math.max(0, this.feedback.flashTimer - dt);
      }
      if (this.feedback.hitchTimer > 0) {
        this.feedback.hitchTimer = Math.max(0, this.feedback.hitchTimer - dt);
        hitchScale = 0.6;
      }
    }

    // Advance split lap-hand chronograph phase.
    if (this.lapHand && this.lapHand.running) {
      var beats = this.lapHand.beatsPerLap || 4;
      var lapsPerSecond = ((this.lapHand.bpm / 60) / beats) * hitchScale;
      var nextPhase = this.lapHand.phase + lapsPerSecond * dt;
      if (nextPhase >= 1) {
        this.lapHand.lapCount += Math.floor(nextPhase);
        nextPhase = nextPhase % 1;
      }
      this.lapHand.phase = nextPhase;
      this.lapHand.splitPhase = (nextPhase + this.lapHand.splitOffset) % 1;

      var beatStep = Math.floor(nextPhase * beats);
      if (beatStep !== this.fx.lastBeatStep) {
        this.fx.lastBeatStep = beatStep;
        if (this.audio && typeof this.audio.playMetronome === 'function') {
          this.audio.playMetronome(beatStep === 0);
        }
        this.fx.beatPulses.push({
          x: this.world.width * 0.5,
          y: 36,
          life: 0.55,
          maxLife: 0.55
        });
      }
    }

    this.updateFx(dt);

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

    this.player.vx = moveX * this.player.speed * hitchScale;
    this.player.vy = moveY * this.player.speed * hitchScale;

    if (moveX !== 0 || moveY !== 0) {
      this.fx.trailTimer += dt;
      if (this.fx.trailTimer >= 0.03) {
        this.fx.trailTimer = 0;
        this.fx.trails.push({
          x: this.player.x,
          y: this.player.y,
          life: 0.36,
          maxLife: 0.36
        });
      }
    }

    // Tick warp tangle cooldowns and patrol movement across split lanes.
    for (var wt = 0; wt < this.warpTangles.length; wt += 1) {
      var tangle = this.warpTangles[wt];
      if (tangle.cooldown > 0) {
        tangle.cooldown = Math.max(0, tangle.cooldown - dt);
      }
      if (tangle.vx) {
        tangle.x += tangle.vx * dt;
        if (tangle.x <= tangle.minX) {
          tangle.x = tangle.minX;
          tangle.vx = Math.abs(tangle.vx);
        } else if (tangle.x + tangle.width >= tangle.maxX) {
          tangle.x = tangle.maxX - tangle.width;
          tangle.vx = -Math.abs(tangle.vx);
        }
      }
      if (tangle.vy) {
        tangle.y += tangle.vy * dt;
        if (tangle.y <= tangle.minY) {
          tangle.y = tangle.minY;
          tangle.vy = Math.abs(tangle.vy);
        } else if (tangle.y + tangle.height >= tangle.maxY) {
          tangle.y = tangle.maxY - tangle.height;
          tangle.vy = -Math.abs(tangle.vy);
        }
      }
    }

    var minX = WALL_PADDING + this.player.radius;
    var maxX = this.world.width - WALL_PADDING - this.player.radius;
    var minY = WALL_PADDING + this.player.radius;
    var maxY = this.world.height - WALL_PADDING - this.player.radius;

    // Swept sub-stepping prevents tunneling through thin tangled warp threads or relays.
    var totalDx = this.player.vx * dt;
    var totalDy = this.player.vy * dt;
    var travel = Math.hypot(totalDx, totalDy);
    var maxStep = Math.max(4, this.player.radius * 0.45);
    var substeps = Math.max(1, Math.ceil(travel / maxStep));
    var stepDx = totalDx / substeps;
    var stepDy = totalDy / substeps;

    for (var step = 0; step < substeps; step += 1) {
      this.player.x = clamp(this.player.x + stepDx, minX, maxX);
      this.player.y = clamp(this.player.y + stepDy, minY, maxY);

      this.resolveTangleCollisions();
      this.resolveChuteGateCollisions();
      this.resolveWeftCollisions();
      this.checkMarkerPickups();

      if (!isPlayingState(this.state)) break;
    }
  };

  Engine.prototype.resolveTangleCollisions = function () {
    for (var i = 0; i < this.warpTangles.length; i += 1) {
      var tangle = this.warpTangles[i];
      if (!tangle.active) continue;
      if (resolveCircleRect(this.player, tangle)) {
        if (tangle.cooldown <= 0) {
          tangle.snareCount += 1;
          tangle.cooldown = 0.35;
          if (this.audio && typeof this.audio.playTangleBuzz === 'function') {
            this.audio.playTangleBuzz();
          }
          if (tangle.snareCount >= 5) {
            this.triggerLose('Tangled warp snare limit exceeded (' + tangle.id + ')');
          }
        }
      }
    }
  };

  Engine.prototype.resolveChuteGateCollisions = function () {
    var chutes = this.world.chutes || {};
    var gates = [chutes.left, chutes.right];
    for (var i = 0; i < gates.length; i += 1) {
      var gate = gates[i];
      if (!gate) continue;
      // Top and bottom brass chute gate caps act as solid bumpers.
      resolveCircleRect(this.player, { x: gate.x, y: gate.y, width: gate.width, height: 6 });
      resolveCircleRect(this.player, { x: gate.x, y: gate.y + gate.height - 6, width: gate.width, height: 6 });
    }
  };

  Engine.prototype.resolveWeftCollisions = function () {
    for (var i = 0; i < this.shuttleWefts.length; i += 1) {
      var w = this.shuttleWefts[i];
      if (!w.active) continue;
      var weftRect = {
        x: w.x - (w.length || 48) * 0.5,
        y: w.y - 6,
        width: w.length || 48,
        height: 12
      };
      resolveCircleRect(this.player, weftRect);
    }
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
        this.syncRelay(m, 0);
        pickedAny = true;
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
