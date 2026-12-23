// Übungsspiele: Nur wer übt, verbessert seine Spieler. Reine Regeln ohne Bild; alle Übungen laufen auf einem SoccerState,
// damit dieselbe 3D-Szene sie zeigen kann.
import { createSoccer, PITCH, type SoccerEvent, type SoccerState } from './soccer';
import { improve, type Skill, type SquadMember, type Team, valueOf } from './team';

export type DrillId = 'elfmeter' | 'parade' | 'passen' | 'zirkel' | 'lauf';
export const DRILLS: { id: DrillId; name: string; gain: string; skills: Skill[]; team?: boolean; rounds: number; how: string }[] = [
  { id: 'elfmeter', name: 'Elfmeter schießen', gain: 'Schuss', skills: ['schuss'], rounds: 5, how: 'Halte den Finger aufs Tor und ziele. Der Zielkreis wackelt: Lass im richtigen Moment los. Zielst du zu lange, ahnt der Torwart die Ecke.' },
  { id: 'parade', name: 'Schüsse halten', gain: 'Abwehr und Paraden', skills: ['abwehr'], rounds: 6, how: 'Warte auf den Schuss. Tippe dann schnell auf den roten Kreis im Tor, bevor der Ball da ist.' },
  { id: 'passen', name: 'Passen', gain: 'Geschick', skills: ['pass'], rounds: 8, how: 'Ziele mit dem Joystick auf den Mitspieler mit dem weißen Ring und drücke Pass. Pass auf, dass kein Gegner in der Bahn steht.' },
  { id: 'zirkel', name: 'Zirkeltraining', gain: 'Tempo und Kondition', skills: ['tempo', 'kondition'], rounds: 10, how: 'Lauf so schnell du kannst durch alle Tore aus Hütchen. Zieh den Joystick weit raus zum Sprinten. Ein verpasstes Tor kostet Zeit.' },
  { id: 'lauf', name: 'Mannschaftslauf', gain: 'Tempo und Kondition für alle elf', skills: ['tempo', 'kondition'], team: true, rounds: 24, how: 'Die ganze Mannschaft läuft im Takt. Tippe immer genau dann, wenn der Ring den Kreis trifft. Es wird schneller.' },
];
export const drillById = (id: DrillId) => DRILLS.find((d) => d.id === id)!;
/** Welche Übung verbessert was? */
export const DRILL_FOR: Record<Skill, DrillId> = { tempo: 'zirkel', kondition: 'zirkel', schuss: 'elfmeter', pass: 'passen', abwehr: 'parade' };

/** [ANNAHME] Punkte je Wert für 0 bis 3 Sterne */
const POINTS = { one: [0, 2, 4, 6], two: [0, 1, 3, 4], team: [0, 1, 1, 2] };
export function reward(id: DrillId, stars: number): number {
  const d = drillById(id);
  return (d.team ? POINTS.team : d.skills.length > 1 ? POINTS.two : POINTS.one)[stars];
}
export function applyDrill(t: Team, id: DrillId, playerId: string, stars: number): Team {
  const d = drillById(id);
  if (!reward(id, stars)) return t;
  return (d.team ? t.lineup : [playerId]).reduce((a, p) => d.skills.reduce((b, s) => improve(b, p, s, reward(id, stars)), a), t);
}

export interface DrillInput {
  /** Joystick: vorwärts, nach rechts */
  mx: number;
  my: number;
  sprint: boolean;
  /** Finger auf der Torebene (Feldbreite, Höhe), sonst null */
  aim: { y: number; z: number } | null;
  /** Tippen, Loslassen oder Pass-Knopf in diesem Bild */
  fire: boolean;
}
export const NO_DRILL_INPUT: DrillInput = { mx: 0, my: 0, sprint: false, aim: null, fire: false };

export type DrillEvent = SoccerEvent | { type: 'dive'; by: number; side: number } | { type: 'beat' } | { type: 'gate'; ok: boolean };
export interface Drill {
  id: DrillId;
  /** Spieler, der übt (Platz in der Aufstellung) */
  me: number;
  s: SoccerState;
  phase: 'aim' | 'fly' | 'result' | 'over';
  t: number;
  /** Zeit in der laufenden Phase */
  pt: number;
  marks: boolean[];
  note: string;
  target: { y: number; z: number } | null;
  from: { x: number; y: number };
  /** Übung-spezifisch: Wartezeit, Flugzeit, gerufener Spieler, Taktabstand ... */
  wait: number;
  flight: number;
  tapped: { y: number; z: number } | null;
  called: number;
  gates: { x: number; y: number }[];
  penalty: number;
  beatT: number;
  done: boolean;
  events: DrillEvent[];
  stars: number;
}

