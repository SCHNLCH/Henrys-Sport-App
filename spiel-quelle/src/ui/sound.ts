// Fußball klingt aus echten Aufnahmen (src/audio, Herkunft in docs/QUELLEN.md). Nur die Töne der Menüs erzeugt der Browser selbst.
import { decodeClips, type Clip } from './clips';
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
    if (hard) play(any('schuss1', 'schuss2', 'schuss3'), 1, 0.06);
    else play(any('pass1', 'pass2', 'pass3'), 0.55, 0.08);
  },
  /** Ball am Fuß: leise Berührung bei der Annahme */
  touch: () => play(any('pass1', 'pass2', 'pass3'), 0.22, 0.1, 0.85),
  /** Taktgeber beim Mannschaftslauf: Holz auf Holz */
  tick: (good: boolean) => {
    tone(good ? 1180 : 820, 0, 0.05, good ? 0.4 : 0.2, 'triangle', good ? 900 : 700);
    if (good) noise(0, 0.02, 0.25, 2600);
  },
  /** Aufprall auf dem Rasen */
  bounce: (v: number, soft: number) => play(any('pass1', 'pass2', 'pass3'), Math.min(0.4, v * 0.035) * (1 - soft * 0.6), 0.08, 0.75),
  /** Handball: Wurf, Fangen, Prellen auf Holz, quietschende Schuhe */
  throwBall: (hard: boolean) => noise(0, hard ? 0.16 : 0.1, hard ? 0.5 : 0.22, hard ? 1300 : 900),
  catchBall: () => {
    play(any('pass1', 'pass2', 'pass3'), 0.42, 0.08, 0.8);
    noise(0, 0.04, 0.16, 1500);
  },
  dribble: (v: number) => {
    tone(118, 0, 0.11, Math.min(0.34, v * 0.055), 'sine', 74);
    noise(0, 0.03, Math.min(0.14, v * 0.022), 700);
  },
  squeak: () => tone(1500 + Math.random() * 500, 0, 0.07, 0.05, 'triangle', 2300),
  tackle: (wet = 0) => play('graetsche', 0.75 + wet * 0.2, 0.08),
  save: () => {
    play('pass2', 0.8, 0.05, 0.7);
    play('ooh', 0.8, 0.03, 1, 0.15);
  },
  post: () => {
    play('pfosten', 0.95, 0.03);
    play('ooh', 1, 0.03, 1, 0.12);
  },
  whistle: () => play('pfiff-kurz', 0.34, 0.02),
  finalWhistle: () => {
    play('pfiff-kurz', 0.34, 0.01);
    play('pfiff-kurz', 0.34, 0.01, 1, 0.55);
    play('pfiff-lang', 0.36, 0.01, 1, 1.1);
  },
  goal: (mine: boolean) => {
    play('netz', 0.7, 0.05);
    // Tor für mich: das Stadion tobt. Gegentor: Raunen, nur der Gästeblock jubelt.
    if (mine) play(any('tor1', 'tor2', 'tor3'), 1.5, 0.02, 1, 0.1);
    else {
      play('ooh', 0.7, 0.03, 0.92, 0.1);
      play('tor3', 0.35, 0.02, 1, 0.3);
    }
  },
};

// ---------------- Stadion aus echten Aufnahmen ----------------

let clips: Partial<Record<Clip, AudioBuffer>> = {};
let loading: Promise<void> | null = null;
const any = <T,>(...x: T[]) => x[Math.floor(Math.random() * x.length)];

/** Schon beim Laden des Stadions holen, damit zum Anpfiff alles da ist */
export function warmCrowd() {
  loading ??= decodeClips()
    .then((c) => {
      clips = c;
    })
    .catch(() => {
      loading = null; /* ohne Netz: beim nächsten Spiel neu versuchen */
    });
}

