import { CORE_BLAST } from './world.js?v=cp09';
import { blastAge, corePulse } from './rupture-fx.js?v=rupture01';

export class RuptureAudio {
  constructor(ctx) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.ratio.value = 6;
    this.master.connect(this.limiter);
    this.limiter.connect(ctx.destination);
    this.world = ctx.createBiquadFilter();
    this.world.type = 'lowpass';
    this.world.frequency.value = 20000;
    this.world.connect(this.master);
    this.sources = new Set();
    this.pulse = -1;
    this.event = '';
  }
  update(state, listener, muted, paused, volume=1) {
    const c = this.ctx, now = c.currentTime;
    const audible = !muted && !paused && c.state === 'running';
    const level=audible?volume:0;
    if (this.lastLevel !== level) {
      this.master.gain.setTargetAtTime(level, now, .018);
      this.lastLevel = level;
    }
    if (this.round !== state.round) {
      this.clear();
      this.round = state.round;
    }
    if (!audible) return;
    if (state.phase === 'armed' && Number.isFinite(state.core?.x)) {
      const { index } = corePulse(state.timeLeft);
      if (this.pulse !== index) {
        this.pulse = index;
        const gain = Math.max(.12, this.distance(state.core, listener, 32));
        const critical = state.timeLeft <= CORE_BLAST.warning;
        this.tone(critical ? 1180 : 740, critical ? 840 : 940, .11, gain * .085, 0, 'triangle');
        if (critical) this.tone(490, 395, .115, gain * .037, .032, 'sine');
      }
    }
    const event = state.detonation, age = blastAge(state);
    if (!event || age >= CORE_BLAST.aftermath || this.event === event.tick) return;
    this.event = event.tick;
    const gain = Math.max(.07, this.distance(event, listener, 78));
    const strength = event.impacts.find(p => p.id === listener.id)?.strength || 0;
    if (age < .45) {
      this.tone(87, 23, .8, gain * .42);
      this.noise('lowpass', 1120, .91, gain * .46, 0, .008);
      this.noise('bandpass', 190, .49, gain * .39, .055, .07);
      for (const [delay, volume] of [[.16,.21],[.31,.12],[.49,.055]])
        this.noise('lowpass', 790, .47, gain * volume, delay, .019);
      for (const [i, frequency] of [1450,2610,820,1910,3520,1270].entries()) {
        const delay = .17 + i * .091;
        this.noise('bandpass', frequency, .085, gain * .24, delay, .006);
        this.tone(frequency * .91, frequency * .52, .082, gain * .034, delay, 'triangle');
      }
    }
    this.noise('bandpass', 620, Math.min(3.9, CORE_BLAST.aftermath - age), gain * .10, 0, .18);
    this.noise('highpass', 1730, Math.min(2.6, CORE_BLAST.aftermath - age), gain * .045, .1, .14);
    if (strength > .12 && age < 1.45) {
      const duration = 1.9 - age;
      this.world.frequency.cancelScheduledValues(now);
      this.world.frequency.setValueAtTime(1800 - strength * 1300, now);
      this.world.frequency.exponentialRampToValueAtTime(20000, now + duration);
      this.tone(2680, 2210, duration, strength * .061, .025, 'sine');
    }
  }
  distance(origin, listener, radius) {
    return Math.max(0, 1 - Math.hypot(origin.x - listener.x, origin.z - listener.z) / radius) ** 1.3;
  }
  play(source, length, gain, delay, attack, filter = null) {
    if (length <= .025 || gain <= 0) return;
    const t = this.ctx.currentTime + delay;
    const envelope = this.ctx.createGain();
    envelope.gain.setValueAtTime(.0001, t);
    envelope.gain.exponentialRampToValueAtTime(Math.max(.0002, gain), t + Math.min(attack, length * .2));
    envelope.gain.exponentialRampToValueAtTime(.0001, t + length);
    if (filter) {
      source.connect(filter);
      filter.connect(envelope);
    } else source.connect(envelope);
    envelope.connect(this.master);
    this.sources.add(source);
    source.onended = () => {
      source.disconnect();
      filter?.disconnect();
      envelope.disconnect();
      this.sources.delete(source);
    };
    source.start(t);
    source.stop(t + length + .015);
  }
  tone(from, to, duration, gain, delay = 0, wave = 'sine') {
    const osc = this.ctx.createOscillator(), t = this.ctx.currentTime + delay;
    osc.type = wave;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    this.play(osc, duration, gain, delay, .015);
  }
  noise(type, frequency, duration, gain, delay, attack) {
    const ctx = this.ctx;
    if (!this.buffer) {
      this.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = this.buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    src.buffer = this.buffer;
    src.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    this.play(src, duration, gain, delay, attack, filter);
  }
  clear() {
    for (const source of this.sources) source.stop();
    this.sources.clear();
    const now = this.ctx.currentTime;
    this.world.frequency.cancelScheduledValues(now);
    this.world.frequency.setValueAtTime(20000, now);
    this.pulse = -1;
    this.event = '';
  }
  dispose() {
    this.clear();
    this.master.disconnect();
    this.limiter.disconnect();
    this.world.disconnect();
  }
}