const { L, W, goalW, goalH } = PITCH;
const MID = W / 2;
const SPOT = L - 9;
const KEEPER = 11;
const SHOOTER = 20;
const MATES = [1, 3, 5, 7, 9, 2];
const RUSHERS = [12, 14, 17];
export const GATE = 1.7; // halbe Breite eines Hütchentors
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const skill01 = (d: Drill, k: Skill) => ((d.s.players[d.me].attr?.[k] ?? 50) - 50) / 49;

export function createDrill(id: DrillId, squad: SquadMember[], me: number, rng: () => number): Drill {
  const s = createSoccer(0.6, [squad]);
  s.phase = 'play';
  s.controlled = me;
  for (const p of s.players) p.x = -200;
  const d: Drill = { id, me, s, phase: 'aim', t: 0, pt: 0, marks: [], note: '', target: null, from: { x: 0, y: 0 }, wait: 0, flight: 0, tapped: null, called: -1, gates: [], penalty: 0, beatT: 0, done: false, events: [], stars: 0 };
  if (id === 'zirkel') {
    let side = rng() < 0.5 ? 1 : -1;
    for (let i = 0; i < drillById(id).rounds; i++) {
      d.gates.push({ x: 20 + i * 5.6, y: MID + side * (1.6 + rng() * 2.6) });
      // meist im Wechsel links und rechts, wie ein Slalom
      side = rng() < 0.8 ? -side : side;
    }
  }
  setup(d, rng);
  return d;
}

const put = (d: Drill, i: number, x: number, y: number, fx: number, fy = 0) => Object.assign(d.s.players[i], { x, y, vx: 0, vy: 0, fx, fy });
const ballAt = (d: Drill, x: number, y: number) => Object.assign(d.s.ball, { x, y, z: 0, vx: 0, vy: 0, vz: 0, owner: null });

/** Alles für den nächsten Versuch hinstellen */
function setup(d: Drill, rng: () => number) {
  Object.assign(d, { phase: 'aim', pt: 0, target: null, tapped: null, note: '' });
  if (d.id === 'elfmeter') {
    put(d, d.me, SPOT - 2.2, MID - 0.8, 1, 0.3);
    put(d, KEEPER, L - 0.4, MID, -1);
    ballAt(d, SPOT, MID);
  } else if (d.id === 'parade') {
    put(d, d.me, L - 0.5, MID, -1);
    put(d, SHOOTER, L - 15.4, MID - 0.9, 1, 0.2);
    ballAt(d, L - 13, MID);
    d.wait = 0.8 + rng() * 1.2;
    d.flight = 1.2 - 0.3 * skill01(d, 'abwehr') - d.marks.length * 0.05;
  } else if (d.id === 'passen') {
    put(d, d.me, 28, MID, 1);
    const mates = MATES.filter((i) => i !== d.me).slice(0, 5);
    mates.forEach((i, k) => {
      const a = (k - 2) * 0.37;
      put(d, i, 28 + Math.cos(a) * 17, MID + Math.sin(a) * 17, -Math.cos(a), -Math.sin(a));
    });
    const options = mates.filter((i) => i !== d.called);
    d.called = options[Math.floor(rng() * options.length)];
    ballAt(d, 28.7, MID);
    d.wait = 6 - 1.6 * skill01(d, 'pass') - d.marks.length * 0.15;
    movePress(d);
  } else if (d.id === 'zirkel') {
    put(d, d.me, 12, MID, 1);
    ballAt(d, -200, MID);
    d.s.stamina = 1;
  } else {
    d.s.players.slice(0, 11).forEach((_, i) => put(d, i, 14 - Math.floor(i / 2) * 1.9, MID + (i === 10 ? 0 : i % 2 ? 1 : -1), 1));
    ballAt(d, -200, MID);
    d.beatT = 1.6;
  }
}

