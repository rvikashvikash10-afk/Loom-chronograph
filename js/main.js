/**
 * main.js — Application bootstrap & UI wiring (Phase 1 Skeleton)
 * Connects DOM controls and overlays to Engine, Renderer, Levels, and Audio.
 */
(function (root) {
  'use strict';

  function boot() {
    var Game = root.Game;
    if (!Game || !Game.Audio || !Game.Levels || !Game.Renderer || !Game.Engine) {
      throw new Error('Required game modules failed to load. Check script order in index.html.');
    }

    var canvas = document.getElementById('game-canvas');
    var hudLevel = document.getElementById('hud-level');
    var hudScore = document.getElementById('hud-score');
    var hudState = document.getElementById('hud-state');
    var footerLevelName = document.getElementById('footer-level-name');

    var btnDebug = document.getElementById('btn-debug');
    var btnMute = document.getElementById('btn-mute');
    var btnPause = document.getElementById('btn-pause');

    var levelButtonsContainer = document.getElementById('level-buttons');
    var completeSummary = document.getElementById('complete-summary');
    var gameoverSummary = document.getElementById('gameover-summary');
    var btnNextLevel = document.getElementById('btn-next-level');

    var overlays = {
      menu: document.getElementById('overlay-menu'),
      paused: document.getElementById('overlay-pause'),
      level_complete: document.getElementById('overlay-complete'),
      gameover: document.getElementById('overlay-gameover')
    };

    var renderer = new Game.Renderer(canvas, Game.Levels.WORLD);

    function syncMuteButton() {
      var muted = Game.Audio.isMuted();
      btnMute.textContent = muted ? 'Sound: Off' : 'Sound: On';
      btnMute.setAttribute('aria-pressed', String(muted));
    }

    function syncDebugButton(enabled) {
      btnDebug.setAttribute('aria-pressed', String(enabled));
    }

    function setActiveOverlay(state) {
      Object.keys(overlays).forEach(function (key) {
        var el = overlays[key];
        var shouldShow = key === state;
        if (shouldShow) {
          el.hidden = false;
          el.classList.add('is-visible');
        } else {
          el.classList.remove('is-visible');
          el.hidden = true;
        }
      });
    }

    function updateLevelChips(activeIndex) {
      var chips = levelButtonsContainer.querySelectorAll('.level-chip');
      chips.forEach(function (chip, idx) {
        chip.classList.toggle('is-active', idx === activeIndex);
      });
    }

    function updateHud(snapshot) {
      hudLevel.textContent = (snapshot.levelIndex + 1) + ' / ' + snapshot.levelCount;
      hudScore.textContent = String(snapshot.score);
      hudState.textContent = snapshot.state.replace('_', ' ').toUpperCase();
      footerLevelName.textContent = snapshot.level ? snapshot.level.name : 'Ready';
      updateLevelChips(snapshot.levelIndex);
    }

    function updateStateUi(snapshot) {
      setActiveOverlay(snapshot.state);

      var canPause = snapshot.state === 'playing' || snapshot.state === 'paused';
      btnPause.disabled = !canPause;
      btnPause.textContent = snapshot.state === 'paused' ? 'Resume' : 'Pause';

      if (snapshot.state === 'level_complete') {
        var isLastLevel = snapshot.levelIndex === snapshot.levelCount - 1;
        completeSummary.textContent =
          'Cleared ' + snapshot.level.name + ' with score ' + snapshot.score + '.';
        btnNextLevel.textContent = isLastLevel ? 'Play From Level 1' : 'Next Level';
      } else if (snapshot.state === 'gameover') {
        gameoverSummary.textContent = 'Final score: ' + snapshot.score;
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

    document.getElementById('btn-resume').addEventListener('click', function () {
      engine.resume();
    });

    document.getElementById('btn-restart-pause').addEventListener('click', function () {
      engine.restart();
    });

    document.getElementById('btn-menu-pause').addEventListener('click', function () {
      engine.goToMenu();
    });

    btnNextLevel.addEventListener('click', function () {
      engine.nextLevel();
    });

    document.getElementById('btn-replay-level').addEventListener('click', function () {
      engine.restart();
    });

    document.getElementById('btn-retry').addEventListener('click', function () {
      engine.restart();
    });

    document.getElementById('btn-menu-gameover').addEventListener('click', function () {
      engine.goToMenu();
    });

    btnPause.addEventListener('click', function () {
      engine.togglePause();
    });

    btnMute.addEventListener('click', function () {
      Game.Audio.unlock();
      Game.Audio.toggleMute();
      syncMuteButton();
    });

    btnDebug.addEventListener('click', function () {
      var enabled = engine.toggleDebug();
      syncDebugButton(enabled);
    });

    // Global keyboard shortcuts.
    root.addEventListener('keydown', function (event) {
      if (event.repeat) return;

      switch (event.code) {
        case 'KeyP':
        case 'Escape':
          if (engine.state === 'playing' || engine.state === 'paused') {
            engine.togglePause();
          }
          break;
        case 'KeyM':
          Game.Audio.unlock();
          Game.Audio.toggleMute();
          syncMuteButton();
          break;
        case 'KeyR':
          if (engine.state === 'playing' || engine.state === 'paused' || engine.state === 'level_complete' || engine.state === 'gameover') {
            engine.restart();
          }
          break;
        case 'F3':
          event.preventDefault();
          syncDebugButton(engine.toggleDebug());
          break;
        case 'Enter':
        case 'Space':
          if (event.target && event.target.tagName === 'BUTTON') {
            break;
          }
          if (engine.state === 'menu') {
            engine.start();
          } else if (engine.state === 'level_complete') {
            engine.nextLevel();
          } else if (engine.state === 'gameover') {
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

    // Expose handle for quick DevTools inspection during development.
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
