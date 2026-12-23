// Alle Töne werden im Browser erzeugt (WebAudio): keine Audiodateien, nichts zum Nachladen.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let on = true;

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

function noise(at: number, dur: number, vol: number, freq: number, q = 0.8, attack = 0.005, echo = false) {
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
  s.connect(f).connect(g).connect((echo && hall) || master);
  s.start(t, Math.random() * 2);
  s.stop(t + dur + 0.02);
}

/** Pfeife: zwei hohe Töne, die Kugel darin lässt sie flattern, dazu Atemgeräusch und Stadionhall */
function whistle(at: number, dur: number) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + at;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.11, t + 0.025);
  g.gain.setValueAtTime(0.11, t + dur - 0.05);
  g.gain.linearRampToValueAtTime(0, t + dur);
  const flutter = ctx.createGain();
  flutter.gain.value = 0.65;
  const lfo = ctx.createOscillator();
  lfo.frequency.setValueAtTime(24, t);
  lfo.frequency.linearRampToValueAtTime(33, t + dur);
  const depth = ctx.createGain();
  depth.gain.value = 0.35;
  lfo.connect(depth).connect(flutter.gain);
  flutter.connect(g);
  g.connect(master);
  if (hall) g.connect(hall);
  [[2790, 1], [3110, 0.6], [5600, 0.12]].forEach(([f, v]) => {
    const o = ctx!.createOscillator();
    const og = ctx!.createGain();
    og.gain.value = v;
    o.frequency.setValueAtTime(f * 0.96, t);
    o.frequency.linearRampToValueAtTime(f, t + 0.04);
    o.connect(og).connect(flutter);
    o.start(t);
    o.stop(t + dur);
  });
  lfo.start(t);
  lfo.stop(t + dur);
  noise(at, dur, 0.05, 3000, 3, 0.03);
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
    // dumpfer Schlag auf Leder: tiefer Ton, kurzer Knall, bei Schüssen Nachhall im Stadion
    tone(hard ? 165 : 130, 0, hard ? 0.13 : 0.08, hard ? 0.85 : 0.4, 'sine', 52);
    noise(0, 0.028, hard ? 0.8 : 0.35, 950, 0.7, 0.001);
    noise(0, 0.05, hard ? 0.35 : 0.12, 320, 0.8, 0.001);
    if (hard) noise(0.02, 0.35, 0.05, 700, 0.5, 0.01, true);
  },
  /** Taktgeber beim Mannschaftslauf: Holz auf Holz */
  tick: (good: boolean) => {
    tone(good ? 1180 : 820, 0, 0.05, good ? 0.4 : 0.2, 'triangle', good ? 900 : 700);
    if (good) noise(0, 0.02, 0.25, 2600);
  },
  /** Aufprall auf dem Rasen */
  bounce: (v: number, soft: number) => {
    tone(105, 0, 0.07, Math.min(0.35, v * 0.04) * (1 - soft * 0.6), 'sine', 50);
    noise(0, 0.03, Math.min(0.2, v * 0.02), 500 + soft * 300);
  },
  tackle: (wet = 0) => {
    noise(0, 0.32, 0.32, 700 + wet * 900, 0.5, 0.03);
    noise(0.05, 0.05, 0.45, 260, 0.9);
    if (wet > 0.4) noise(0.03, 0.4, 0.22, 3800, 0.4, 0.05);
  },
  save: () => {
    noise(0, 0.045, 0.9, 420, 0.8, 0.001);
    tone(120, 0, 0.09, 0.5, 'sine', 60);
    choir('ooh', 0.55, 0.12);
  },
  post: () => {
    [412, 1130, 2210, 3480].forEach((f, i) => tone(f, 0, 1.1 - i * 0.22, 0.24 / (i + 1), 'sine'));
    noise(0, 0.03, 0.6, 1800, 0.8, 0.001);
    choir('ooh', 0.8, 0.1);
  },
  whistle: () => whistle(0, 0.45),
  finalWhistle: () => {
    whistle(0, 0.3);
    whistle(0.4, 0.3);
    whistle(0.8, 0.9);
  },
  goal: (mine: boolean) => {
    noise(0, 0.3, 0.3, 3600, 0.5, 0.01); // Netz
    choir('roar', mine ? 1.15 : 0.45, 0.12);
    if (mine) horn(1.1);
  },
};

// ---------------- Stadion: Fankurve aus vielen einzelnen Stimmen ----------------

let hall: ConvolverNode | null = null;
type Voice = 'murmur' | 'ooh' | 'roar' | 'chant' | 'clap';
const voices: Partial<Record<Voice, AudioBuffer>> = {};
let building: Promise<void> | null = null;

/** Mundstellungen: Resonanzen der Vokale in Hertz */
const VOWELS = { a: [740, 1180, 2600], o: [470, 820, 2500], e: [530, 1750, 2550], u: [330, 760, 2350] };
type Vowel = keyof typeof VOWELS;

