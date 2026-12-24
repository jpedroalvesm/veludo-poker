/**
 * Efeitos sonoros sintetizados na hora (Web Audio). Nenhum arquivo é carregado.
 * Os sons imitam materiais reais: papel deslizando, argila batendo, madeira e feltro.
 */
export class AudioEngine {
  constructor() {
    /** @type {AudioContext|null} */
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.7;
    this.last = {};
  }

  /** O navegador só libera áudio após um gesto do usuário. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const Ctx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
      this.ctx = new Ctx();
    } catch {
      return; // sem suporte: o jogo segue em silêncio
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume * 0.9;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    this.master.connect(limiter).connect(ctx.destination);

    // Sala pequena e acarpetada.
    const room = ctx.createConvolver();
    const length = Math.floor(ctx.sampleRate * 0.45);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4;
    }
    room.buffer = impulse;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.13;
    this.wet.connect(room).connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  }

  /** @param {{ sound: boolean, volume: number }} settings */
  configure({ sound, volume }) {
    this.enabled = sound;
    this.volume = volume;
    if (this.master) this.master.gain.setTargetAtTime(volume * 0.9, this.ctx.currentTime, 0.02);
  }

  /** @param {string} name @param {number} [param] intensidade ou quantidade */
  play(name, param = 1) {
    if (!this.enabled || !this.ctx || this.volume <= 0 || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] ?? -1) < 0.025) return; // evita empilhar sons idênticos
    this.last[name] = now;
    SOUNDS[name](this, now + 0.004, param);
  }

  // ------------------------------------------------ blocos de síntese

  out(gain, pan = 0) {
    const g = this.ctx.createGain();
    g.gain.value = gain;
    let node = g;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      node = /** @type {any} */ (p);
    }
    node.connect(this.master);
    node.connect(this.wet);
    return g;
  }

  /** Rajada de ruído filtrado. */
  hiss(t, { from, to = from, q = 1, attack = 0.004, decay = 0.08, gain = 0.3, type = 'bandpass', pan = 0 }) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = /** @type {BiquadFilterType} */ (type);
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(1, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    src.connect(filter).connect(env).connect(this.out(gain, pan));
    src.start(t, Math.random() * 0.8, attack + decay + 0.05);
  }

  /** Tom com decaimento, usado para corpos ressonantes. */
  tone(t, freq, { to = freq, decay = 0.1, gain = 0.2, type = 'sine', attack = 0.001, pan = 0 }) {
    const osc = this.ctx.createOscillator();
    osc.type = /** @type {OscillatorType} */ (type);
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + decay * 0.7);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(1, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    osc.connect(env).connect(this.out(gain, pan));
    osc.start(t);
    osc.stop(t + attack + decay + 0.03);
  }

  /** Duas fichas de argila se tocando: modos inarmônicos muito curtos. */
  chip(t, gain = 0.2, pan = 0) {
    const k = 0.93 + Math.random() * 0.14;
    this.tone(t, 2480 * k, { decay: 0.038, gain: gain * 0.5, pan });
    this.tone(t, 3970 * k, { decay: 0.026, gain: gain * 0.42, pan });
    this.tone(t, 5630 * k, { decay: 0.017, gain: gain * 0.3, pan });
    this.tone(t, 860 * k, { decay: 0.02, gain: gain * 0.35, pan });
    this.hiss(t, { from: 5200, q: 0.7, attack: 0.001, decay: 0.012, gain: gain * 0.6, pan });
  }

  /** Nota de vibrafone suave para avisos. */
  bell(t, freq, gain = 0.12, decay = 0.7) {
    this.tone(t, freq, { decay, gain, attack: 0.004 });
    this.tone(t, freq * 3.98, { decay: decay * 0.18, gain: gain * 0.25 });
    this.tone(t, freq * 2, { decay: decay * 0.4, gain: gain * 0.12 });
  }
}