/** Gegner pendeln vor den Mitspielern hin und her */
function movePress(d: Drill) {
  const tempo = 0.75 + 0.35 * skill01(d, 'pass');
  RUSHERS.forEach((i, k) => {
    const a = (k - 1) * 0.52 + Math.sin(d.t * tempo + k * 2.1) * 0.32;
    const p = d.s.players[i];
    const [x, y] = [28 + Math.cos(a) * 9.5, MID + Math.sin(a) * 9.5];
    const known = p.x > 0;
    Object.assign(p, { vx: known ? (x - p.x) * 60 : 0, vy: known ? (y - p.y) * 60 : 0, x, y, fx: -Math.cos(a), fy: -Math.sin(a) });
  });
}

/** Wackelnder Zielpunkt beim Elfmeter; guter Schuss-Wert beruhigt die Hand */
export function wobble(d: Drill, aim: { y: number; z: number }) {
  const a = 0.75 - 0.4 * skill01(d, 'schuss');
  return { y: aim.y + Math.sin(d.t * 5.1) * a + Math.sin(d.t * 8.3) * a * 0.35, z: Math.max(0.2, aim.z + Math.cos(d.t * 6.2) * a * 0.55) };
}

function finish(d: Drill, ok: boolean, note: string) {
  d.marks = [...d.marks, ok];
  d.note = note;
  d.phase = 'result';
  d.pt = 0;
}
export const starsFor = (share: number) => (share >= 0.8 ? 3 : share >= 0.55 ? 2 : share >= 0.2 ? 1 : 0);
/** [ANNAHME] Richtzeit im Zirkel: Wegstrecke bei vollem Lauf plus Antritt. Für drei, zwei, einen Stern gilt das Vielfache aus PAR. */
export const PAR = [1.12, 1.4, 2];
export function parTime(d: Drill): number {
  let way = 0;
  let at = { x: 12, y: MID };
  for (const g of d.gates) {
    way += Math.hypot(g.x - at.x, Math.max(0, Math.abs(g.y - at.y) - GATE));
    at = g;
  }
  return way / runSpeed(d) + 0.6;
}
const runSpeed = (d: Drill) => 7.6 * (1 + skill01(d, 'tempo') * 0.14);

function end(d: Drill) {
  d.phase = 'over';
  d.stars = d.id === 'zirkel'
    ? ((x) => (x <= PAR[0] ? 3 : x <= PAR[1] ? 2 : x <= PAR[2] ? 1 : 0))((d.t + d.penalty) / parTime(d))
    : starsFor(Math.max(0, d.marks.filter(Boolean).length - d.penalty) / drillById(d.id).rounds);
}

export function stepDrill(prev: Drill, input: DrillInput, dt: number, rng: () => number): Drill {
  const d: Drill = { ...prev, events: [], s: { ...prev.s, events: [], ball: { ...prev.s.ball }, players: prev.s.players.map((p) => ({ ...p })) } };
  if (d.phase === 'over') return d;
  d.t += dt;
  d.pt += dt;
  d.s.time = d.t;
  ({ elfmeter: penalty, parade: save, passen: passing, zirkel: circuit, lauf: teamRun })[d.id](d, input, dt, rng);
  if (d.phase === 'result' && d.pt > (d.id === 'passen' ? 0.8 : 1.4)) {
    if (d.marks.length >= drillById(d.id).rounds) end(d);
    else setup(d, rng);
  }
  return d;
}

/** Ball fliegt in gerader Bahn mit leichtem Bogen zum Ziel auf der Torlinie */
function flyTo(d: Drill, to: { y: number; z: number }, dt: number) {
  const b = d.s.ball;
  const k = Math.min(1, d.pt / d.flight);
  const [x, y] = [d.from.x + (L + 0.1 - d.from.x) * k, d.from.y + (to.y - d.from.y) * k];
  Object.assign(b, { vx: (x - b.x) / dt, vy: (y - b.y) / dt, x, y, z: to.z * k + Math.sin(k * Math.PI) * 0.25 });
  return k >= 1;
}
const inGoal = (p: { y: number; z: number }) => Math.abs(p.y - MID) < goalW / 2 - 0.1 && p.z < goalH - 0.1;

