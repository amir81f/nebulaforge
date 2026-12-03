(function (global) {
  "use strict";

  const PENTATONIC = [196.0, 220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25];

  function createAudioEngine() {
    let ctx = null;
    let enabled = false;
    let droneGain = null;
    let oscA = null;
    let oscB = null;
    let lastChimeAt = 0;

    function ensureContext() {
      if (ctx) return true;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return false;
      ctx = new AudioCtx();
      return true;
    }

    function startDrone() {
      if (!ensureContext()) return false;
      if (ctx.state === "suspended") {
        ctx.resume();
      }
      if (oscA) return true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 340;
      filter.Q.value = 1.6;

      droneGain = ctx.createGain();
      droneGain.gain.value = 0.0001;
      droneGain.gain.exponentialRampToValueAtTime(0.055, ctx.currentTime + 1.1);

      oscA = ctx.createOscillator();
      oscA.type = "sine";
      oscA.frequency.value = 65.41; // C2

      oscB = ctx.createOscillator();
      oscB.type = "triangle";
      oscB.frequency.value = 98.0; // G2

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(droneGain);
      droneGain.connect(ctx.destination);

      oscA.start();
      oscB.start();
      return true;
    }

    function stopDrone() {
      if (!ctx || !droneGain) return;
      const now = ctx.currentTime;
      droneGain.gain.cancelScheduledValues(now);
      droneGain.gain.setValueAtTime(Math.max(0.0001, droneGain.gain.value), now);
      droneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

      const prevA = oscA;
      const prevB = oscB;
      oscA = null;
      oscB = null;
      droneGain = null;
      setTimeout(function () {
        if (prevA) prevA.stop();
        if (prevB) prevB.stop();
      }, 380);
    }

    function setEnabled(nextState) {
      enabled = Boolean(nextState);
      if (enabled) {
        const ok = startDrone();
        if (!ok) enabled = false;
      } else {
        stopDrone();
      }
      return enabled;
    }

    function playChime(intensity, seed) {
      if (!enabled || !ctx) return;
      const nowMs = performance.now();
      if (nowMs - lastChimeAt < 95) return;
      lastChimeAt = nowMs;

      const freq = PENTATONIC[Math.abs(Math.floor(seed || 0)) % PENTATONIC.length];
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const peak = Math.min(0.09, 0.025 + (intensity || 1) * 0.02);

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.7);
    }

    return {
      setEnabled: setEnabled,
      isEnabled: function () {
        return enabled;
      },
      playChime: playChime,
    };
  }

  global.NebulaForge = global.NebulaForge || {};
  global.NebulaForge.Audio = {
    createAudioEngine: createAudioEngine,
  };
})(window);
