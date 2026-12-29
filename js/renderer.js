/**
 * renderer.js — Full-viewport Canvas 2D renderer (Phase 2)
 * Provides crisp devicePixelRatio scaling, centered room/aspect framing,
 * ResizeObserver + DPR change handling, and smooth interpolated drawing.
 */
(function (root) {
  'use strict';

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function Renderer(canvas, world) {
    if (!canvas) {
      throw new Error('Renderer requires a valid <canvas> element.');
    }

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.world = world || { width: 960, height: 540, gridSize: 40 };

    // Viewport metrics in CSS pixels and backing buffer pixels.
    this.viewport = {
      cssWidth: this.world.width,
      cssHeight: this.world.height,
      backingWidth: this.world.width,
      backingHeight: this.world.height,
      dpr: 1
    };

    // Centered aspect-preserving frame rect in CSS pixels.
    this.frame = {
      x: 0,
      y: 0,
      width: this.world.width,
      height: this.world.height,
      scale: 1
    };

    this._resizeObserver = null;
    this._dprMediaQuery = null;
    this._boundHandleResize = this.resize.bind(this);
    this._boundDprChange = this.handleDprChange.bind(this);

    this.resize();
    this.watchViewport();
  }

  Renderer.prototype.watchViewport = function () {
    if (typeof root.ResizeObserver === 'function') {
      this._resizeObserver = new root.ResizeObserver(this._boundHandleResize);
      this._resizeObserver.observe(this.canvas.parentElement || this.canvas);
    }
    this.watchDprChange();
  };

  Renderer.prototype.watchDprChange = function () {
    if (typeof root.matchMedia !== 'function') return;

    if (this._dprMediaQuery) {
      if (typeof this._dprMediaQuery.removeEventListener === 'function') {
        this._dprMediaQuery.removeEventListener('change', this._boundDprChange);
      } else if (typeof this._dprMediaQuery.removeListener === 'function') {
        this._dprMediaQuery.removeListener(this._boundDprChange);
      }
    }

    var dpr = root.devicePixelRatio || 1;
    this._dprMediaQuery = root.matchMedia('(resolution: ' + dpr + 'dppx)');
    if (typeof this._dprMediaQuery.addEventListener === 'function') {
      this._dprMediaQuery.addEventListener('change', this._boundDprChange);
    } else if (typeof this._dprMediaQuery.addListener === 'function') {
      this._dprMediaQuery.addListener(this._boundDprChange);
    }
  };

  Renderer.prototype.handleDprChange = function () {
    this.resize();
    this.watchDprChange();
  };

  Renderer.prototype.destroy = function () {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._dprMediaQuery) {
      if (typeof this._dprMediaQuery.removeEventListener === 'function') {
        this._dprMediaQuery.removeEventListener('change', this._boundDprChange);
      } else if (typeof this._dprMediaQuery.removeListener === 'function') {
        this._dprMediaQuery.removeListener(this._boundDprChange);
      }
      this._dprMediaQuery = null;
    }
  };

  Renderer.prototype.computeInsets = function (cssWidth, cssHeight) {
    // Keep balanced breathing room around the centered room frame and clear the floating HUD.
    var compact = cssWidth < 720 || cssHeight < 520;
    return {
      top: compact ? 64 : 68,
      bottom: compact ? 38 : 48,
      left: compact ? 14 : 28,
      right: compact ? 14 : 28
    };
  };

  Renderer.prototype.resize = function () {
    var parent = this.canvas.parentElement;
    var rect = parent ? parent.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    var cssWidth = Math.max(1, Math.round(rect.width || root.innerWidth || this.world.width));
    var cssHeight = Math.max(1, Math.round(rect.height || root.innerHeight || this.world.height));
    var dpr = Math.max(1, Math.min(root.devicePixelRatio || 1, 3));

    var backingWidth = Math.max(1, Math.round(cssWidth * dpr));
    var backingHeight = Math.max(1, Math.round(cssHeight * dpr));

    if (this.canvas.width !== backingWidth || this.canvas.height !== backingHeight) {
      this.canvas.width = backingWidth;
      this.canvas.height = backingHeight;
    }

    this.viewport.cssWidth = cssWidth;
    this.viewport.cssHeight = cssHeight;
    this.viewport.backingWidth = backingWidth;
    this.viewport.backingHeight = backingHeight;
    this.viewport.dpr = dpr;

    // Centered aspect-preserving room framing inside safe viewport area.
    var insets = this.computeInsets(cssWidth, cssHeight);
    var availW = Math.max(120, cssWidth - insets.left - insets.right);
    var availH = Math.max(120, cssHeight - insets.top - insets.bottom);
    var scale = Math.min(availW / this.world.width, availH / this.world.height);

    var frameW = this.world.width * scale;
    var frameH = this.world.height * scale;
    var frameX = insets.left + (availW - frameW) * 0.5;
    var frameY = insets.top + (availH - frameH) * 0.5;

    this.frame.x = frameX;
    this.frame.y = frameY;
    this.frame.width = frameW;
    this.frame.height = frameH;
    this.frame.scale = scale;
  };

  Renderer.prototype.screenToWorld = function (clientX, clientY) {
    var rect = this.canvas.getBoundingClientRect();
    var localX = clientX - rect.left;
    var localY = clientY - rect.top;
    return {
      x: (localX - this.frame.x) / (this.frame.scale || 1),
      y: (localY - this.frame.y) / (this.frame.scale || 1)
    };
  };

  Renderer.prototype.worldToScreen = function (worldX, worldY) {
    return {
      x: this.frame.x + worldX * this.frame.scale,
      y: this.frame.y + worldY * this.frame.scale
    };
  };

  Renderer.prototype.render = function (snapshot) {
    var ctx = this.ctx;
    var vp = this.viewport;
    var frame = this.frame;
    var dpr = vp.dpr;
    var w = this.world.width;
    var h = this.world.height;
    var alpha = typeof snapshot.alpha === 'number' ? snapshot.alpha : 1;

    var theme = (snapshot.level && snapshot.level.theme) || {
      bgTop: '#0d1526',
      bgBottom: '#0a101d',
      grid: 'rgba(148, 163, 184, 0.08)',
      accent: '#38bdf8',
      player: '#e0f2fe',
      marker: '#34d399'
    };

    // Pass 1: Full-viewport ambient backdrop in crisp DPR-scaled CSS coordinates.
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawViewportBackdrop(ctx, vp.cssWidth, vp.cssHeight, frame, theme);
    this.drawFrameShell(ctx, frame, theme);
    ctx.restore();

    // Pass 2: Clipped centered logical room in world coordinates (world -> frame -> DPR).
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.pathRoundedRect(ctx, frame.x, frame.y, frame.width, frame.height, 12);
    ctx.clip();

    ctx.setTransform(
      dpr * frame.scale,
      0,
      0,
      dpr * frame.scale,
      dpr * frame.x,
      dpr * frame.y
    );

    this.drawBackground(ctx, w, h, theme);
    this.drawGrid(ctx, w, h, this.world.gridSize, theme.grid);
    this.drawBounds(ctx, w, h, theme.accent);

    if (snapshot.obstacles) {
      this.drawObstacles(ctx, snapshot.obstacles, theme);
    }

    if (snapshot.markers) {
      this.drawMarkers(ctx, snapshot.markers, snapshot.time, theme);
    }

    if (snapshot.player) {
      var renderPlayer = {
        x: typeof snapshot.player.prevX === 'number'
          ? lerp(snapshot.player.prevX, snapshot.player.x, alpha)
          : snapshot.player.x,
        y: typeof snapshot.player.prevY === 'number'
          ? lerp(snapshot.player.prevY, snapshot.player.y, alpha)
          : snapshot.player.y,
        vx: snapshot.player.vx,
        vy: snapshot.player.vy,
        radius: snapshot.player.radius
      };
      this.drawPlayer(ctx, renderPlayer, theme);
    }

    ctx.restore();

    // Pass 3: Crisp outer frame stroke & corner brackets on top of clipped content.
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawFrameBorder(ctx, frame, theme);
    if (snapshot.debug) {
      this.drawDebugOverlay(ctx, snapshot);
    }
    ctx.restore();
  };

  Renderer.prototype.pathRoundedRect = function (ctx, x, y, w, h, r) {
    var radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  };

  Renderer.prototype.drawViewportBackdrop = function (ctx, vw, vh, frame, theme) {
    var cx = frame.x + frame.width * 0.5;
    var cy = frame.y + frame.height * 0.5;
    var outerR = Math.max(vw, vh) * 0.72;

    var bg = ctx.createRadialGradient(cx, cy, Math.min(frame.width, frame.height) * 0.25, cx, cy, outerR);
    bg.addColorStop(0, '#121d33');
    bg.addColorStop(0.65, '#090e1a');
    bg.addColorStop(1, '#050810');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, vw, vh);

    // Subtle ambient alignment crosshairs behind the centered frame.
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(cx) + 0.5, 0);
    ctx.lineTo(Math.round(cx) + 0.5, vh);
    ctx.moveTo(0, Math.round(cy) + 0.5);
    ctx.lineTo(vw, Math.round(cy) + 0.5);
    ctx.stroke();

    // Very soft accent wash radiating from behind the room frame.
    var wash = ctx.createRadialGradient(cx, cy, frame.height * 0.2, cx, cy, frame.width * 0.7);
    wash.addColorStop(0, theme.accent);
    wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, vw, vh);
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawFrameShell = function (ctx, frame) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = '#090f1d';
    this.pathRoundedRect(ctx, frame.x, frame.y, frame.width, frame.height, 12);
    ctx.fill();
    ctx.restore();
  };

  Renderer.prototype.drawFrameBorder = function (ctx, frame, theme) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    this.pathRoundedRect(ctx, frame.x + 0.5, frame.y + 0.5, frame.width - 1, frame.height - 1, 12);
    ctx.stroke();

    // Subtle crisp corner frame ticks aligned to the outer room edge.
    var tick = Math.min(20, frame.width * 0.06, frame.height * 0.08);
    var pad = -5;
    var x0 = frame.x - pad;
    var y0 = frame.y - pad;
    var x1 = frame.x + frame.width + pad;
    var y1 = frame.y + frame.height + pad;

    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x0, y0 + tick);
    ctx.lineTo(x0, y0);
    ctx.lineTo(x0 + tick, y0);
    // Top-right
    ctx.moveTo(x1 - tick, y0);
    ctx.lineTo(x1, y0);
    ctx.lineTo(x1, y0 + tick);
    // Bottom-left
    ctx.moveTo(x0, y1 - tick);
    ctx.lineTo(x0, y1);
    ctx.lineTo(x0 + tick, y1);
    // Bottom-right
    ctx.moveTo(x1 - tick, y1);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x1, y1 - tick);
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  Renderer.prototype.drawBackground = function (ctx, w, h, theme) {
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, theme.bgTop);
    grad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    var glow = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, w * 0.55);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  };

  Renderer.prototype.drawGrid = function (ctx, w, h, size, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (var x = size; x < w; x += size) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }

    for (var y = size; y < h; y += size) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }

    ctx.stroke();

    // Subtle center guides for verifying balanced room centering.
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 16);
    ctx.lineTo(w * 0.5, h - 16);
    ctx.moveTo(16, h * 0.5);
    ctx.lineTo(w - 16, h * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  Renderer.prototype.drawBounds = function (ctx, w, h, accent) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    var len = 16;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(12, 12 + len);
    ctx.lineTo(12, 12);
    ctx.lineTo(12 + len, 12);

    ctx.moveTo(w - 12 - len, 12);
    ctx.lineTo(w - 12, 12);
    ctx.lineTo(w - 12, 12 + len);

    ctx.moveTo(12, h - 12 - len);
    ctx.lineTo(12, h - 12);
    ctx.lineTo(12 + len, h - 12);

    ctx.moveTo(w - 12 - len, h - 12);
    ctx.lineTo(w - 12, h - 12);
    ctx.lineTo(w - 12, h - 12 - len);
    ctx.stroke();
  };

  Renderer.prototype.drawObstacles = function (ctx, obstacles, theme) {
    for (var i = 0; i < obstacles.length; i += 1) {
      var obs = obstacles[i];
      ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.fillRect(obs.x, obs.y, obs.width, obs.height);

      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2;
      ctx.strokeRect(obs.x + 1, obs.y + 1, obs.width - 2, obs.height - 2);
      ctx.globalAlpha = 1;
    }
  };

  Renderer.prototype.drawMarkers = function (ctx, markers, time, theme) {
    for (var i = 0; i < markers.length; i += 1) {
      var m = markers[i];
      if (m.collected) continue;

      var pulse = 1 + Math.sin(time * 4 + i * 1.1) * 0.14;
      var outerR = m.radius * 1.65 * pulse;

      ctx.save();
      ctx.translate(m.x, m.y);

      ctx.strokeStyle = theme.marker;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = theme.marker;
      ctx.beginPath();
      ctx.moveTo(0, -m.radius);
      ctx.lineTo(m.radius, 0);
      ctx.lineTo(0, m.radius);
      ctx.lineTo(-m.radius, 0);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  };

  Renderer.prototype.drawPlayer = function (ctx, player, theme) {
    ctx.save();
    ctx.translate(player.x, player.y);

    var halo = ctx.createRadialGradient(0, 0, 2, 0, 0, player.radius * 2.2);
    halo.addColorStop(0, 'rgba(56, 189, 248, 0.32)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius * 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = theme.player;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius * 0.48, 0, Math.PI * 2);
    ctx.fill();

    if (player.vx !== 0 || player.vy !== 0) {
      var len = Math.hypot(player.vx, player.vy) || 1;
      var nx = player.vx / len;
      var ny = player.vy / len;
      ctx.fillStyle = '#06131f';
      ctx.beginPath();
      ctx.arc(nx * (player.radius * 0.62), ny * (player.radius * 0.62), 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  Renderer.prototype.drawDebugOverlay = function (ctx, snapshot) {
    var vp = this.viewport;
    var frame = this.frame;
    var timing = snapshot.timing || {};

    var lines = [
      'STATE    : ' + snapshot.state.toUpperCase(),
      'FPS      : ' + snapshot.fps.toFixed(0),
      'RAW DT   : ' + ((timing.rawDt || 0) * 1000).toFixed(2) + ' ms' + (timing.clamped ? ' [CLAMPED]' : ''),
      'FIXED DT : ' + ((timing.fixedDt || 0) * 1000).toFixed(2) + ' ms  steps=' + (timing.steps || 0) + '  α=' + (timing.alpha || 0).toFixed(2),
      'DPR      : ' + vp.dpr.toFixed(2) + 'x',
      'VIEWPORT : ' + vp.cssWidth + '×' + vp.cssHeight + ' css (' + vp.backingWidth + '×' + vp.backingHeight + ' px)',
      'FRAME    : ' + Math.round(frame.width) + '×' + Math.round(frame.height) + ' @ (' + Math.round(frame.x) + ',' + Math.round(frame.y) + ') scale=' + frame.scale.toFixed(2),
      'WORLD    : ' + this.world.width + '×' + this.world.height + '  player=(' + Math.round(snapshot.player.x) + ',' + Math.round(snapshot.player.y) + ')',
      'POINTER  : (' + Math.round(snapshot.pointer.x) + ',' + Math.round(snapshot.pointer.y) + ')  markers=' + snapshot.remainingMarkers + '/' + snapshot.markers.length
    ];

    var x = Math.round(frame.x + 14);
    var y = Math.round(frame.y + 14);
    var lineHeight = 16;
    var boxW = Math.min(340, Math.max(220, frame.width - 28));
    var boxH = lines.length * lineHeight + 16;

    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.lineWidth = 1;
    this.pathRoundedRect(ctx, x, y, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.textBaseline = 'top';
    for (var i = 0; i < lines.length; i += 1) {
      ctx.fillText(lines[i], x + 10, y + 8 + i * lineHeight);
    }
    ctx.restore();
  };

  root.Game = root.Game || {};
  root.Game.Renderer = Renderer;
})(window);