/** @type {Record<string, (a: AudioEngine, t: number, param?: number) => void>} */
const SOUNDS = {
  shuffle(a, t) {
    for (let i = 0; i < 22; i++) {
      const at = t + i * 0.017 + Math.random() * 0.006;
      a.hiss(at, { from: 2600 + Math.random() * 1600, q: 1.6, attack: 0.001, decay: 0.016, gain: 0.1 + 0.07 * Math.sin((i / 22) * Math.PI) });
    }
    a.hiss(t + 0.44, { from: 1500, to: 3600, q: 0.8, attack: 0.05, decay: 0.12, gain: 0.1 });
    a.tone(t + 0.6, 170, { to: 110, decay: 0.05, gain: 0.12 });
  },
  deal(a, t, pan = 0) {
    a.hiss(t, { from: 1900, to: 5200, q: 0.9, attack: 0.014, decay: 0.075, gain: 0.2, pan });
    a.hiss(t + 0.075, { from: 900, q: 0.8, attack: 0.001, decay: 0.025, gain: 0.13, pan });
  },
  flip(a, t) {
    a.hiss(t, { from: 3200, to: 6400, q: 0.8, attack: 0.02, decay: 0.05, gain: 0.17 });
    a.hiss(t + 0.075, { from: 1250, q: 0.9, attack: 0.001, decay: 0.03, gain: 0.28 });
    a.tone(t + 0.075, 210, { to: 130, decay: 0.045, gain: 0.13 });
  },
  chips(a, t, count = 3) {
    const n = Math.max(2, Math.min(8, Math.round(count)));
    let at = t;
    for (let i = 0; i < n; i++) {
      a.chip(at, 0.26 * (0.65 + Math.random() * 0.5), (Math.random() - 0.5) * 0.3);
      at += 0.022 + Math.random() * 0.045;
    }
    a.tone(t, 190, { to: 120, decay: 0.06, gain: 0.09 });
  },
  pot(a, t) {
    a.hiss(t, { from: 700, to: 1700, q: 0.6, attack: 0.08, decay: 0.26, gain: 0.07 });
    for (let i = 0; i < 12; i++) a.chip(t + 0.03 + Math.random() * 0.34, 0.09 + Math.random() * 0.12, (Math.random() - 0.5) * 0.7);
  },
  check(a, t) {
    for (const [d, g] of [[0, 0.5], [0.115, 0.38]]) {
      a.tone(t + d, 168, { to: 92, decay: 0.075, gain: g });
      a.hiss(t + d, { from: 420, q: 0.8, attack: 0.001, decay: 0.03, gain: g * 0.6, type: 'lowpass' });
    }
  },
  fold(a, t) {
    a.hiss(t, { from: 2600, to: 900, q: 0.8, attack: 0.02, decay: 0.13, gain: 0.13 });
  },
  allin(a, t) {
    SOUNDS.chips(a, t, 8);
    a.hiss(t + 0.03, { from: 500, to: 1500, q: 0.6, attack: 0.1, decay: 0.25, gain: 0.09 });
    a.tone(t + 0.05, 98, { to: 62, decay: 0.5, gain: 0.26 });
  },
  turn(a, t) {
    a.bell(t, 659.3, 0.11, 0.5);
    a.bell(t + 0.11, 987.8, 0.09, 0.7);
  },
  tick(a, t) {
    a.tone(t, 1250, { decay: 0.03, gain: 0.13, type: 'triangle' });
    a.tone(t, 620, { decay: 0.045, gain: 0.1 });
  },
  win(a, t) {
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => a.bell(t + i * 0.085, f, 0.12, 0.9));
  },
  lose(a, t) {
    a.bell(t, 311.1, 0.1, 0.7);
    a.bell(t + 0.17, 233.1, 0.1, 1);
  },
  triumph(a, t) {
    [392, 523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => a.bell(t + i * 0.11, f, 0.13, 1.4));
    [523.3, 659.3, 784].forEach((f) => a.bell(t + 0.8, f, 0.1, 2));
  },
  level(a, t) {
    a.bell(t, 440, 0.1, 0.6);
    a.bell(t + 0.16, 440, 0.08, 0.9);
  },
  tap(a, t) {
    a.tone(t, 1750, { to: 1200, decay: 0.018, gain: 0.07, type: 'triangle' });
    a.hiss(t, { from: 3000, q: 1, attack: 0.001, decay: 0.01, gain: 0.05 });
  },
  toggle(a, t) {
    a.chip(t, 0.11);
  },
};
