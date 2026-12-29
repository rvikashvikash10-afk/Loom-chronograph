/**
 * main.js — Application bootstrap & UI wiring (Phase 4)
 * Connects DOM controls and overlays to the 8-state Engine FSM:
 * TITLE, L1_INTRO, PLAYING_L1, L2_INTRO, PLAYING_L2, PAUSED, WIN, LOSE.
 */
(function (root) {
  'use strict';

  function boot() {
    var Game = root.Game;
    if (!Game || !Game.Audio || !Game.Levels || !Game.Renderer || !Game.Engine) {
      throw new Error('Required game modules failed to load. Check script order in index.html.');
    }

    var S = Game.Engine.STATES;

    var canvas = document.getElementById('game-canvas');
    var hudLevel = document.getElementById('hud-level');
    var hudTimer = document.getElementById('hud-timer');
    var hudScore = document.getElementById('hud-score');
    var hudRelays = document.getElementById('hud-relays');
    var hudMetronome = document.getElementById('hud-metronome');
    var hudChuteA = document.getElementById('hud-chute-a');
    var hudChuteB = document.getElementById('hud-chute-b');
    var hudBalanceA = document.getElementById('hud-balance-a');
    var hudBalanceB = document.getElementById('hud-balance-b');
    var hudState = document.getElementById('hud-state');
    var footerLevelName = document.getElementById('footer-level-name');
    var commandBar = document.getElementById('command-bar');
    var commandText = document.getElementById('command-text');
    var commandLock = document.getElementById('command-lock');
    var commandFocus = document.getElementById('command-focus');

    var btnDebug = document.getElementById('btn-debug');
    var btnMute = document.getElementById('btn-mute');
    var btnRestartHud = document.getElementById('btn-restart-hud');
    var btnPause = document.getElementById('btn-pause');

    var levelButtonsContainer = document.getElementById('level-buttons');
    var introEyebrow = document.getElementById('intro-eyebrow');
    var introTitle = document.getElementById('intro-title');
    var introCopy = document.getElementById('intro-copy');
    var introProgressFill = document.getElementById('intro-progress-fill');

    var pauseEyebrow = document.getElementById('pause-eyebrow');
    var pauseCopy = document.getElementById('pause-copy');
    var winSummary = document.getElementById('win-summary');
    var loseSummary = document.getElementById('lose-summary');

    var overlayEls = {
      title: document.getElementById('overlay-title'),
      intro: document.getElementById('overlay-intro'),
      pause: document.getElementById('overlay-pause'),
      win: document.getElementById('overlay-win'),
      lose: document.getElementById('overlay-lose')
    };

    var renderer = new Game.Renderer(canvas, Game.Levels.WORLD);
    var introRafId = null;
    var isComposing = false;

    root.addEventListener('compositionstart', function () {
      isComposing = true;
    });
    root.addEventListener('compositionend', function () {
      isComposing = false;
    });

    // Recover keyboard focus cleanly when clicking the game canvas.
    canvas.addEventListener('pointerdown', function () {
      if (document.activeElement && typeof document.activeElement.blur === 'function' && document.activeElement !== document.body) {
        document.activeElement.blur();
      }
    });

    function syncMuteButton() {
      var muted = Game.Audio.isMuted();
      btnMute.textContent = muted ? 'Sound: Off' : 'Sound: On';
      btnMute.setAttribute('aria-pressed', String(muted));
    }

    function syncDebugButton(enabled) {
      btnDebug.setAttribute('aria-pressed', String(enabled));
    }

    function mapStateToOverlayKey(state) {
      if (state === S.TITLE) return 'title';
      if (state === S.L1_INTRO || state === S.L2_INTRO) return 'intro';
      if (state === S.PAUSED) return 'pause';
      if (state === S.WIN) return 'win';
      if (state === S.LOSE) return 'lose';
      return null;
    }

    function setActiveOverlay(state) {
      var activeKey = mapStateToOverlayKey(state);
      Object.keys(overlayEls).forEach(function (key) {
        var el = overlayEls[key];
        var shouldShow = key === activeKey;
        if (shouldShow) {
          el.hidden = false;
          el.classList.add('is-visible');
        } else {
          el.classList.remove('is-visible');
          el.hidden = true;
        }
      });
    }

    function stopIntroBarLoop() {
      if (introRafId !== null) {
        root.cancelAnimationFrame(introRafId);
        introRafId = null;
      }
    }

    function updateIntroBarLoop() {
      stopIntroBarLoop();
      function tick() {
        var snap = engine.getSnapshot();
        if (snap.state !== S.L1_INTRO && snap.state !== S.L2_INTRO) {
          introRafId = null;
          return;
        }
        introProgressFill.style.width = (snap.introProgress * 100).toFixed(1) + '%';
        introRafId = root.requestAnimationFrame(tick);
      }
      introRafId = root.requestAnimationFrame(tick);
    }

    function updateLevelChips(activeIndex) {
      var chips = levelButtonsContainer.querySelectorAll('.level-chip');
      chips.forEach(function (chip, idx) {
        chip.classList.toggle('is-active', idx === activeIndex);
      });
    }

    function formatTime(seconds) {
      var total = Math.max(0, Math.floor(seconds || 0));
      var mins = Math.floor(total / 60);
      var secs = total % 60;
      return (mins < 10 ? '0' : '') + mins + ':' + (secs < 10 ? '0' : '') + secs;
    }

    function updateHud(snapshot) {
      hudLevel.textContent = (snapshot.levelIndex + 1) + ' / ' + snapshot.levelCount;
      if (hudTimer) hudTimer.textContent = formatTime(snapshot.time);
      hudScore.textContent = String(snapshot.score);
      if (hudRelays && snapshot.markers) {
        var syncedCount = snapshot.markers.length - snapshot.remainingMarkers;
        hudRelays.textContent = syncedCount + ' / ' + snapshot.markers.length;
      }
      if (hudMetronome && snapshot.lapHand) {
        var beats = snapshot.lapHand.beatsPerLap || 4;
        var activeBeat = Math.floor(snapshot.lapHand.phase * beats) % beats;
        var pips = hudMetronome.querySelectorAll('.metronome-pip');
        pips.forEach(function (pip, idx) {
          pip.classList.toggle('is-beat', idx === activeBeat);
        });
      }
      if (hudChuteA && hudChuteB && snapshot.chuteThroughput) {
        var a = snapshot.chuteThroughput.chuteA || 0;
        var b = snapshot.chuteThroughput.chuteB || 0;
        var sum = a + b;
        var pctA = sum > 0 ? Math.round((a / sum) * 100) : 50;
        hudChuteA.textContent = 'A:' + a;
        hudChuteB.textContent = 'B:' + b;
        if (hudBalanceA) hudBalanceA.style.width = pctA + '%';
        if (hudBalanceB) hudBalanceB.style.width = (100 - pctA) + '%';
      }
      hudState.textContent = snapshot.state;
      footerLevelName.textContent = snapshot.level ? snapshot.level.name : 'Ready';
      updateLevelChips(snapshot.levelIndex);

      if (commandBar && snapshot.inputBuffer) {
        var inPlay = snapshot.state === S.PLAYING_L1 || snapshot.state === S.PLAYING_L2;
        commandBar.hidden = !inPlay;
        commandText.textContent = snapshot.inputBuffer.text || 'TYPE...';
        commandText.classList.toggle('is-empty', !snapshot.inputBuffer.text);
        commandLock.hidden = !snapshot.inputBuffer.locked;
        commandFocus.textContent = snapshot.inputBuffer.lastResult
          ? snapshot.inputBuffer.lastResult.message
          : snapshot.inputBuffer.focus
            ? 'FOCUS: ' + snapshot.inputBuffer.focus.label
            : 'NO FOCUS';
      }
    }

    function updateStateUi(snapshot) {
      setActiveOverlay(snapshot.state);

      var canPause =
        snapshot.state === S.PLAYING_L1 ||
        snapshot.state === S.PLAYING_L2 ||
        snapshot.state === S.L1_INTRO ||
        snapshot.state === S.L2_INTRO ||
        snapshot.state === S.PAUSED;

      btnPause.disabled = !canPause;
      btnPause.textContent = snapshot.state === S.PAUSED ? 'Resume' : 'Pause';
      if (btnRestartHud) {
        btnRestartHud.disabled = snapshot.state === S.TITLE;
      }

      if (snapshot.state === S.L1_INTRO || snapshot.state === S.L2_INTRO) {
        introEyebrow.textContent = snapshot.state;
        introTitle.textContent = snapshot.level ? snapshot.level.name : snapshot.state;
        introCopy.textContent =
          (snapshot.level && snapshot.level.introSubtitle) ||
          'Clear all relay beat rings on the loom.';
        introProgressFill.style.width = (snapshot.introProgress * 100).toFixed(1) + '%';
        updateIntroBarLoop();
      } else {
        stopIntroBarLoop();
      }

      if (snapshot.state === S.PAUSED) {
        pauseEyebrow.textContent = 'PAUSED · ' + (snapshot.previousState || '');
        pauseCopy.textContent =
          'Paused during ' + (snapshot.previousState || 'play') + '. Press P, Esc, or Resume to continue.';
      } else if (snapshot.state === S.WIN) {
        var ws = snapshot.winSummary || {};
        winSummary.textContent =
          'Beat Accuracy: ' + (ws.beatAccuracy || 100) + '% · ' +
          'Balance Score: ' + (ws.balanceScore || 100) + ' · ' +
          'Time: ' + formatTime(ws.time || snapshot.time) + ' · ' +
          'Score: ' + snapshot.score;
      } else if (snapshot.state === S.LOSE) {
        loseSummary.textContent =
          'Cause: ' + (snapshot.loseCause || 'Run ended') + ' · Score: ' + snapshot.score;
      }
    }

    var engine = new Game.Engine({
      levels: Game.Levels,
      renderer: renderer,
      audio: Game.Audio,
      onHudUpdate: updateHud,
      onStateChange: updateStateUi
    });

    // Build level selector buttons from levels.js.
    Game.Levels.getAll().forEach(function (lvl, idx) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-chip' + (idx === 0 ? ' is-active' : '');
      btn.textContent = 'Level ' + (idx + 1);
      btn.title = lvl.name;
      btn.addEventListener('click', function () {
        Game.Audio.unlock();
        Game.Audio.playClick();
        engine.selectLevel(idx);
      });
      levelButtonsContainer.appendChild(btn);
    });

    // Wire UI buttons.
    document.getElementById('btn-start').addEventListener('click', function () {
      engine.start();
    });

    document.getElementById('btn-begin-level').addEventListener('click', function () {
      engine.beginActiveLevel();
    });

    document.getElementById('btn-title-intro').addEventListener('click', function () {
      engine.goToMenu();
    });

    document.getElementById('btn-resume').addEventListener('click', function () {
      engine.resume();
    });

    document.getElementById('btn-restart-pause').addEventListener('click', function () {
      engine.restart();
    });

    document.getElementById('btn-menu-pause').addEventListener('click', function () {
      engine.goToMenu();
    });

    document.getElementById('btn-play-again-win').addEventListener('click', function () {
      engine.restart();
    });

    document.getElementById('btn-title-win').addEventListener('click', function () {
      engine.goToMenu();
    });

    document.getElementById('btn-retry-lose').addEventListener('click', function () {
      engine.restart();
    });

    document.getElementById('btn-title-lose').addEventListener('click', function () {
      engine.goToMenu();
    });

    btnPause.addEventListener('click', function () {
      engine.togglePause();
    });

    if (btnRestartHud) {
      btnRestartHud.addEventListener('click', function () {
        engine.restart();
      });
    }

    btnMute.addEventListener('click', function () {
      Game.Audio.unlock();
      Game.Audio.toggleMute();
      syncMuteButton();
    });

    btnDebug.addEventListener('click', function () {
      var enabled = engine.toggleDebug();
      syncDebugButton(enabled);
    });

    // Global keyboard shortcuts & typing buffer capture respecting transition locks and IME.
    root.addEventListener('keydown', function (event) {
      if (isComposing || event.isComposing || event.keyCode === 229) {
        return;
      }
      var inPlay = engine.state === S.PLAYING_L1 || engine.state === S.PLAYING_L2;

      if (event.code === 'Backspace' && inPlay) {
        event.preventDefault();
        engine.backspaceBuffer();
        return;
      }

      if (event.code === 'Escape') {
        if (inPlay && engine.inputBuffer && engine.inputBuffer.text.length > 0) {
          event.preventDefault();
          engine.clearBuffer();
          return;
        }
        if (!event.repeat) {
          engine.togglePause();
        }
        return;
      }

      if (event.code === 'Enter' && inPlay && engine.inputBuffer && engine.inputBuffer.text.length > 0) {
        event.preventDefault();
        engine.submitBuffer();
        return;
      }

      // Clean printable character capture (normalized to uppercase inside engine).
      if (
        inPlay &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.key &&
        event.key.length === 1 &&
        event.code !== 'Space'
      ) {
        if (engine.pushBufferChar(event.key)) {
          return;
        }
      }

      if (event.repeat) return;

      switch (event.code) {
        case 'KeyP':
          if (!inPlay || !engine.inputBuffer || engine.inputBuffer.text.length === 0) {
            engine.togglePause();
          }
          break;
        case 'KeyM':
          if (!inPlay || !engine.inputBuffer || engine.inputBuffer.text.length === 0) {
            Game.Audio.unlock();
            Game.Audio.toggleMute();
            syncMuteButton();
          }
          break;
        case 'KeyR':
          if (
            engine.state === S.PLAYING_L1 ||
            engine.state === S.PLAYING_L2 ||
            engine.state === S.PAUSED ||
            engine.state === S.WIN ||
            engine.state === S.LOSE
          ) {
            if (!inPlay || !engine.inputBuffer || engine.inputBuffer.text.length === 0) {
              engine.restart();
            }
          }
          break;
        case 'F3':
          event.preventDefault();
          syncDebugButton(engine.toggleDebug());
          break;
        case 'F6':
          if (engine.debug) {
            event.preventDefault();
            engine.forceBeatSync();
          }
          break;
        case 'F7':
          if (engine.debug) {
            event.preventDefault();
            if (engine.state === S.PLAYING_L1) {
              engine.nextLevel();
            } else {
              engine.triggerWin();
            }
          }
          break;
        case 'F8':
          if (engine.debug) {
            event.preventDefault();
            engine.triggerLose();
          }
          break;
        case 'Enter':
        case 'Space':
          if (event.target && event.target.tagName === 'BUTTON') {
            break;
          }
          if (engine.state === S.TITLE) {
            engine.start();
          } else if (engine.state === S.L1_INTRO || engine.state === S.L2_INTRO) {
            engine.beginActiveLevel();
          } else if (engine.state === S.WIN || engine.state === S.LOSE) {
            engine.restart();
          }
          break;
        default:
          break;
      }
    });

    // Initial sync.
    syncMuteButton();
    syncDebugButton(engine.debug);
    updateHud(engine.getSnapshot());
    updateStateUi(engine.getSnapshot());

    Game.app = {
      engine: engine,
      renderer: renderer,
      levels: Game.Levels,
      audio: Game.Audio
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