/** Eine Stimme: Stimmbänder (Sägezahn) durch die Resonanzen des Mundes, mit eigenem Zittern */
function voice(c: OfflineAudioContext, out: AudioNode, v: Vowel, at: number, dur: number, f0: number, vol: number, bend: [number, number] = [1, 1]) {
  const o = c.createOscillator();
  o.type = 'sawtooth';
  const n = Math.max(3, Math.ceil(dur / 0.12));
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const f = f0 * (bend[0] + (bend[1] - bend[0]) * k) * (1 + (Math.random() - 0.5) * 0.05);
    if (i) o.frequency.linearRampToValueAtTime(f, at + k * dur);
    else o.frequency.setValueAtTime(f, at);
  }
  const g = c.createGain();
  const rise = Math.min(0.25, dur * 0.25) * (0.5 + Math.random());
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + rise);
  g.gain.setValueAtTime(vol, at + dur * 0.6);
  g.gain.linearRampToValueAtTime(0, at + dur);
  const throat = 0.88 + Math.random() * 0.3;
  const pan = c.createStereoPanner();
  pan.pan.value = Math.random() * 1.8 - 0.9;
  VOWELS[v].forEach((f, i) => {
    const b = c.createBiquadFilter();
    b.type = 'bandpass';
    b.frequency.value = f * throat;
    b.Q.value = [6, 8, 9][i];
    const a = c.createGain();
    a.gain.value = [1, 0.55, 0.16][i];
    o.connect(b).connect(a).connect(g);
  });
  g.connect(pan).connect(out);
  o.start(at);
  o.stop(at + dur);
}

/** Nachhall eines großen, halb offenen Stadions */
function hallBuffer(c: BaseAudioContext) {
  const len = Math.floor(c.sampleRate * 1.9);
  const b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < len; i++) {
      const t = i / c.sampleRate;
      low += ((Math.random() * 2 - 1) - low) * (0.5 * Math.exp(-t * 1.6) + 0.06);
      d[i] = low * Math.exp(-t * 3.1) * (t < 0.03 ? t / 0.03 : 1);
    }
  }
  return b;
}

const male = () => 105 + Math.random() * 75;
const anyone = () => (Math.random() < 0.72 ? male() : 200 + Math.random() * 90);

async function record(seconds: number, loop: number, fill: (c: OfflineAudioContext, out: AudioNode) => void): Promise<AudioBuffer> {
  const rate = 24000; // aus der Ferne fehlen die Höhen ohnehin
  const c = new OfflineAudioContext(2, Math.ceil((seconds + loop) * rate), rate);
  const out = c.createGain();
  const far = c.createBiquadFilter();
  far.type = 'lowpass';
  far.frequency.value = 3400;
  const wet = c.createConvolver();
  wet.buffer = hallBuffer(c);
  const dry = c.createGain();
  dry.gain.value = 0.35;
  out.connect(far);
  far.connect(dry).connect(c.destination);
  far.connect(wet).connect(c.destination);
  fill(c, out);
  const b = await c.startRendering();
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) for (const v of b.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
  // Schleifen: das Ende in den Anfang blenden, damit keine Naht zu hören ist
  const n = Math.floor(loop * rate);
  const cut = loop ? c.createBuffer(2, b.length - n, rate) : b;
  for (let ch = 0; ch < 2; ch++) {
    const s = b.getChannelData(ch);
    const d = cut.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const k = i < n ? i / n : 1;
      d[i] = ((loop && i < n ? s[i] * Math.sqrt(k) + s[d.length + i] * Math.sqrt(1 - k) : s[i]) / (peak || 1)) * 0.9;
    }
  }
  return cut;
}