function penalty(d: Drill, input: DrillInput, dt: number, rng: () => number) {
  const me = d.s.players[d.me];
  if (d.phase === 'aim') {
    if (input.aim) {
      if (!d.target) d.pt = 0;
      d.target = wobble(d, input.aim);
    }
    if (!input.fire || !d.target) return;
    // je länger gezielt, desto eher ahnt der Torwart die Ecke
    d.done = rng() < 0.32 + Math.min(0.4, Math.max(0, d.pt - 0.6) * 0.2) + 0.12 * skill01(d, 'schuss');
    Object.assign(d, { phase: 'fly', pt: 0, flight: 0.52, from: { x: d.s.ball.x, y: d.s.ball.y } });
    const side = Math.sign(d.target.y - MID) || 1;
    d.called = d.done ? side : Math.abs(d.target.y - MID) < 0.8 ? (rng() < 0.5 ? 1 : -1) : -side;
    me.x += 1.5;
    d.events.push({ type: 'kick', team: 0, kind: 'shot', by: d.me }, { type: 'dive', by: KEEPER, side: d.called });
    return;
  }
  const g = d.s.players[KEEPER];
  if (d.phase === 'fly') {
    const t = d.target!;
    g.y += (d.called * 2.3 * dt) / d.flight;
    const off = Math.abs(t.y - MID);
    if (!flyTo(d, t, dt)) return;
    // Ecken und Winkel sind auch für einen gut geratenen Sprung zu weit
    const reach = d.done && off < 2.85 && !(t.z > 1.75 && off > 1.7);
    if (!inGoal(t)) {
      if (off < goalW / 2 + 0.25 && t.z < goalH + 0.2) d.events.push({ type: 'post' });
      finish(d, false, 'Daneben');
    } else if (reach) {
      Object.assign(d.s.ball, { vx: -6, vy: d.called * 4 });
      d.events.push({ type: 'save', team: 1, by: KEEPER });
      finish(d, false, 'Gehalten');
    } else {
      d.events.push({ type: 'goal', team: 0, by: d.me });
      finish(d, true, 'Tor!');
    }
  } else settle(d, dt);
}

