// All-synth audio: a 100 BPM breakbeat, crowd bed, and the SFX the battle needs.
// No samples, no files — everything is oscillators and noise buffers.
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private crowdBus!: GainNode;
  private sfxBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private musicStart = -1;
  private nextStep = 0; // 16th-step index within the whole track
  private crowdSrc: AudioBufferSourceNode | null = null;
  private duck = 1;
  readonly bpm = 100;

  /** Create/resume the context. Call from a user gesture. */
  wake(): boolean {
    if (this.ctx === null) {
      try {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor === undefined) return false;
        this.ctx = new Ctor();
      } catch {
        return false;
      }
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.8;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 5;
      this.master.connect(comp);
      comp.connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.master);
      this.crowdBus = ctx.createGain();
      this.crowdBus.gain.value = 0.5;
      this.crowdBus.connect(this.master);
      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(this.master);
      // 2 s of white noise, reused by hats, snares, crowd, impacts
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();
    return true;
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  startMusic() {
    if (this.ctx === null) return;
    this.musicStart = this.ctx.currentTime + 0.08;
    this.nextStep = 0;
  }

  stopMusic() {
    this.musicStart = -1;
  }

  duckMusic(v: number) {
    this.duck = v;
    if (this.ctx !== null && this.musicBus !== undefined) {
      this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.2);
    }
  }

  /** Beat info for the arena/crowd; falls back to the supplied perf clock. */
  beatInfo(fallback: () => { phase: number; beat: number; bar: number }) {
    if (this.ctx === null || this.musicStart < 0) return fallback();
    const b = ((this.ctx.currentTime - this.musicStart) * this.bpm) / 60;
    return { phase: b % 1, beat: b, bar: Math.floor(b / 4) % 4 };
  }

  /** Schedule ahead; call every frame. */
  update() {
    const ctx = this.ctx;
    if (ctx === null || this.musicStart < 0) return;
    const stepDur = 60 / this.bpm / 4; // 16th
    const horizon = ctx.currentTime + 0.15;
    while (this.musicStart + this.nextStep * stepDur < horizon) {
      const t = this.musicStart + this.nextStep * stepDur;
      this.scheduleStep(this.nextStep, t);
      this.nextStep++;
    }
  }

  private scheduleStep(step: number, t: number) {
    const s16 = step % 16; // step within the bar
    const bar = Math.floor(step / 16);
    // kick: 0, 7, 10 — the breakbeat spine
    if (s16 === 0 || s16 === 7 || s16 === 10) this.kick(t);
    // snare on 4 and 12
    if (s16 === 4 || s16 === 12) this.snare(t);
    // hats on every 8th, open on 14
    if (s16 % 2 === 0) this.hat(t, s16 === 14);
    // bass: A minor-ish walk over four bars
    const roots = [55, 55, 65.4, 49]; // A1 A1 C2 G1
    const root = roots[bar % 4];
    if (root === undefined) return;
    if (s16 === 0 || s16 === 7 || s16 === 10) this.bass(t, root * (s16 === 10 ? 1.5 : 1));
    // stab every two bars on the "and of 3"
    if (bar % 2 === 1 && s16 === 10) this.stab(t, root * 4);
  }

  private kick(t: number) {
    const ctx = this.ctx;
    if (ctx === null) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.11);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g);
    g.connect(this.musicBus);
    o.start(t);
    o.stop(t + 0.25);
  }

  private snare(t: number) {
    const ctx = this.ctx;
    if (ctx === null) return;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    n.connect(bp);
    bp.connect(g);
    g.connect(this.musicBus);
    n.start(t, Math.random());
    n.stop(t + 0.18);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(210, t);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.25, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(og);
    og.connect(this.musicBus);
    o.start(t);
    o.stop(t + 0.1);
  }

  private hat(t: number, open: boolean) {
    const ctx = this.ctx;
    if (ctx === null) return;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7500;
    const g = ctx.createGain();
    const dur = open ? 0.22 : 0.05;
    g.gain.setValueAtTime(open ? 0.16 : 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(hp);
    hp.connect(g);
    g.connect(this.musicBus);
    n.start(t, Math.random());
    n.stop(t + dur + 0.02);
  }

  private bass(t: number, f: number) {
    const ctx = this.ctx;
    if (ctx === null) return;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(lp);
    lp.connect(g);
    g.connect(this.musicBus);
    o.start(t);
    o.stop(t + 0.26);
  }

  private stab(t: number, f: number) {
    const ctx = this.ctx;
    if (ctx === null) return;
    for (const mult of [1, 1.2, 1.5]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g);
      g.connect(this.musicBus);
      o.start(t);
      o.stop(t + 0.32);
    }
  }

  // ---- crowd ----

  startCrowd() {
    const ctx = this.ctx;
    if (ctx === null || this.crowdSrc !== null) return;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    n.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 480;
    bp.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.value = 0.16;
    // slow swell LFO
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lg = ctx.createGain();
    lg.gain.value = 0.05;
    lfo.connect(lg);
    lg.connect(g.gain);
    n.connect(bp);
    bp.connect(g);
    g.connect(this.crowdBus);
    n.start();
    lfo.start();
    this.crowdSrc = n;
  }

  crowdSwell(power: number) {
    const ctx = this.ctx;
    if (ctx === null) return;
    const g = this.crowdBus.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    const cur = g.value;
    g.setValueAtTime(Math.max(cur, 0.16 + power * 0.3), now);
    g.setTargetAtTime(0.16, now + 0.4, 0.8);
  }

  // ---- sfx ----

  private burst(t: number, dur: number, freq: number, type: BiquadFilterType, gain: number, q = 1) {
    const ctx = this.ctx;
    if (ctx === null) return;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    n.start(t, Math.random());
    n.stop(t + dur + 0.02);
  }

  private tone(t: number, f0: number, f1: number, dur: number, gain: number, type: OscillatorType = 'sine') {
    const ctx = this.ctx;
    if (ctx === null) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  now() {
    return this.ctx?.currentTime ?? -1;
  }

  tick() {
    if (this.ctx) this.tone(this.ctx.currentTime, 1200, 900, 0.05, 0.08, 'square');
  }
  thud() {
    if (this.ctx) this.tone(this.ctx.currentTime, 120, 50, 0.12, 0.3);
  }
  whoosh() {
    if (this.ctx) this.burst(this.ctx.currentTime, 0.25, 900, 'bandpass', 0.2, 2);
  }
  spin() {
    if (this.ctx) this.burst(this.ctx.currentTime, 0.5, 500, 'bandpass', 0.15, 3);
  }
  impact() {
    if (this.ctx === null) return;
    const t = this.ctx.currentTime;
    this.tone(t, 90, 38, 0.25, 0.5);
    this.burst(t, 0.3, 300, 'lowpass', 0.4);
  }
  boo() {
    if (this.ctx === null) return;
    const t = this.ctx.currentTime;
    for (const f of [110, 116, 98]) this.tone(t, f, f * 0.8, 0.9, 0.06, 'sawtooth');
  }
  cheer() {
    if (this.ctx === null) return;
    const t = this.ctx.currentTime;
    this.burst(t, 1.1, 1200, 'bandpass', 0.3, 0.7);
    for (let i = 0; i < 10; i++) {
      this.burst(t + Math.random() * 0.9, 0.05, 2500, 'highpass', 0.12);
    }
  }
  buzzer() {
    if (this.ctx === null) return;
    const t = this.ctx.currentTime;
    this.tone(t, 220, 210, 0.7, 0.25, 'square');
    this.tone(t, 226, 216, 0.7, 0.2, 'square');
  }
  sting(good: boolean) {
    if (this.ctx === null) return;
    const t = this.ctx.currentTime;
    if (good) {
      this.tone(t, 660, 660, 0.12, 0.15, 'triangle');
      this.tone(t + 0.12, 880, 880, 0.2, 0.15, 'triangle');
    } else {
      this.tone(t, 330, 320, 0.18, 0.12, 'triangle');
      this.tone(t + 0.16, 262, 250, 0.3, 0.12, 'triangle');
    }
  }
}