/** vary: jede Wiederholung klingt ein wenig anders */
function play(name: Clip, vol: number, vary = 0.04, rate = 1, at = 0) {
  const b = clips[name];
  if (!ctx || !master || !b) return warmCrowd();
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 2 * vary);
  const g = ctx.createGain();
  g.gain.value = vol;
  s.connect(g).connect(master);
  s.start(ctx.currentTime + at);
}

interface Loop { gain: GainNode; stop: () => void }
interface Crowd { bed: Loop | null; far: Loop | null; rain: Loop | null; next: number; hot: number; level: number }
let crowd: Crowd | null = null;

/** Schleife ohne hörbare Naht: zwei Abspieler blenden sich ineinander */
function loop(name: Clip, rate: number, fade: number): Loop | null {
  const b = clips[name];
  if (!ctx || !master || !b) return null;
  const c = ctx;
  const gain = c.createGain();
  gain.gain.value = 0;
  gain.connect(master);
  // Anfang und Ende der Aufnahme sind ein- und ausgeblendet: weglassen
  const cut = 0.4;
  const long = (b.duration - cut * 2) / rate;
  const live = new Set<AudioBufferSourceNode>();
  let at = c.currentTime;
  const next = () => {
    while (at < c.currentTime + 3) {
      const s = c.createBufferSource();
      s.buffer = b;
      s.playbackRate.value = rate;
      const g = c.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(1, at + fade);
      g.gain.setValueAtTime(1, at + long - fade);
      g.gain.linearRampToValueAtTime(0, at + long);
      s.connect(g).connect(gain);
      s.start(at, cut, b.duration - cut * 2);
      live.add(s);
      s.onended = () => live.delete(s);
      at += long - fade;
    }
  };
  next();
  const timer = setInterval(() => {
    if (at < c.currentTime) at = c.currentTime + 0.05; // Tab war im Hintergrund
    next();
  }, 1000);
  return {
    gain,
    stop: () => {
      clearInterval(timer);
      gain.gain.setTargetAtTime(0, c.currentTime, 0.25);
      live.forEach((s) => s.stop(c.currentTime + 1.5));
    },
  };
}

/** Stadion starten, sobald die Aufnahmen da sind */
export function startCrowd() {
  if (!ctx || !master || crowd) return;
  const c: Crowd = { bed: null, far: null, rain: null, next: ctx.currentTime + 14, hot: 0, level: 0.15 };
  crowd = c;
  warmCrowd();
  void loading?.then(() => {
    if (crowd !== c) return;
    c.bed = loop('kurve', 1, 1.5);
    c.far = loop('kurve', 0.83, 2); // tiefer und langsamer: die Gegenseite
    c.rain = loop('regen', 1, 1);
    play('anpfiff', 0.8);
    crowdLevel(c.level);
  });
}

/** x = Torgefahr 0..1. Regen prasselt, Schnee dämpft alles. */
export function crowdLevel(x: number, rain = 0, snow = 0) {
  if (!ctx || !crowd) return;
  const t = ctx.currentTime;
  const to = (l: Loop | null, v: number, k = 0.6) => l?.gain.gain.setTargetAtTime(v, t, k);
  const soft = 1 - snow * 0.35;
  to(crowd.bed, (0.22 + x * 0.6) * soft);
  to(crowd.far, (0.3 + x * 0.25) * soft);
  to(crowd.rain, rain * 0.3, 1.5);
  // Angriff läuft: die Leute stehen auf
  if (x > 0.62 && crowd.level <= 0.62 && t > crowd.hot) {
    play(any('raunen1', 'raunen2', 'raunen3'), 0.75);
    crowd.hot = t + 7;
  }
  crowd.level = x;
  // ab und zu stimmt die Kurve etwas an
  if (t > crowd.next) {
    play('gesang', 0.5);
    crowd.next = t + 28 + Math.random() * 25;
  }
}

export function stopCrowd() {
  if (!crowd) return;
  for (const l of [crowd.bed, crowd.far, crowd.rain]) l?.stop();
  crowd = null;
}
