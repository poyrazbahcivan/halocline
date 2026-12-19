// Ambient score for the Halocline site, synthesised live with WebAudio: no samples, no licences.
// Slow modal pads (D dorian voicings drifting every ~14 s), a brown-noise sea breathing through a low-pass filter,
// and rare bubbles. The bed ducks under the narration.
export class Ambient {
  constructor() { this.ctx = null; this.on = false; }
  start() {
    if (this.ctx) { this.ctx.resume(); this.fade(this.base, 2.5); this.on = true; return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = C.createGain(); this.master.gain.value = 0;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
    // a soft space: two feedback delays as a cheap reverb
    const wet = C.createGain(); wet.gain.value = 0.32;
    for (const [t, fb] of [[0.37, 0.42], [0.53, 0.38]]) {
      const d = C.createDelay(2); d.delayTime.value = t; const g = C.createGain(); g.gain.value = fb; const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
      this.master.connect(d); d.connect(lp); lp.connect(g); g.connect(d); lp.connect(wet);
    }
    this.master.connect(comp); wet.connect(comp); comp.connect(C.destination);
    this.base = 0.55; this.duckTo = 0.22;
    this.pads(); this.sea(); this.bubbles();
    this.fade(this.base, 3); this.on = true;
  }
  stop() { if (!this.ctx) return; this.on = false; this.fade(0, 1.2); setTimeout(() => { if (!this.on) this.ctx.suspend(); }, 1400); }
  fade(v, s) { const g = this.master.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + s); }
  duck(d) { if (this.on) this.fade(d ? this.duckTo : this.base, d ? 0.6 : 2.2); }
  pads() {
    const C = this.ctx, out = C.createGain(); out.gain.value = 0.16; out.connect(this.master);
    const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.4; lp.connect(out);
    const lfo = C.createOscillator(), lg = C.createGain(); lfo.frequency.value = 0.035; lg.gain.value = 420; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    // voicings (Hz), D dorian: Dm9, Fmaj7(#11), Am7(add11), Cadd9/G
    const V = [[73.4, 146.8, 220, 261.6, 329.6], [87.3, 174.6, 220, 261.6, 392], [110, 164.8, 196, 246.9, 293.7], [98, 130.8, 196, 293.7, 329.6]];
    const voices = V[0].map(() => {
      const g = C.createGain(); g.gain.value = 0; g.connect(lp);
      const oscs = [-6, 5].map(det => { const o = C.createOscillator(); o.type = 'triangle'; o.detune.value = det; o.connect(g); o.start(); return o; });
      return { g, oscs };
    });
    let k = 0;
    const next = () => {
      const t = this.ctx.currentTime, ch = V[k++ % V.length];
      voices.forEach((v, i) => {
        v.oscs.forEach(o => o.frequency.setTargetAtTime(ch[i], t, 2.5));
        v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime((i === 0 ? 0.5 : 0.28) * (0.75 + 0.5 * Math.random()), t, 3);
      });
      this.padT = setTimeout(next, 12000 + Math.random() * 5000);
    };
    next();
  }
  sea() {
    const C = this.ctx, n = C.sampleRate * 4, buf = C.createBuffer(1, n, C.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    const src = C.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const g = C.createGain(); g.gain.value = 0.22;
    const lfo = C.createOscillator(), lg = C.createGain(); lfo.frequency.value = 0.08; lg.gain.value = 170; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    const sw = C.createOscillator(), sg = C.createGain(); sw.frequency.value = 0.11; sg.gain.value = 0.09; sw.connect(sg); sg.connect(g.gain); sw.start();
    src.connect(lp); lp.connect(g); g.connect(this.master); src.start();
  }
  bubbles() {
    const C = this.ctx;
    const pop = () => {
      if (this.on) {
        const t = C.currentTime, n = 1 + (Math.random() * 4 | 0);
        for (let i = 0; i < n; i++) {
          const o = C.createOscillator(), g = C.createGain(), t0 = t + i * (0.05 + Math.random() * 0.12), f = 500 + Math.random() * 900;
          o.type = 'sine'; o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * 2.4, t0 + 0.09);
          g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.035, t0 + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
          o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 0.15);
        }
      }
      this.bubT = setTimeout(pop, 4000 + Math.random() * 9000);
    };
    pop();
  }
}