function buildVoices(): Promise<void> {
  const R = Math.random;
  const vow = (s: string) => s[Math.floor(R() * s.length)] as Vowel;
  return (building ??= (async () => {
    voices.ooh = await record(2.6, 0, (c, o) => {
      for (let i = 0; i < 70; i++) voice(c, o, i % 3 ? 'o' : 'u', R() * 0.22, 1.1 + R() * 0.8, anyone() * 1.35, 0.05, [1.12, 0.72]);
    });
    voices.roar = await record(6, 0, (c, o) => {
      for (let i = 0; i < 110; i++) voice(c, o, vow('aaaeo'), R() * 0.35, 1.8 + R() * 3.2, anyone() * (1.7 + R() * 0.5), 0.05, [0.8, 1.04]);
      for (let i = 0; i < 60; i++) voice(c, o, vow('aeo'), 1.2 + R() * 3, 0.4 + R() * 0.8, anyone() * 1.8, 0.05, [0.9, 1.15]);
    });
    voices.murmur = await record(9, 1.2, (c, o) => {
      // durcheinander redende Menge, vereinzelte Rufe
      for (let i = 0; i < 420; i++) voice(c, o, vow('aoeu'), R() * 9.8, 0.14 + R() * 0.32, anyone(), 0.03, [1.05, 0.92]);
      for (let i = 0; i < 9; i++) voice(c, o, vow('aeo'), R() * 9, 0.4 + R() * 0.5, anyone() * 1.7, 0.07, [0.95, 1.1]);
    });
    voices.chant = await record(8, 0, (c, o) => {
      // Fangesang ohne Worte, eigene kleine Melodie, leicht versetzt gesungen
      const line = [[0, 0, 0.55], [0.6, 0, 0.55], [1.2, 5, 0.9], [2.2, 4, 0.45], [2.7, 2, 0.45], [3.2, 0, 1], [4.4, 0, 0.55], [5, 2, 0.55], [5.6, 4, 0.9], [6.6, 0, 1.1]];
      for (let i = 0; i < 34; i++) {
        const base = (i % 4 ? 147 : 294) * (1 + (R() - 0.5) * 0.035);
        const late = R() * 0.09;
        for (const [t, semi, d] of line) voice(c, o, semi % 2 ? 'e' : 'o', t + late, d, base * 2 ** (semi / 12), 0.05);
      }
    });
    voices.clap = await record(2.4, 0, (c, o) => {
      const n = c.createBuffer(1, 1200, c.sampleRate);
      const d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (R() * 2 - 1) * Math.exp(-i / 130);
      for (const beat of [0.05, 0.45, 0.85, 1.05, 1.25])
        for (let i = 0; i < 40; i++) {
          const s = c.createBufferSource();
          s.buffer = n;
          const f = c.createBiquadFilter();
          f.type = 'bandpass';
          f.frequency.value = 900 + R() * 1500;
          const g = c.createGain();
          g.gain.value = 0.2;
          s.connect(f).connect(g).connect(o);
          s.start(beat + R() * 0.05);
        }
    });
  })().catch(() => {}));
}

/** Schon beim Laden des Stadions rechnen, damit zum Anpfiff alles da ist */
export const warmCrowd = () => void buildVoices();

/** Einen Chor einmal abspielen */
function choir(name: Voice, vol: number, at = 0) {
  const b = voices[name];
  if (!ctx || !master || !b) return;
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.playbackRate.value = 0.97 + Math.random() * 0.07;
  const g = ctx.createGain();
  g.gain.value = vol;
  s.connect(g).connect(master);
  s.start(ctx.currentTime + at);
}

/** Presslufthorn aus der Kurve */
function horn(at: number) {
  if (!ctx || !hall) return;
  const t = ctx.currentTime + at;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.035, t + 0.05);
  g.gain.setValueAtTime(0.035, t + 0.9);
  g.gain.linearRampToValueAtTime(0, t + 1.05);
  g.connect(hall);
  for (const f of [311, 370, 415]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(g);
    o.start(t);
    o.stop(t + 1.1);
  }
}

/** Stadion starten. Bis die Stimmen gerechnet sind (kurz nach dem Laden), ist es noch still. */
export function startCrowd() {
  if (!ctx || !master || !noiseBuf || crowd) return;
  if (!hall) {
    hall = ctx.createConvolver();
    hall.buffer = hallBuffer(ctx);
    hall.connect(master);
  }
  const loop = (buf: AudioBuffer, type: BiquadFilterType, freq: number) => {
    const src = ctx!.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx!.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx!.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(master!);
    src.start(0, Math.random() * 2);
    return { src, gain, filter };
  };
  const c: Crowd = { bed: loop(noiseBuf, 'lowpass', 420), rain: loop(noiseBuf, 'highpass', 2400), talk: null, next: ctx.currentTime + 9 };
  crowd = c;
  void buildVoices().then(() => {
    if (crowd === c && voices.murmur) c.talk = loop(voices.murmur, 'lowpass', 2600);
  });
  crowdLevel(0.15);
}
type Loop = { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode };
interface Crowd { bed: Loop; rain: Loop; talk: Loop | null; next: number }
let crowd: Crowd | null = null;

/** x = Torgefahr 0..1. Regen prasselt, Schnee dämpft alles. */
export function crowdLevel(x: number, rain = 0, snow = 0) {
  if (!ctx || !crowd) return;
  const t = ctx.currentTime;
  const to = (p: AudioParam, v: number, k = 0.5) => p.setTargetAtTime(v, t, k);
  to(crowd.bed.gain.gain, 0.1 + x * 0.16);
  to(crowd.rain.gain.gain, rain * 0.13, 1.5);
  if (crowd.talk) {
    to(crowd.talk.gain.gain, 0.2 + x * 0.42);
    to(crowd.talk.filter.frequency, (1700 + x * 1500) * (1 - snow * 0.45));
  }
  // ab und zu stimmt die Kurve etwas an
  if (t > crowd.next && voices.chant) {
    choir(Math.random() < 0.6 ? 'chant' : 'clap', 0.26);
    crowd.next = t + 11 + Math.random() * 16;
  }
}
export function stopCrowd() {
  if (!ctx || !crowd) return;
  const c = crowd;
  crowd = null;
  for (const l of [c.bed, c.rain, c.talk]) {
    if (!l) continue;
    l.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    l.src.stop(ctx.currentTime + 1.5);
  }
}
