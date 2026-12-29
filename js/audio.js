/**
 * audio.js — Zero-dependency Web Audio API module (Phase 1 Skeleton)
 * Provides safe autoplay unlocking, mute persistence, and procedural SFX helpers.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'skeleton_game_muted';

  function loadMutedPreference() {
    try {
      return root.localStorage.getItem(STORAGE_KEY) === 'true';
    } catch (_err) {
      return false;
    }
  }

  function saveMutedPreference(value) {
    try {
      root.localStorage.setItem(STORAGE_KEY, String(Boolean(value)));
    } catch (_err) {
      // Ignore storage errors (e.g., restricted file:// or private browsing).
    }
  }

  function createAudio() {
    var ctx = null;
    var muted = loadMutedPreference();

    function ensureContext() {
      if (ctx) return ctx;
      var AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        ctx = new AudioCtx();
      } catch (_err) {
        ctx = null;
      }
      return ctx;
    }

    function unlock() {
      var audioCtx = ensureContext();
      if (!audioCtx) return false;
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(function () {});
      }
      return true;
    }

    function isMuted() {
      return muted;
    }

    function setMuted(value) {
      muted = Boolean(value);
      saveMutedPreference(muted);
      return muted;
    }

    function toggleMute() {
      return setMuted(!muted);
    }

    function playTone(options) {
      if (muted) return;
      var audioCtx = ensureContext();
      if (!audioCtx) return;

      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(function () {});
      }

      var opts = options || {};
      var frequency = typeof opts.frequency === 'number' ? opts.frequency : 440;
      var endFrequency = typeof opts.endFrequency === 'number' ? opts.endFrequency : null;
      var duration = typeof opts.duration === 'number' ? opts.duration : 0.1;
      var type = opts.type || 'sine';
      var volume = typeof opts.volume === 'number' ? opts.volume : 0.12;
      var delay = typeof opts.delay === 'number' ? opts.delay : 0;

      var now = audioCtx.currentTime + delay;
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(frequency, now);
      if (endFrequency !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      unlock: unlock,
      isMuted: isMuted,
      setMuted: setMuted,
      toggleMute: toggleMute,
      playTone: playTone,

      playStart: function () {
        playTone({ frequency: 330, duration: 0.09, type: 'triangle', volume: 0.12 });
        playTone({ frequency: 495, duration: 0.12, type: 'triangle', volume: 0.12, delay: 0.07 });
        playTone({ frequency: 660, duration: 0.16, type: 'triangle', volume: 0.14, delay: 0.14 });
      },

      playPickup: function () {
        // Harmonic relay-lock chime (root + fifth + octave).
        playTone({ frequency: 523.25, duration: 0.16, type: 'sine', volume: 0.11 });
        playTone({ frequency: 783.99, duration: 0.2, type: 'triangle', volume: 0.08, delay: 0.03 });
        playTone({ frequency: 1046.5, duration: 0.24, type: 'sine', volume: 0.07, delay: 0.06 });
      },

      playMetronome: function (isDownbeat) {
        if (isDownbeat) {
          playTone({ frequency: 920, endFrequency: 680, duration: 0.04, type: 'triangle', volume: 0.07 });
        } else {
          playTone({ frequency: 640, endFrequency: 480, duration: 0.035, type: 'sine', volume: 0.045 });
        }
      },

      playTangleBuzz: function () {
        playTone({ frequency: 115, endFrequency: 92, duration: 0.14, type: 'sawtooth', volume: 0.055 });
        playTone({ frequency: 123, endFrequency: 98, duration: 0.14, type: 'triangle', volume: 0.045 });
      },

      playPause: function () {
        playTone({ frequency: 360, endFrequency: 240, duration: 0.09, type: 'sine', volume: 0.09 });
      },

      playClick: function () {
        // Soft wooden shuttle click.
        playTone({ frequency: 280, endFrequency: 130, duration: 0.045, type: 'triangle', volume: 0.065 });
      },

      playLevelComplete: function () {
        var notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach(function (freq, index) {
          playTone({
            frequency: freq,
            duration: index === notes.length - 1 ? 0.28 : 0.11,
            type: 'triangle',
            volume: 0.12,
            delay: index * 0.08
          });
        });
      },

      playGameOver: function () {
        playTone({ frequency: 300, endFrequency: 140, duration: 0.28, type: 'sawtooth', volume: 0.08 });
      }
    };
  }

  root.Game = root.Game || {};
  root.Game.Audio = createAudio();
})(window);
