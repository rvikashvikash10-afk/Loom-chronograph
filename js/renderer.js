/**
 * renderer.js — Tapestry Loft Canvas 2D renderer (Phase 3)
 * Warm walnut timber loft, procedural woven linen texture, subtle warp/weft grid,
 * distinct indigo/madder left & right chutes, brass relay beat rings, and tangled
 * warp hazards — built atop Phase 2's full-viewport DPR-scaled centered loom frame.
 */
(function (root) {
  'use strict';

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Deterministic pseudo-random helper so procedural fibers never flicker.
  function seededRandom(seed) {
    var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function createFallbackPalette() {
    return {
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
  }

  function Renderer(canvas, world) {
    if (!canvas) {
      throw new Error('Renderer requires a valid <canvas> element.');
    }

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.world = world || {
      width: 960,
      height: 540,
      gridSize: 40,
      chutes: {
        left: { id: 'left', label: 'LEFT CHUTE', x: 14, y: 54, width: 64, height: 432 },
        right: { id: 'right', label: 'RIGHT CHUTE', x: 882, y: 54, width: 64, height: 432 }
      }
    };

    this.palette = (root.Game && root.Game.Levels && root.Game.Levels.PALETTE)
      ? root.Game.Levels.PALETTE
      : createFallbackPalette();

    this.viewport = {
      cssWidth: this.world.width,
      cssHeight: this.world.height,
      backingWidth: this.world.width,
      backingHeight: this.world.height,
      dpr: 1
    };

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

    this._linenPattern = null;
    this._woodPattern = null;
    this.buildProceduralTextures();

    this.resize();
    this.watchViewport();
  }

  Renderer.prototype.buildProceduralTextures = function () {
    if (typeof root.document === 'undefined' || typeof root.document.createElement !== 'function') {
      return;
    }

    // 1. Subtle woven linen crosshatch tile (64x64)
    var linenCanvas = root.document.createElement('canvas');
    linenCanvas.width = 64;
    linenCanvas.height = 64;
    var lctx = linenCanvas.getContext('2d');
    if (lctx) {
      for (var x = 0; x < 64; x += 4) {
        lctx.fillStyle = x % 8 === 0 ? 'rgba(92, 62, 38, 0.032)' : 'rgba(255, 250, 238, 0.05)';
        lctx.fillRect(x, 0, 1.5, 64);
      }
      for (var y = 0; y < 64; y += 4) {
        lctx.fillStyle = y % 8 === 0 ? 'rgba(116, 80, 48, 0.028)' : 'rgba(255, 250, 238, 0.042)';
        lctx.fillRect(0, y, 64, 1.5);
      }
      // Subtle organic fiber slubs
      for (var i = 0; i < 42; i += 1) {
        var sx = Math.floor(seededRandom(i * 3.1) * 64);
        var sy = Math.floor(seededRandom(i * 7.7) * 64);
        var horiz = seededRandom(i * 11.3) > 0.5;
        lctx.fillStyle = seededRandom(i * 5.9) > 0.5 ? 'rgba(112, 79, 48, 0.045)' : 'rgba(255, 251, 240, 0.08)';
        if (horiz) {
          lctx.fillRect(sx, sy, 3 + Math.floor(seededRandom(i) * 5), 1);
        } else {
          lctx.fillRect(sx, sy, 1, 3 + Math.floor(seededRandom(i) * 5));
        }
      }
      this._linenPattern = this.ctx.createPattern(linenCanvas, 'repeat');
    }

    // 2. Warm walnut timber grain tile (128x128)
    var woodCanvas = root.document.createElement('canvas');
    woodCanvas.width = 128;
    woodCanvas.height = 128;
    var wctx = woodCanvas.getContext('2d');
    if (wctx) {
      for (var wy = 0; wy < 128; wy += 3) {
        var alpha = 0.025 + seededRandom(wy * 1.9) * 0.035;
        wctx.fillStyle = wy % 6 === 0
          ? 'rgba(14, 8, 4, ' + alpha.toFixed(3) + ')'
          : 'rgba(186, 134, 86, ' + (alpha * 0.7).toFixed(3) + ')';
        wctx.fillRect(0, wy, 128, 1.5);
      }
      // Subtle plank seam
      wctx.fillStyle = 'rgba(10, 5, 2, 0.2)';
      wctx.fillRect(0, 63, 128, 1);
      wctx.fillStyle = 'rgba(220, 172, 118, 0.045)';
      wctx.fillRect(0, 64, 128, 1);
      this._woodPattern = this.ctx.createPattern(woodCanvas, 'repeat');
    }
  };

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
    var compact = cssWidth < 720 || cssHeight < 520;
    return {
      top: compact ? 68 : 78,
      bottom: compact ? 42 : 54,
      left: compact ? 18 : 38,
      right: compact ? 18 : 38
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
    var theme = (snapshot.level && snapshot.level.theme) || {};
    var pal = this.palette;

    // Pass 1: Warm timber loft backdrop + carved wooden loom frame shell.
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawLoftBackdrop(ctx, vp.cssWidth, vp.cssHeight, frame, theme, pal);
    this.drawTimberLoomFrame(ctx, frame, theme, pal);
    ctx.restore();

    // Pass 2: Clipped woven linen playfield inside the loom frame.
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.pathRoundedRect(ctx, frame.x, frame.y, frame.width, frame.height, 6);
    ctx.clip();

    ctx.setTransform(
      dpr * frame.scale,
      0,
      0,
      dpr * frame.scale,
      dpr * frame.x,
      dpr * frame.y
    );

    this.drawLinenBed(ctx, w, h, theme, pal);
    this.drawWarpWeftGrid(ctx, w, h, this.world.gridSize, pal);
    this.drawChutes(ctx, snapshot.time, pal);
    this.drawInnerLoomRails(ctx, w, h, pal);

    if (snapshot.obstacles) {
      this.drawTangledWarpHazards(ctx, snapshot.obstacles, snapshot.time, pal);
      if (snapshot.player) {
        this.drawTangleProximityIndicators(ctx, snapshot.player, snapshot.obstacles, snapshot.time, pal);
      }
    }

    if (snapshot.fx && snapshot.fx.trails) {
      this.drawShuttleTrails(ctx, snapshot.fx.trails, pal);
    }

    if (snapshot.level && snapshot.level.guides) {
      this.drawGuidedCues(ctx, snapshot.level.guides, pal);
    }

    if (snapshot.markers) {
      this.drawRelayBeatRings(ctx, snapshot.markers, snapshot.time, pal);
    }

    if (snapshot.fx && snapshot.fx.sparks) {
      this.drawSyncSparks(ctx, snapshot.fx.sparks);
    }

    if (snapshot.inputBuffer && snapshot.inputBuffer.focus) {
      this.drawFocusHighlight(ctx, snapshot.inputBuffer.focus, snapshot.time, pal);
    }

    if (snapshot.fx && snapshot.fx.beatPulses) {
      this.drawMasterBeatPulses(ctx, snapshot.fx.beatPulses, pal);
    }

    if (snapshot.chuteThroughput) {
      this.drawChuteBalanceArrows(ctx, snapshot.chuteThroughput, pal);
    }

    if (snapshot.lapHand) {
      this.drawLapHandDial(ctx, snapshot.lapHand, pal);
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
      this.drawShuttle(ctx, renderPlayer, pal);
    }

    // Soft inner recessed shadow cast by the timber loom rails onto the linen edge.
    this.drawLinenEdgeShadow(ctx, w, h);

    // Gentle beat flash feedback on typos, mistimed syncs, or chute imbalance.
    if (snapshot.feedback && snapshot.feedback.flashTimer > 0) {
      var ratio = snapshot.feedback.flashTimer / (snapshot.feedback.flashDuration || 0.35);
      ctx.save();
      ctx.fillStyle = snapshot.feedback.flashColor || '#dda93d';
      ctx.globalAlpha = ratio * 0.18;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    ctx.restore();

    // Pass 3: Outer brass corner clasps + optional F3 debug readout.
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawFrameTrim(ctx, frame, pal);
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

  Renderer.prototype.drawLoftBackdrop = function (ctx, vw, vh, frame, theme, pal) {
    var cx = frame.x + frame.width * 0.5;
    var cy = frame.y + frame.height * 0.45;
    var outerR = Math.max(vw, vh) * 0.78;

    var bg = ctx.createRadialGradient(
      cx,
      cy,
      Math.min(frame.width, frame.height) * 0.18,
      cx,
      cy,
      outerR
    );
    bg.addColorStop(0, theme.loftMid || pal.loft.mid);
    bg.addColorStop(0.62, '#1f150f');
    bg.addColorStop(1, theme.loftDeep || pal.loft.deep);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, vw, vh);

    if (this._woodPattern) {
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = this._woodPattern;
      ctx.fillRect(0, 0, vw, vh);
      ctx.restore();
    }

    // Subtle overhead warm loft lamp pool illuminating the loom.
    var lamp = ctx.createRadialGradient(cx, cy - frame.height * 0.1, 20, cx, cy, Math.max(frame.width, frame.height) * 0.85);
    lamp.addColorStop(0, pal.loft.lamp);
    lamp.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = lamp;
    ctx.fillRect(0, 0, vw, vh);
  };

  Renderer.prototype.drawTimberLoomFrame = function (ctx, frame, theme, pal) {
    var bevel = Math.max(9, Math.min(18, frame.width * 0.017));
    var fx = frame.x - bevel;
    var fy = frame.y - bevel;
    var fw = frame.width + bevel * 2;
    var fh = frame.height + bevel * 2;

    ctx.save();
    // Ambient cast shadow under loom table.
    ctx.shadowColor = 'rgba(8, 4, 2, 0.72)';
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 18;

    var timberGrad = ctx.createLinearGradient(fx, fy, fx, fy + fh);
    timberGrad.addColorStop(0, theme.timberLight || pal.timber.light);
    timberGrad.addColorStop(0.16, theme.timberMid || pal.timber.mid);
    timberGrad.addColorStop(0.84, theme.timberMid || pal.timber.mid);
    timberGrad.addColorStop(1, theme.timberDark || pal.timber.dark);

    ctx.fillStyle = timberGrad;
    this.pathRoundedRect(ctx, fx, fy, fw, fh, 12);
    ctx.fill();
    ctx.restore();

    if (this._woodPattern) {
      ctx.save();
      this.pathRoundedRect(ctx, fx, fy, fw, fh, 12);
      ctx.clip();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = this._woodPattern;
      ctx.fillRect(fx, fy, fw, fh);
      ctx.restore();
    }

    // Top warp beam & bottom cloth beam pegs extending gently from left/right ends.
    var pegW = Math.max(6, bevel * 0.52);
    var pegH = Math.max(10, bevel * 0.72);
    var pegYs = [frame.y + 18, frame.y + frame.height - 18 - pegH];
    for (var i = 0; i < pegYs.length; i += 1) {
      var py = pegYs[i];
      ctx.fillStyle = pal.timber.dark;
      ctx.fillRect(fx - pegW + 1, py, pegW, pegH);
      ctx.fillRect(fx + fw - 1, py, pegW, pegH);

      ctx.fillStyle = pal.brass.mid;
      ctx.fillRect(fx - pegW + 1, py + 2, 2, pegH - 4);
      ctx.fillRect(fx + fw + pegW - 3, py + 2, 2, pegH - 4);
    }

    // Subtle top bevel highlight & dark inner rabbet around linen opening.
    ctx.strokeStyle = 'rgba(244, 214, 168, 0.24)';
    ctx.lineWidth = 1;
    this.pathRoundedRect(ctx, fx + 0.5, fy + 0.5, fw - 1, fh - 1, 12);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(18, 10, 5, 0.78)';
    ctx.lineWidth = 2;
    this.pathRoundedRect(ctx, frame.x - 1, frame.y - 1, frame.width + 2, frame.height + 2, 7);
    ctx.stroke();
  };

  Renderer.prototype.drawFrameTrim = function (ctx, frame, pal) {
    var bevel = Math.max(9, Math.min(18, frame.width * 0.017));
    var x0 = frame.x - bevel + 2;
    var y0 = frame.y - bevel + 2;
    var x1 = frame.x + frame.width + bevel - 2;
    var y1 = frame.y + frame.height + bevel - 2;
    var arm = Math.max(16, Math.min(28, frame.width * 0.032));
    var thick = Math.max(4, bevel * 0.34);

    // Four antique brass corner clasps with rivets.
    ctx.save();
    ctx.fillStyle = pal.brass.mid;
    ctx.strokeStyle = pal.brass.dark;
    ctx.lineWidth = 1;

    var corners = [
      { x: x0, y: y0, dx: 1, dy: 1 },
      { x: x1, y: y0, dx: -1, dy: 1 },
      { x: x0, y: y1, dx: 1, dy: -1 },
      { x: x1, y: y1, dx: -1, dy: -1 }
    ];

    for (var i = 0; i < corners.length; i += 1) {
      var c = corners[i];
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(c.x + c.dx * arm, c.y);
      ctx.lineTo(c.x + c.dx * arm, c.y + c.dy * thick);
      ctx.lineTo(c.x + c.dx * thick, c.y + c.dy * thick);
      ctx.lineTo(c.x + c.dx * thick, c.y + c.dy * arm);
      ctx.lineTo(c.x, c.y + c.dy * arm);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Corner brass rivet dot.
      ctx.fillStyle = pal.brass.cream;
      ctx.beginPath();
      ctx.arc(c.x + c.dx * (thick * 0.72), c.y + c.dy * (thick * 0.72), 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.brass.mid;
    }

    ctx.restore();
  };

  Renderer.prototype.drawLinenBed = function (ctx, w, h, theme, pal) {
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, theme.linenLight || pal.linen.light);
    grad.addColorStop(0.5, theme.linenMid || pal.linen.mid);
    grad.addColorStop(1, theme.linenShade || pal.linen.shade);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (this._linenPattern) {
      ctx.fillStyle = this._linenPattern;
      ctx.fillRect(0, 0, w, h);
    }

    // Gentle sunlit center sheen on the woven linen.
    var sheen = ctx.createRadialGradient(w * 0.5, h * 0.42, 30, w * 0.5, h * 0.5, w * 0.58);
    sheen.addColorStop(0, 'rgba(255, 251, 240, 0.36)');
    sheen.addColorStop(1, 'rgba(130, 96, 58, 0.1)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);
  };

  Renderer.prototype.drawWarpWeftGrid = function (ctx, w, h, size, pal) {
    var step = size || 40;
    var subStep = step * 0.5;

    // Fine intermediate warp (vertical) and weft (horizontal) threads.
    ctx.strokeStyle = pal.linen.warp;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = subStep; x < w; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }
    ctx.stroke();

    ctx.strokeStyle = pal.linen.weft;
    ctx.beginPath();
    for (var y = subStep; y < h; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();

    // Primary warp & weft guide lines.
    ctx.strokeStyle = pal.linen.warpMajor;
    ctx.beginPath();
    for (var mx = step; mx < w; mx += step) {
      ctx.moveTo(mx + 0.5, 0);
      ctx.lineTo(mx + 0.5, h);
    }
    ctx.stroke();

    ctx.strokeStyle = pal.linen.weftMajor;
    ctx.beginPath();
    for (var my = step; my < h; my += step) {
      ctx.moveTo(0, my + 0.5);
      ctx.lineTo(w, my + 0.5);
    }
    ctx.stroke();

    // Delicate alternating over/under crosshatch ticks at grid intersections.
    ctx.fillStyle = 'rgba(255, 251, 240, 0.38)';
    for (var gx = step; gx < w; gx += step) {
      for (var gy = step; gy < h; gy += step) {
        if (((gx / step) + (gy / step)) % 2 === 0) {
          ctx.fillRect(gx - 2, gy - 0.5, 4, 1);
        } else {
          ctx.fillRect(gx - 0.5, gy - 2, 1, 4);
        }
      }
    }

    // Center loom axis guide (dashed subtle ink).
    ctx.save();
    ctx.strokeStyle = 'rgba(90, 62, 38, 0.22)';
    ctx.setLineDash([5, 9]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 + 0.5, 20);
    ctx.lineTo(w * 0.5 + 0.5, h - 20);
    ctx.stroke();
    ctx.restore();
  };

  Renderer.prototype.drawChutes = function (ctx, time, pal) {
    var chutes = this.world.chutes || {
      left: { label: 'LEFT CHUTE', x: 14, y: 54, width: 64, height: 432 },
      right: { label: 'RIGHT CHUTE', x: 882, y: 54, width: 64, height: 432 }
    };

    this.drawSingleChute(ctx, chutes.left, pal.leftChute, time, 'left');
    this.drawSingleChute(ctx, chutes.right, pal.rightChute, time, 'right');
  };

  Renderer.prototype.drawSingleChute = function (ctx, chute, dye, time, side) {
    if (!chute) return;
    var x = chute.x;
    var y = chute.y;
    var cw = chute.width;
    var ch = chute.height;
    var isLeft = side === 'left';

    ctx.save();

    // Dyed linen wash filling the chute channel.
    ctx.fillStyle = dye.tint;
    ctx.fillRect(x, y, cw, ch);

    // Subtle woven diagonal twill bands inside the chute.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cw, ch);
    ctx.clip();

    ctx.strokeStyle = dye.stripe;
    ctx.lineWidth = 2;
    var scroll = (time * 24) % 36;
    for (var sy = y - 40 + scroll; sy < y + ch + 40; sy += 36) {
      ctx.beginPath();
      if (isLeft) {
        ctx.moveTo(x + 12, sy + 10);
        ctx.lineTo(x + cw * 0.5, sy);
        ctx.lineTo(x + cw - 12, sy + 10);
      } else {
        ctx.moveTo(x + 12, sy - 10);
        ctx.lineTo(x + cw * 0.5, sy);
        ctx.lineTo(x + cw - 12, sy - 10);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Bold inner guide rail separating chute from central linen bed.
    var railX = isLeft ? x + cw : x;
    ctx.strokeStyle = dye.core;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(railX, y);
    ctx.lineTo(railX, y + ch);
    ctx.stroke();

    // Outer stitched border + top/bottom dye caps.
    ctx.strokeStyle = dye.bright;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 1, y + 1, cw - 2, ch - 2);

    ctx.fillStyle = dye.core;
    ctx.fillRect(x, y, cw, 6);
    ctx.fillRect(x, y + ch - 6, cw, 6);

    // Vertical woven dye label along chute center.
    ctx.save();
    ctx.translate(x + cw * 0.5, y + ch * 0.5);
    ctx.rotate(isLeft ? -Math.PI * 0.5 : Math.PI * 0.5);
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = dye.ink;
    ctx.globalAlpha = 0.78;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(chute.label || (isLeft ? 'LEFT CHUTE' : 'RIGHT CHUTE'), 0, 0);
    ctx.restore();

    // Distinct accessible shape symbol (▲ for Chute A, ◆ for Chute B).
    ctx.fillStyle = dye.ink;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    if (isLeft) {
      ctx.moveTo(x + cw * 0.5, y + 26);
      ctx.lineTo(x + cw * 0.5 - 6, y + 36);
      ctx.lineTo(x + cw * 0.5 + 6, y + 36);
    } else {
      ctx.moveTo(x + cw * 0.5, y + 25);
      ctx.lineTo(x + cw * 0.5 + 6, y + 31);
      ctx.lineTo(x + cw * 0.5, y + 37);
      ctx.lineTo(x + cw * 0.5 - 6, y + 31);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // Small brass eyelets at chute corners.
    var pts = [
      [x + 10, y + 16],
      [x + cw - 10, y + 16],
      [x + 10, y + ch - 16],
      [x + cw - 10, y + ch - 16]
    ];
    for (var i = 0; i < pts.length; i += 1) {
      ctx.fillStyle = '#d8a441';
      ctx.beginPath();
      ctx.arc(pts[i][0], pts[i][1], 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dye.core;
      ctx.beginPath();
      ctx.arc(pts[i][0], pts[i][1], 1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  };

  Renderer.prototype.drawInnerLoomRails = function (ctx, w, h, pal) {
    // Selvedge stitched border inset inside the linen.
    ctx.save();
    ctx.strokeStyle = 'rgba(72, 48, 28, 0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    // Top & bottom subtle measurement ruler ticks (warp thread guide).
    ctx.strokeStyle = 'rgba(72, 48, 28, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = 80; x <= w - 80; x += 40) {
      var tall = x % 120 === 0 ? 10 : 6;
      ctx.moveTo(x + 0.5, 12);
      ctx.lineTo(x + 0.5, 12 + tall);
      ctx.moveTo(x + 0.5, h - 12);
      ctx.lineTo(x + 0.5, h - 12 - tall);
    }
    ctx.stroke();

    // Small brass loom header & footer center pins.
    ctx.fillStyle = pal.brass.mid;
    ctx.beginPath();
    ctx.arc(w * 0.5, 12, 3, 0, Math.PI * 2);
    ctx.arc(w * 0.5, h - 12, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  Renderer.prototype.drawTangledWarpHazards = function (ctx, obstacles, time, pal) {
    var hz = pal.hazard;

    for (var i = 0; i < obstacles.length; i += 1) {
      var obs = obstacles[i];
      var seedBase = (i + 1) * 31.7 + obs.x * 0.03 + obs.y * 0.05;

      ctx.save();

      // Bruised shadow stain under the tangled snare.
      ctx.fillStyle = hz.shadow;
      this.pathRoundedRect(ctx, obs.x - 2, obs.y + 3, obs.width + 4, obs.height + 2, 7);
      ctx.fill();

      // Dark woven hazard mat base.
      ctx.fillStyle = 'rgba(78, 26, 39, 0.16)';
      this.pathRoundedRect(ctx, obs.x, obs.y, obs.width, obs.height, 6);
      ctx.fill();

      // Stitched crimson warning outline.
      ctx.strokeStyle = hz.knot;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 4]);
      this.pathRoundedRect(ctx, obs.x + 1, obs.y + 1, obs.width - 2, obs.height - 2, 6);
      ctx.stroke();
      ctx.setLineDash([]);

      // Deterministic crisscrossed tangled warp threads.
      ctx.save();
      this.pathRoundedRect(ctx, obs.x - 3, obs.y - 3, obs.width + 6, obs.height + 6, 6);
      ctx.clip();

      var strands = Math.max(10, Math.round((obs.width + obs.height) / 10));
      for (var s = 0; s < strands; s += 1) {
        var r1 = seededRandom(seedBase + s * 2.1);
        var r2 = seededRandom(seedBase + s * 4.3);
        var r3 = seededRandom(seedBase + s * 6.7);
        var r4 = seededRandom(seedBase + s * 8.9);

        var x0 = obs.x + r1 * obs.width;
        var y0 = obs.y + r2 * obs.height;
        var x1 = obs.x + r3 * obs.width;
        var y1 = obs.y + r4 * obs.height;
        var sway = Math.sin(time * 2.2 + s * 0.9) * 2.2;
        var cpx = (x0 + x1) * 0.5 + (r2 - 0.5) * 26 + sway;
        var cpy = (y0 + y1) * 0.5 + (r3 - 0.5) * 26;

        ctx.strokeStyle = s % 3 === 0 ? hz.threadLight : (s % 2 === 0 ? hz.fray : hz.knot);
        ctx.lineWidth = s % 4 === 0 ? 2.4 : 1.5;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(cpx, cpy, x1, y1);
        ctx.stroke();
      }
      ctx.restore();

      // Tiny dark snare pins anchoring the tangled cluster corners.
      ctx.fillStyle = hz.pin;
      var pins = [
        [obs.x + 5, obs.y + 5],
        [obs.x + obs.width - 5, obs.y + 5],
        [obs.x + 5, obs.y + obs.height - 5],
        [obs.x + obs.width - 5, obs.y + obs.height - 5]
      ];
      for (var p = 0; p < pins.length; p += 1) {
        ctx.beginPath();
        ctx.arc(pins[p][0], pins[p][1], 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tight central knot badge so hazard reads clearly at a glance.
      var kx = obs.x + obs.width * 0.5;
      var ky = obs.y + obs.height * 0.5;
      ctx.fillStyle = hz.knot;
      ctx.beginPath();
      ctx.arc(kx, ky, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hz.threadLight;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(kx - 2.6, ky - 2.6);
      ctx.lineTo(kx + 2.6, ky + 2.6);
      ctx.moveTo(kx + 2.6, ky - 2.6);
      ctx.lineTo(kx - 2.6, ky + 2.6);
      ctx.stroke();

      ctx.restore();
    }
  };

  Renderer.prototype.drawRelayBeatRings = function (ctx, markers, time, pal) {
    var br = pal.beatRing;

    for (var i = 0; i < markers.length; i += 1) {
      var m = markers[i];
      if (m.collected) continue;

      var phase = (time * 0.9 + i * 0.31) % 1;
      var pulse = 1 + Math.sin(time * 4.2 + i * 1.1) * 0.1;

      ctx.save();
      ctx.translate(m.x, m.y);

      // Expanding harmonic relay echo ring.
      ctx.strokeStyle = br.mid;
      ctx.globalAlpha = (1 - phase) * 0.52;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius * (1.2 + phase * 1.6), 0, Math.PI * 2);
      ctx.stroke();

      // Warm golden glow disk.
      var glow = ctx.createRadialGradient(0, 0, 2, 0, 0, m.radius * 2);
      glow.addColorStop(0, br.glow);
      glow.addColorStop(1, 'rgba(221, 169, 61, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius * 2, 0, Math.PI * 2);
      ctx.fill();

      // Rotating segmented brass timing ring.
      ctx.save();
      ctx.rotate(time * 0.9 + i * 0.8);
      ctx.strokeStyle = br.core;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, m.radius * 1.38 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Crisp solid inner ring + cream-gold core jewel.
      ctx.strokeStyle = br.core;
      ctx.lineWidth = 2.5;
      ctx.fillStyle = br.mid;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius * 0.86, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = br.flash;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius * 0.36, 0, Math.PI * 2);
      ctx.fill();

      // Accessible chute symbol badge on each relay ('A' or 'B').
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.fillStyle = pal.linen.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.chute === 'B' ? 'B' : 'A', 0, m.radius * 1.95);

      ctx.restore();
    }
  };

  Renderer.prototype.drawShuttle = function (ctx, player, pal) {
    var sh = pal.shuttle;
    var angle = 0;
    if (player.vx !== 0 || player.vy !== 0) {
      angle = Math.atan2(player.vy, player.vx);
    }

    ctx.save();
    ctx.translate(player.x, player.y);

    // Soft linen contact shadow beneath the wooden shuttle.
    ctx.fillStyle = sh.shadow;
    ctx.beginPath();
    ctx.ellipse(0, 6, player.radius * 1.15, player.radius * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(angle);

    var r = player.radius;
    // Carved walnut boat-shuttle hull.
    ctx.fillStyle = sh.body;
    ctx.strokeStyle = sh.rim;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(r * 1.4, 0);
    ctx.quadraticCurveTo(r * 0.4, r * 0.92, -r * 1.35, 0);
    ctx.quadraticCurveTo(r * 0.4, -r * 0.92, r * 1.4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Recessed ivory linen pirn bobbin wound in the center.
    ctx.fillStyle = sh.bobbin;
    ctx.strokeStyle = 'rgba(74, 46, 28, 0.55)';
    ctx.lineWidth = 1;
    this.pathRoundedRect(ctx, -r * 0.58, -r * 0.28, r * 1.16, r * 0.56, r * 0.24);
    ctx.fill();
    ctx.stroke();

    // Wound thread lines across the bobbin.
    ctx.strokeStyle = 'rgba(138, 93, 59, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var tx = -r * 0.34; tx <= r * 0.36; tx += r * 0.22) {
      ctx.moveTo(tx, -r * 0.22);
      ctx.lineTo(tx, r * 0.22);
    }
    ctx.stroke();

    // Burnished brass shuttle nose tips.
    ctx.fillStyle = sh.brass;
    ctx.beginPath();
    ctx.arc(r * 1.24, 0, 2.8, 0, Math.PI * 2);
    ctx.arc(-r * 1.2, 0, 2.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  Renderer.prototype.drawLinenEdgeShadow = function (ctx, w, h) {
    var top = ctx.createLinearGradient(0, 0, 0, 14);
    top.addColorStop(0, 'rgba(30, 18, 9, 0.28)');
    top.addColorStop(1, 'rgba(30, 18, 9, 0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, 14);

    var bot = ctx.createLinearGradient(0, h - 14, 0, h);
    bot.addColorStop(0, 'rgba(30, 18, 9, 0)');
    bot.addColorStop(1, 'rgba(30, 18, 9, 0.22)');
    ctx.fillStyle = bot;
    ctx.fillRect(0, h - 14, w, 14);
  };

  Renderer.prototype.drawGuidedCues = function (ctx, guides, pal) {
    ctx.save();
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < guides.length; i += 1) {
      var g = guides[i];
      var w = Math.max(180, g.text.length * 6.4 + 18);
      ctx.fillStyle = 'rgba(244, 235, 216, 0.84)';
      ctx.strokeStyle = 'rgba(95, 62, 40, 0.35)';
      ctx.lineWidth = 1;
      this.pathRoundedRect(ctx, g.x - w * 0.5, g.y - 11, w, 22, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pal.linen.ink;
      ctx.fillText(g.text, g.x, g.y + 0.5);
    }
    ctx.restore();
  };

  Renderer.prototype.drawMasterBeatPulses = function (ctx, pulses, pal) {
    for (var i = 0; i < pulses.length; i += 1) {
      var p = pulses[i];
      var progress = 1 - p.life / (p.maxLife || 0.55);
      var r = 16 + progress * 34;
      ctx.save();
      ctx.strokeStyle = pal.brass.bright;
      ctx.globalAlpha = (1 - progress) * 0.55;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  };

  Renderer.prototype.drawShuttleTrails = function (ctx, trails, pal) {
    if (trails.length < 2) return;
    ctx.save();
    for (var i = 1; i < trails.length; i += 1) {
      var prev = trails[i - 1];
      var curr = trails[i];
      var alpha = Math.max(0, curr.life / (curr.maxLife || 0.36));
      ctx.strokeStyle = pal.brass.mid;
      ctx.globalAlpha = alpha * 0.45;
      ctx.lineWidth = 1.5 + alpha * 2.2;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    ctx.restore();
  };

  Renderer.prototype.drawSyncSparks = function (ctx, sparks) {
    ctx.save();
    for (var i = 0; i < sparks.length; i += 1) {
      var s = sparks[i];
      var alpha = Math.max(0, s.life / (s.maxLife || 0.42));
      ctx.fillStyle = s.color || '#e8c46e';
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * alpha + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  Renderer.prototype.drawChuteBalanceArrows = function (ctx, tp, pal) {
    var cx = this.world.width * 0.5;
    var cy = 36;
    var delta = tp.balanceDelta || 0;

    ctx.save();
    // Left arrow (Chute A)
    ctx.fillStyle = delta > 0 ? pal.leftChute.bright : 'rgba(79, 134, 189, 0.25)';
    ctx.beginPath();
    ctx.moveTo(cx - 44, cy);
    ctx.lineTo(cx - 30, cy - 7);
    ctx.lineTo(cx - 30, cy + 7);
    ctx.closePath();
    ctx.fill();

    // Right arrow (Chute B)
    ctx.fillStyle = delta < 0 ? pal.rightChute.bright : 'rgba(209, 106, 82, 0.25)';
    ctx.beginPath();
    ctx.moveTo(cx + 44, cy);
    ctx.lineTo(cx + 30, cy - 7);
    ctx.lineTo(cx + 30, cy + 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  Renderer.prototype.drawTangleProximityIndicators = function (ctx, player, tangles, time, pal) {
    var threshold = 48;
    for (var i = 0; i < tangles.length; i += 1) {
      var t = tangles[i];
      var cx = Math.max(t.x, Math.min(player.x, t.x + t.width));
      var cy = Math.max(t.y, Math.min(player.y, t.y + t.height));
      var dist = Math.hypot(player.x - cx, player.y - cy) - player.radius;
      if (dist <= threshold) {
        var intensity = 1 - Math.max(0, dist) / threshold;
        ctx.save();
        ctx.strokeStyle = pal.hazard.threadLight;
        ctx.globalAlpha = (0.35 + Math.sin(time * 10) * 0.2) * intensity;
        ctx.lineWidth = 2.5;
        this.pathRoundedRect(ctx, t.x - 5, t.y - 5, t.width + 10, t.height + 10, 9);
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  Renderer.prototype.drawLapHandDial = function (ctx, lapHand, pal) {
    var cx = this.world.width * 0.5;
    var cy = 36;
    var r = 16;

    ctx.save();
    ctx.translate(cx, cy);

    ctx.fillStyle = 'rgba(28, 19, 13, 0.78)';
    ctx.strokeStyle = lapHand.splitLocked ? pal.brass.bright : pal.brass.mid;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Split lap-hand (indigo/copper)
    var splitAngle = lapHand.splitPhase * Math.PI * 2 - Math.PI * 0.5;
    ctx.strokeStyle = pal.leftChute.bright;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(splitAngle) * (r - 4), Math.sin(splitAngle) * (r - 4));
    ctx.stroke();

    // Master beat hand (brass cream)
    var masterAngle = lapHand.phase * Math.PI * 2 - Math.PI * 0.5;
    ctx.strokeStyle = pal.brass.cream;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(masterAngle) * (r - 3), Math.sin(masterAngle) * (r - 3));
    ctx.stroke();

    ctx.fillStyle = pal.brass.bright;
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  Renderer.prototype.drawFocusHighlight = function (ctx, focus, time, pal) {
    var pulse = 1 + Math.sin(time * 5.2) * 0.08;
    ctx.save();
    if (focus.type === 'relay') {
      var r = (focus.radius || 12) * 2.15 * pulse;
      ctx.strokeStyle = pal.brass.cream;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(focus.x, focus.y, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = pal.brass.dark;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(focus.x, focus.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (focus.type === 'chute') {
      var dye = focus.side === 'right' ? pal.rightChute : pal.leftChute;
      ctx.strokeStyle = dye.bright;
      ctx.lineWidth = 3.5;
      ctx.globalAlpha = 0.85 + Math.sin(time * 4) * 0.15;
      ctx.strokeRect(focus.x - 3, focus.y - 3, focus.width + 6, focus.height + 6);
    }
    ctx.restore();
  };

  Renderer.prototype.drawDebugOverlay = function (ctx, snapshot) {
    var vp = this.viewport;
    var frame = this.frame;
    var timing = snapshot.timing || {};
    var lockText = snapshot.isLocked
      ? 'LOCKED (' + (snapshot.transitionLock || 0).toFixed(2) + 's)'
      : 'OPEN';
    var historyText = (snapshot.stateHistory || []).slice(-4).join(' → ');

    var lines = [
      'STATE    : ' + snapshot.state + (snapshot.previousState ? ' (prev=' + snapshot.previousState + ')' : ''),
      'TX LOCK  : ' + lockText,
      'HISTORY  : ' + historyText,
      'FPS      : ' + snapshot.fps.toFixed(0) + '  dt=' + ((timing.rawDt || 0) * 1000).toFixed(1) + 'ms' + (timing.clamped ? ' [CLAMP]' : ''),
      'STEP     : ' + ((timing.fixedDt || 0) * 1000).toFixed(2) + 'ms  n=' + (timing.steps || 0) + '  α=' + (timing.alpha || 0).toFixed(2),
      'DPR      : ' + vp.dpr.toFixed(2) + 'x  css=' + vp.cssWidth + '×' + vp.cssHeight + '  px=' + vp.backingWidth + '×' + vp.backingHeight,
      'FRAME    : ' + Math.round(frame.width) + '×' + Math.round(frame.height) + ' @ (' + Math.round(frame.x) + ',' + Math.round(frame.y) + ') scale=' + frame.scale.toFixed(2),
      'SHUTTLE  : (' + Math.round(snapshot.player.x) + ',' + Math.round(snapshot.player.y) + ')  rings=' + snapshot.remainingMarkers + '/' + snapshot.markers.length,
      'LAP HAND : φ=' + ((snapshot.lapHand && snapshot.lapHand.phase) || 0).toFixed(2) + '  split=' + ((snapshot.lapHand && snapshot.lapHand.splitOffset) || 0).toFixed(2) + '  laps=' + ((snapshot.lapHand && snapshot.lapHand.lapCount) || 0),
      'CHUTES   : A=' + ((snapshot.chuteThroughput && snapshot.chuteThroughput.chuteA) || 0) + '  B=' + ((snapshot.chuteThroughput && snapshot.chuteThroughput.chuteB) || 0) + '  Δ=' + ((snapshot.chuteThroughput && snapshot.chuteThroughput.balanceDelta) || 0) + '  wefts=' + ((snapshot.shuttleWefts && snapshot.shuttleWefts.length) || 0),
      'BUFFER   : "' + ((snapshot.inputBuffer && snapshot.inputBuffer.text) || '') + '"' + (snapshot.inputBuffer && snapshot.inputBuffer.locked ? ' [CMD LOCK]' : '') + (snapshot.inputBuffer && snapshot.inputBuffer.focus ? '  focus=' + snapshot.inputBuffer.focus.label : ''),
      'FEEDBACK : ' + (snapshot.feedback && snapshot.feedback.hitchTimer > 0 ? 'WEAVE HITCH ' : 'CLEAR ') + ((snapshot.feedback && snapshot.feedback.reason) || ''),
      'TEST FSM : [F6] Force Sync  [F7] Win/Next  [F8] Lose'
    ];

    if (snapshot.lastRejectedTransition) {
      lines.push('REJECTED : ' + snapshot.lastRejectedTransition);
    }

    var x = Math.round(frame.x + 14);
    var y = Math.round(frame.y + 14);
    var lineHeight = 16;
    var boxW = Math.min(390, Math.max(240, frame.width - 28));
    var boxH = lines.length * lineHeight + 16;

    ctx.save();
    ctx.fillStyle = 'rgba(28, 19, 13, 0.88)';
    ctx.strokeStyle = 'rgba(216, 164, 65, 0.55)';
    ctx.lineWidth = 1;
    this.pathRoundedRect(ctx, x, y, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = '#f4ead6';
    ctx.textBaseline = 'top';
    for (var i = 0; i < lines.length; i += 1) {
      ctx.fillText(lines[i], x + 10, y + 8 + i * lineHeight);
    }
    ctx.restore();
  };

  root.Game = root.Game || {};
  root.Game.Renderer = Renderer;
})(window);
