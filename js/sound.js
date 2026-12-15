// Tiny synthesized sound effects (no audio files). Off switch in Settings.
const Sound = {
  on: localStorage.getItem('dominion.sound') !== 'off',
  ctx: null, last: {},
  set(on) { this.on = on; localStorage.setItem('dominion.sound', on ? 'on' : 'off'); },
  tone(freq, start, dur, type, vol) {
    const a = this.ctx, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, a.currentTime + start);
    g.gain.setValueAtTime(0.0001, a.currentTime + start);
    g.gain.exponentialRampToValueAtTime(vol, a.currentTime + start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
    o.connect(g).connect(a.destination); o.start(a.currentTime + start); o.stop(a.currentTime + start + dur + 0.05);
  },
  play(name) {
    if (!this.on) return;
    const now = performance.now();
    if (this.last[name] && now - this.last[name] < 250) return;
    this.last[name] = now;
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const v = 0.08;
      if (name === 'attack') { this.tone(140, 0, 0.18, 'triangle', v * 1.4); this.tone(90, 0.05, 0.2, 'sine', v); }
      else if (name === 'capture') { this.tone(523, 0, 0.12, 'triangle', v); this.tone(659, 0.1, 0.12, 'triangle', v); this.tone(784, 0.2, 0.25, 'triangle', v); }
      else if (name === 'ally' || name === 'peace' || name === 'trade') { this.tone(440, 0, 0.15, 'sine', v); this.tone(660, 0.12, 0.25, 'sine', v); }
      else if (name === 'war') { this.tone(196, 0, 0.3, 'sawtooth', v * 0.6); this.tone(147, 0.25, 0.4, 'sawtooth', v * 0.6); }
      else if (name === 'click') this.tone(880, 0, 0.05, 'sine', v * 0.5);
    } catch (e) { /* audio not available */ }
  },
};
