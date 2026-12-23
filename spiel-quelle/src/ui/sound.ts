// Alle Töne werden im Browser erzeugt (WebAudio): keine Audiodateien, nichts zum Nachladen.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let on = true;
let crowd: { gain: GainNode; filter: BiquadFilterNode; src: AudioBufferSourceNode } | null = null;

export function setSound(enabled: boolean) {
  on = enabled;
  if (master && ctx) master.gain.setTargetAtTime(on ? 0.7 : 0, ctx.currentTime, 0.03);
}

/** Muss beim ersten Tippen laufen: Browser erlauben Ton erst nach einer Eingabe */
export function unlockSound() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = on ? 0.7 : 0;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      let pink = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        pink = pink * 0.96 + w * 0.12;
        d[i] = pink + w * 0.12;
      }
    }
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  } catch {
    ctx = null; /* Gerät ohne WebAudio: Spiel läuft stumm */
  }
}

function tone(freq: number, at: number, dur: number, vol: number, type: OscillatorType = 'triangle', slideTo?: number) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(at: number, dur: number, vol: number, freq: number, q = 0.8, attack = 0.005) {
  if (!ctx || !master || !noiseBuf) return;
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 2);
  s.stop(t + dur + 0.02);
}

function whistle(at: number, dur: number) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + at;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.1, t + 0.02);
  g.gain.setValueAtTime(0.1, t + dur - 0.04);
  g.gain.linearRampToValueAtTime(0, t + dur);
  g.connect(master);
  // Die Kugel in der Pfeife lässt den Ton schnell trillern
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  lfo.frequency.value = 38;
  depth.gain.value = 130;
  lfo.connect(depth);
  for (const f of [2350, 2480]) {
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = f;
    depth.connect(o.frequency);
    o.connect(g);
    o.start(t);
    o.stop(t + dur);
  }
  lfo.start(t);
  lfo.stop(t + dur);
}

export const sfx = {
  tap: () => tone(620, 0, 0.06, 0.12),
  open: () => {
    noise(0, 0.12, 0.35, 900);
    [392, 523, 659, 784].forEach((f, i) => tone(f, 0.08 + i * 0.055, 0.35, 0.14));
  },
  deal: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.45, 0.2)),
  nodeal: () => {
    tone(220, 0, 0.3, 0.22, 'sawtooth', 110);
    noise(0, 0.15, 0.4, 260);
  },
  coin: () => {
    tone(988, 0, 0.1, 0.16, 'square');
    tone(1319, 0.07, 0.35, 0.14, 'square');
  },
  error: () => tone(180, 0, 0.18, 0.2, 'square', 140),
  win: () => [523, 523, 523, 659, 784, 1047].forEach((f, i) => tone(f, [0, 0.11, 0.22, 0.36, 0.5, 0.66][i], i === 5 ? 1 : 0.25, 0.22)),
  lose: () => [392, 370, 349, 294].forEach((f, i) => tone(f, i * 0.2, 0.4, 0.18)),
  kick: (hard: boolean) => {
    tone(hard ? 190 : 150, 0, hard ? 0.16 : 0.1, hard ? 0.7 : 0.35, 'sine', 48);
    noise(0, 0.05, hard ? 0.7 : 0.3, 1500);
  },
  tackle: () => noise(0, 0.2, 0.5, 600),
  save: () => {
    noise(0, 0.09, 0.9, 480);
    noise(0.1, 1.1, 0.5, 900, 0.6, 0.15);
  },
  post: () => {
    [830, 1490, 2310].forEach((f, i) => tone(f, 0, 0.7 - i * 0.15, 0.25 / (i + 1), 'sine'));
    noise(0.05, 1, 0.5, 700, 0.6, 0.12);
  },
  whistle: () => whistle(0, 0.45),
  finalWhistle: () => {
    whistle(0, 0.3);
    whistle(0.4, 0.3);
    whistle(0.8, 0.9);
  },
  goal: (mine: boolean) => {
    noise(0, 0.25, 0.5, 2600);
    noise(0.05, mine ? 3.4 : 1.6, mine ? 1.6 : 0.6, mine ? 950 : 480, 0.5, 0.25);
    if (mine) [262, 330, 392, 523].forEach((f) => tone(f, 0.12, 1.3, 0.09, 'sawtooth'));
  },
};

/** Stadion-Rauschen starten; level() macht es bei Torgefahr lauter */
export function startCrowd() {
  if (!ctx || !master || !noiseBuf || crowd) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 520;
  filter.Q.value = 0.5;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  src.connect(filter).connect(gain).connect(master);
  src.start();
  crowd = { gain, filter, src };
  crowdLevel(0.15);
}
export function crowdLevel(x: number) {
  if (!ctx || !crowd) return;
  crowd.gain.gain.setTargetAtTime(0.1 + x * 0.45, ctx.currentTime, 0.4);
  crowd.filter.frequency.setTargetAtTime(480 + x * 420, ctx.currentTime, 0.4);
}
export function stopCrowd() {
  if (!ctx || !crowd) return;
  const c = crowd;
  crowd = null;
  c.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
  c.src.stop(ctx.currentTime + 1.5);
}