function save(d: Drill, input: DrillInput, dt: number, rng: () => number) {
  if (d.phase === 'aim') {
    const sh = d.s.players[SHOOTER];
    if (d.pt > d.wait) {
      sh.x += dt * 5;
      sh.vx = 5;
    }
    if (d.pt < d.wait + 0.35) return;
    sh.vx = 0;
    d.target = { y: MID + (rng() * 2 - 1) * (goalW / 2 - 0.5), z: 0.3 + rng() * (goalH - 0.7) };
    Object.assign(d, { phase: 'fly', pt: 0, from: { x: d.s.ball.x, y: d.s.ball.y } });
    d.events.push({ type: 'kick', team: 1, kind: 'shot', by: SHOOTER });
    return;
  }
  const me = d.s.players[d.me];
  if (d.phase === 'fly') {
    const t = d.target!;
    if (input.fire && input.aim && !d.tapped) {
      d.tapped = input.aim;
      d.done = d.pt < d.flight - 0.08 && Math.hypot(input.aim.y - t.y, input.aim.z - t.z) < 0.9 + 0.25 * skill01(d, 'abwehr');
      if (Math.abs(input.aim.y - MID) > 0.6) d.events.push({ type: 'dive', by: d.me, side: Math.sign(input.aim.y - MID) });
    }
    if (d.tapped) me.y += clamp(MID + (d.tapped.y - MID) * 0.75 - me.y, -dt * 7, dt * 7);
    if (!flyTo(d, t, dt)) return;
    if (d.tapped && d.done) {
      Object.assign(d.s.ball, { vx: -7, vy: (rng() - 0.5) * 8 });
      d.events.push({ type: 'save', team: 0, by: d.me });
      finish(d, true, 'Gehalten!');
    } else {
      d.events.push({ type: 'goal', team: 1, by: SHOOTER });
      finish(d, false, d.tapped ? 'Falsche Ecke' : 'Zu spät');
    }
  } else settle(d, dt);
}
/** Ball nach dem Versuch ausrollen lassen */
function settle(d: Drill, dt: number) {
  const b = d.s.ball;
  if (d.marks[d.marks.length - 1] === (d.id === 'elfmeter')) {
    // im Netz
    b.x = Math.min(L + 1.3, b.x + dt * 6);
    b.vx = 0;
  } else {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  b.z = Math.max(0, b.z - dt * 5);
}

function passing(d: Drill, input: DrillInput, dt: number, rng: () => number) {
  const me = d.s.players[d.me];
  const b = d.s.ball;
  movePress(d);
  if (d.phase === 'aim') {
    if (Math.hypot(input.mx, input.my) > 0.3) {
      const n = Math.hypot(input.mx, input.my);
      me.fx = input.mx / n;
      me.fy = input.my / n;
    }
    b.x = me.x + me.fx * 0.7;
    b.y = me.y + me.fy * 0.7;
    if (d.pt > d.wait) return finish(d, false, 'Zu langsam');
    if (!input.fire) return;
    const a = Math.atan2(me.fy, me.fx) + (rng() - 0.5) * 0.12 * (1 - 0.7 * skill01(d, 'pass'));
    Object.assign(b, { vx: Math.cos(a) * 21, vy: Math.sin(a) * 21 });
    d.phase = 'fly';
    d.pt = 0;
    d.events.push({ type: 'kick', team: 0, kind: 'pass', by: d.me });
  } else if (d.phase === 'fly') {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const near = (i: number, r: number) => Math.hypot(d.s.players[i].x - b.x, d.s.players[i].y - b.y) < r;
    if (RUSHERS.some((i) => near(i, 0.85))) {
      b.vx = b.vy = 0;
      finish(d, false, 'Abgefangen');
    } else if (near(d.called, 1.9)) {
      b.vx = b.vy = 0;
      finish(d, true, 'Angekommen!');
    } else if (Math.hypot(b.x - me.x, b.y - me.y) > 21) finish(d, false, 'Verfehlt');
  } else {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
}

function circuit(d: Drill, input: DrillInput, dt: number) {
  const me = d.s.players[d.me];
  const n = Math.hypot(input.mx, input.my);
  const fast = input.sprint && d.s.stamina > 0 && n > 0.3;
  d.s.stamina = clamp(d.s.stamina + (fast ? -0.36 * (1 - 0.35 * skill01(d, 'kondition')) : 0.2) * dt, 0, 1);
  const v = runSpeed(d) * (fast ? 1.25 : 1);
  const k = Math.min(1, dt * 7);
  const m = n > 1 ? 1 / n : 1;
  me.vx += (input.mx * m * v - me.vx) * k;
  me.vy += (input.my * m * v - me.vy) * k;
  const x0 = me.x;
  me.x = clamp(me.x + me.vx * dt, 2, L - 2);
  me.y = clamp(me.y + me.vy * dt, 2, W - 2);
  if (Math.hypot(me.vx, me.vy) > 0.5) {
    const l = Math.hypot(me.vx, me.vy);
    me.fx = me.vx / l;
    me.fy = me.vy / l;
  }
  const g = d.gates[d.marks.length];
  if (x0 < g.x && me.x >= g.x) {
    const ok = Math.abs(me.y - g.y) < GATE + 0.2;
    if (!ok) d.penalty += 1.5;
    d.marks = [...d.marks, ok];
    d.note = ok ? '' : 'Tor verpasst: 1,5 Sekunden dazu';
    d.events.push({ type: 'gate', ok });
    if (d.marks.length === d.gates.length) end(d);
  }
  if (d.t > 60) end(d);
}

/** Taktabstand wird von Schlag zu Schlag kürzer */
export const beatGap = (n: number) => 0.72 - Math.min(0.24, n * 0.0105);
export const BEAT_WINDOW = 0.15;
function teamRun(d: Drill, input: DrillInput, dt: number) {
  const n = d.marks.length;
  d.beatT -= dt;
  if (input.fire) {
    if (!d.tapped && Math.abs(d.beatT) < BEAT_WINDOW) {
      d.tapped = { y: 0, z: 0 };
      d.events.push({ type: 'beat' });
    } else d.penalty += 0.5; // wildes Tippen hilft nicht
  }
  if (d.beatT < -BEAT_WINDOW) {
    d.marks = [...d.marks, !!d.tapped];
    d.note = d.tapped ? '' : 'Aus dem Takt';
    d.tapped = null;
    d.beatT += beatGap(n);
    if (d.marks.length >= drillById('lauf').rounds) return end(d);
  }
  const lately = d.marks.slice(-6);
  const v = 2.6 + (lately.length ? (lately.filter(Boolean).length / lately.length) * 2.6 : 1.3);
  for (const p of d.s.players.slice(0, 11)) {
    p.vx += (v - p.vx) * Math.min(1, dt * 2);
    p.x += p.vx * dt;
    // am Ende der Bahn von vorn
    if (d.s.players[0].x > L - 8) d.s.players.slice(0, 11).forEach((q) => (q.x -= L - 26));
  }
}
