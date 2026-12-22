/* ============================================================
   NEON RACER — audio.js
   All sound synthesized with the Web Audio API. No files.
   ============================================================ */

const Sound = (() => {
  let ctx = null, master = null, muted = false;
  let engine = null, engineGain = null, engineFilter = null;

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone({ freq = 440, to = null, dur = 0.15, type = 'square',
                  vol = 0.2, delay = 0 }) {
    if (muted) return;
    const c = ac(); if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function noise({ dur = 0.3, vol = 0.25, delay = 0, from = 1800, to = 200 }) {
    if (muted) return;
    const c = ac(); if (!c) return;
    const t0 = c.currentTime + delay;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t0);
    f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
  }

  return {
    unlock() { ac(); },

    coin(streak = 0) {
      const base = 880 + Math.min(streak, 8) * 60;
      tone({ freq: base, dur: 0.07, type: 'square', vol: 0.14 });
      tone({ freq: base * 1.5, dur: 0.09, type: 'square', vol: 0.12, delay: 0.06 });
    },
    milestone() {
      [523, 659, 784, 1047].forEach((f, i) =>
        tone({ freq: f, dur: 0.16, type: 'triangle', vol: 0.18, delay: i * 0.1 }));
    },
    nearMiss() {
      tone({ freq: 1400, to: 400, dur: 0.18, type: 'sine', vol: 0.1 });
    },
    crash() {
      noise({ dur: 0.9, vol: 0.45, from: 3000, to: 80 });
      tone({ freq: 220, to: 45, dur: 0.7, type: 'sawtooth', vol: 0.25 });
      noise({ dur: 0.5, vol: 0.3, delay: 0.15, from: 1200, to: 60 });
    },

    /* continuous engine drone, pitch follows speed */
    engineStart() {
      const c = ac(); if (!c || engine) return;
      engine = c.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 70;
      engineFilter = c.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 500;
      engineGain = c.createGain();
      engineGain.gain.value = 0.0;
      engine.connect(engineFilter); engineFilter.connect(engineGain);
      engineGain.connect(master);
      engine.start();
      engineGain.gain.setTargetAtTime(0.05, c.currentTime, 0.3);
    },
    engineUpdate(speed01) {
      if (!engine || muted) return;
      const c = ac(); if (!c) return;
      engine.frequency.setTargetAtTime(60 + speed01 * 120, c.currentTime, 0.1);
      engineFilter.frequency.setTargetAtTime(350 + speed01 * 900, c.currentTime, 0.15);
    },
    engineStop() {
      if (!engine) return;
      const c = ac();
      engineGain.gain.setTargetAtTime(0, c.currentTime, 0.15);
      const osc = engine;
      setTimeout(() => { try { osc.stop(); } catch (e) {} }, 500);
      engine = null;
    },

    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      if (engine && engineGain && !muted) engineGain.gain.value = 0.05;
      if (engine && engineGain && muted) engineGain.gain.value = 0;
      return muted;
    },
    isMuted() { return muted; }
  };
})();
