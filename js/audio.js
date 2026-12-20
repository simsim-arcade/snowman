// 소리는 전부 Web Audio로 실시간 합성 (녹음 파일 없음)
// 뽀득 발소리 · 눈 굴리는 소리 · 꾹꾹 뭉치기 · 쿵 올리기 · 퍽 · 바람 · 작은 새
const rand = (a, b) => a + Math.random() * (b - a);

export class AudioEngine {
  constructor() {
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    // 공용 소음 버퍼 (3초)
    const len = ctx.sampleRate * 3;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // 갈색 소음 (바람용)
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brown.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.startAmbience();
    this.startRoll();
  }
  resume() { if (this.ctx.state !== 'running') this.ctx.resume(); }
  get now() { return this.ctx.currentTime; }

  out(pan = 0, gain = 1) {
    const g = this.ctx.createGain(); g.gain.value = gain;
    if (this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p).connect(this.master); }
    else g.connect(this.master);
    return g;
  }
  // 아주 짧은 소음 조각 하나
  grain(t, dest, { freq = 2500, q = 1.2, dur = 0.008, gain = 0.3, type = 'bandpass' } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.0015); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, rand(0, 2.8), dur + 0.02);
  }
  // 뽀득: 눈이 눌리며 잘게 부서지는 소리 + 밑에 깔리는 둔탁한 발 디딤
  footstep(pan = 0, strength = 1, soft = 0) {
    const t = this.now + 0.005, dest = this.out(pan, 0.55 * strength);
    const n = Math.round(rand(16, 26) * (1 - soft * 0.5));
    const span = rand(0.12, 0.18);
    for (let i = 0; i < n; i++) {
      const k = Math.pow(Math.random(), 1.6);   // 앞쪽에 몰림
      this.grain(t + k * span, dest, { freq: rand(1400, 4200) * (1 - soft * 0.4), q: rand(0.8, 2.2), dur: rand(0.004, 0.012), gain: rand(0.12, 0.38) * (1 - k * 0.6) });
    }
    // 뽀드득 (추운 날 눈 소리): 짧게 끽
    if (Math.random() < 0.55 && !soft) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
      o.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 3;
      const st = t + rand(0.02, 0.06), base = rand(520, 820);
      o.frequency.setValueAtTime(base, st);
      for (let i = 1; i <= 6; i++) o.frequency.setValueAtTime(base * rand(0.85, 1.2), st + i * 0.012);
      g.gain.setValueAtTime(0, st); g.gain.linearRampToValueAtTime(0.05, st + 0.01); g.gain.exponentialRampToValueAtTime(0.001, st + 0.08);
      o.connect(f).connect(g).connect(dest); o.start(st); o.stop(st + 0.1);
    }
    this.thump(t, dest, 0.35, 180);
  }
  thump(t, dest, gain = 0.5, freq = 140, dur = 0.12) {
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq * 2.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(dest); src.start(t, rand(0, 2.5), dur + 0.05);
    const o = this.ctx.createOscillator(), og = this.ctx.createGain();
    o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.5, t + dur);
    og.gain.setValueAtTime(gain * 0.6, t); og.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(og).connect(dest); o.start(t); o.stop(t + dur + 0.02);
  }
  // 꾹꾹: 장갑으로 눈을 다지는 소리
  pat(strength = 1) {
    const t = this.now + 0.005, dest = this.out(rand(-0.2, 0.2), 0.7 * strength);
    for (let i = 0; i < 10; i++) this.grain(t + Math.random() * 0.06, dest, { freq: rand(900, 2600), q: 1, dur: rand(0.006, 0.014), gain: rand(0.1, 0.25) });
    this.thump(t, dest, 0.5, 120, 0.1);
  }
  // 쿵: 눈덩이를 올려놓음 / 내려놓음
  thud(size = 0.3) {
    const t = this.now + 0.005, dest = this.out(0, 0.6 + size);
    this.thump(t, dest, 0.9, 110 - size * 60, 0.25);
    for (let i = 0; i < 26; i++) this.grain(t + Math.pow(Math.random(), 2) * 0.2, dest, { freq: rand(700, 2400), q: 1, dur: rand(0.006, 0.02), gain: rand(0.08, 0.22) });
  }
  // 퍽: 소품을 눈에 꽂음
  poke(kind) {
    const t = this.now + 0.005, dest = this.out(0, 0.6);
    const hard = kind === 'coal';
    for (let i = 0; i < (hard ? 6 : 12); i++) this.grain(t + Math.random() * 0.05, dest, { freq: rand(1500, 3500), q: 1.4, dur: rand(0.005, 0.012), gain: rand(0.1, 0.25) });
    this.thump(t, dest, hard ? 0.25 : 0.4, hard ? 300 : 180, 0.08);
  }
  // 집기 (톡)
  pick() {
    const t = this.now + 0.005, dest = this.out(0.2, 0.35);
    this.thump(t, dest, 0.3, 420, 0.05);
  }
  whoosh() {
    const t = this.now, dest = this.out(0, 0.4);
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.5;
    f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.15); f.frequency.exponentialRampToValueAtTime(600, t + 0.35);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    src.connect(f).connect(g).connect(dest); src.start(t, 0, 0.5);
  }
  splat(pan = 0, dist = 3) {
    const t = this.now + 0.005, dest = this.out(pan, Math.min(1, 2.5 / Math.max(1, dist)));
    for (let i = 0; i < 30; i++) this.grain(t + Math.pow(Math.random(), 2) * 0.12, dest, { freq: rand(800, 3200), q: 0.9, dur: rand(0.006, 0.02), gain: rand(0.1, 0.3) });
    this.thump(t, dest, 0.5, 160, 0.1);
  }
  strain() {   // 끙: 너무 무거움 (낮게 흔들리는 숨)
    const t = this.now, dest = this.out(0, 0.35);
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 4;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.12); g.gain.linearRampToValueAtTime(0.35, t + 0.5); g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    src.connect(f).connect(g).connect(dest); src.start(t, 0, 0.9);
  }
  shutter() {
    const t = this.now, dest = this.out(0, 0.5);
    this.grain(t, dest, { freq: 3000, q: 0.7, dur: 0.02, gain: 0.6 });
    this.grain(t + 0.07, dest, { freq: 2200, q: 0.7, dur: 0.03, gain: 0.5 });
    this.thump(t + 0.07, dest, 0.2, 300, 0.05);
  }

  // 굴리는 소리: 계속 도는 소음 + 속도에 맞춰 잘게 부서지는 소리
  startRoll() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    this.rollFilter = ctx.createBiquadFilter(); this.rollFilter.type = 'bandpass'; this.rollFilter.frequency.value = 700; this.rollFilter.Q.value = 0.8;
    this.rollGain = ctx.createGain(); this.rollGain.gain.value = 0;
    src.connect(this.rollFilter).connect(this.rollGain).connect(this.master); src.start();
    this.rollDest = this.out(0, 0.5);
    this.rollAcc = 0;
  }
  roll(dt, speed, size, thin) {
    const t = this.now;
    const target = Math.min(1, speed * 1.6) * (0.08 + size * 0.25);
    this.rollGain.gain.setTargetAtTime(target, t, 0.08);
    this.rollFilter.frequency.setTargetAtTime(thin ? 1100 : 900 - size * 900, t, 0.1);
    this.rollAcc += dt * speed * 60;
    while (this.rollAcc > 1) {
      this.rollAcc -= 1;
      this.grain(t + Math.random() * 0.03, this.rollDest, { freq: rand(900, 3000) * (1 - size * 0.4), q: 1.2, dur: rand(0.004, 0.012), gain: rand(0.06, 0.2) * (0.6 + size) });
    }
  }

  startAmbience() {
    const ctx = this.ctx;
    // 바람: 갈색 소음 → 저역 통과, 세기가 천천히 오르내림
    const src = ctx.createBufferSource(); src.buffer = this.brown; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.12;
    src.connect(f).connect(this.windGain).connect(this.master); src.start();
    this.windF = f;
    // 높은 바람 소리 (나뭇가지 사이)
    const src2 = ctx.createBufferSource(); src2.buffer = this.noise; src2.loop = true;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 900; f2.Q.value = 0.6;
    this.windHi = ctx.createGain(); this.windHi.gain.value = 0.01;
    src2.connect(f2).connect(this.windHi).connect(this.master); src2.start();
    this.birdTimer = rand(4, 9);
    this.windT = 0;
  }
  ambience(dt) {
    this.windT += dt;
    const w = 0.5 + 0.3 * Math.sin(this.windT * 0.21) + 0.2 * Math.sin(this.windT * 0.53 + 1);
    const t = this.now;
    this.windGain.gain.setTargetAtTime(0.06 + w * 0.12, t, 0.5);
    this.windF.frequency.setTargetAtTime(300 + w * 300, t, 0.5);
    this.windHi.gain.setTargetAtTime(0.004 + Math.max(0, w - 0.6) * 0.04, t, 0.5);
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) { this.birdTimer = rand(6, 16); this.bird(); }
  }
  // 박새처럼 짧게 두세 번 (멀리서)
  bird() {
    const ctx = this.ctx, dest = this.out(rand(-0.8, 0.8), rand(0.03, 0.06));
    let t = this.now + 0.05;
    const n = Math.floor(rand(2, 5)), base = rand(3600, 5200);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(base * (i % 2 ? 0.78 : 1), t);
      o.frequency.exponentialRampToValueAtTime(base * (i % 2 ? 0.7 : 1.08), t + 0.07);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o.connect(g).connect(dest); o.start(t); o.stop(t + 0.12);
      t += rand(0.11, 0.17);
    }
  }
}
