// Siebenmeter-Duell für zwei an einem Handy: reine Spiellogik ohne Anzeige.
// Beide spielen gleichzeitig. Der Werfer hält, zielt und lässt los, der Torwart springt mit einem Tipp in eine Ecke.
// Tormaße in Metern: y von der Mitte aus (rechts positiv), z hoch.
import { COURT, createHand, arcPoint, type HandState, type Team } from './handball';
import type { Rng } from './rng';

/** Würfe je Spieler, danach geht es Wurf um Wurf weiter */
export const THROWS = 5;
/** 14:4: Nach dem Pfiff bleiben drei Sekunden */
export const AIM_S = 3;
/** [ANNAHME] So lange steht da, wer wirft und wer hält */
export const READY_S = 1.7;
export const RESULT_S = 2;
/** [ANNAHME] Flugzeit beim schnellen Antippen und nach vollem Ausholen. Echt wären es 0,3 s, das sieht am Handy keiner kommen */
export const FLIGHT: readonly [number, number] = [0.72, 0.48];
export const WIND_S = 0.6;
/** [ANNAHME] So lange braucht der Torwart bis in die Ecke, so lange liegt er dort, dann steht er wieder */
export const DIVE_S = 0.36;
export const LIE_S = 0.62;
export const UP_S = 0.95;
const REACH = 0.36;
/** Streuung in Metern */
const SPREAD = 0.13;
const HW = COURT.goalW / 2;
const H = COURT.goalH;

export interface Spot { y: number; z: number }
export type Outcome = 'goal' | 'save' | 'post' | 'wide' | 'late';
export type SevenEvent = { type: 'whistle' | 'throw' | 'over' } | { type: 'dive'; at: Spot } | { type: 'out'; out: Outcome };
export interface Seven {
  phase: 'ready' | 'aim' | 'flight' | 'result' | 'over';
  pt: number;
  /** Wer wirft gerade, wer hat angefangen */
  turn: Team; first: Team;
  marks: [boolean[], boolean[]];
  /** seit wann der Werfer ausholt */
  wind: number | null;
  aim: Spot;
  dive: { at: Spot; t: number } | null;
  /** x: Abstand vor der Torlinie */
  ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number } | null;
  shot: (Spot & { T: number }) | null;
  out: Outcome | null;
  winner: Team | null;
  events: SevenEvent[];
}
export interface SevenInput {
  /** Daumen des Werfers: Ziel, solange er drückt */
  aim: Spot | null;
  release: boolean;
  dive: Spot | null;
}
export const NO_SEVEN_INPUT: SevenInput = { aim: null, release: false, dive: null };

export const createSeven = (first: Team): Seven => ({
  phase: 'ready', pt: 0, turn: first, first, marks: [[], []], wind: null, aim: { y: 0, z: 1 }, dive: null, ball: null, shot: null, out: null, winner: null, events: [],
});
export const goalsOf = (s: Seven, t: Team) => s.marks[t].filter(Boolean).length;

/** Steht der Sieger fest? Auch vorzeitig, wenn der andere nicht mehr aufholen kann */
export function decided(marks: Seven['marks']): Team | null {
  const [a, b] = marks.map((m) => m.filter(Boolean).length);
  if (marks[0].length >= THROWS && marks[1].length >= THROWS) return marks[0].length !== marks[1].length || a === b ? null : a > b ? 0 : 1;
  const left = marks.map((m) => Math.max(0, THROWS - m.length));
  return a > b + left[1] ? 0 : b > a + left[0] ? 1 : null;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Wie weit der Torwart gestreckt ist: 0 steht, 1 in der Ecke */
export function stretch(d: Seven['dive']): number {
  if (!d) return 0;
  if (d.t < DIVE_S) return 1 - (1 - d.t / DIVE_S) ** 2;
  return d.t < LIE_S ? 1 : clamp(1 - (d.t - LIE_S) / (UP_S - LIE_S), 0, 1);
}
export const keeperY = (d: Seven['dive']) => (d ? d.at.y * 0.45 * stretch(d) : 0);

/** Abstand eines Punkts von einer Strecke */
function off(p: Spot, a: Spot, b: Spot): number {
  const [dy, dz] = [b.y - a.y, b.z - a.z];
  const k = clamp(((p.y - a.y) * dy + (p.z - a.z) * dz) / (dy * dy + dz * dz || 1), 0, 1);
  return Math.hypot(p.y - a.y - k * dy, p.z - a.z - k * dz);
}
/** Kommt der Torwart an einen Ball, der genau jetzt an dieser Stelle ist? */
export function covers(d: Seven['dive'], ball: Spot): boolean {
  const e = stretch(d);
  const y = keeperY(d);
  const hand = d ? { y: d.at.y * e, z: 1.1 + (d.at.z - 1.1) * e } : { y: 0, z: 1.1 };
  return off(ball, { y, z: 0.2 }, { y, z: 1.65 }) < 0.3 || off(ball, { y, z: 1 }, hand) < REACH;
}

function finish(s: Seven, out: Outcome) {
  s.phase = 'result';
  s.pt = 0;
  s.out = out;
  s.wind = null;
  s.marks[s.turn].push(out === 'goal');
  s.events.push({ type: 'out', out });
}

export function stepSeven(prev: Seven, input: SevenInput, dt: number, rng: Rng): Seven {
  const s: Seven = { ...prev, pt: prev.pt + dt, marks: [[...prev.marks[0]], [...prev.marks[1]]], dive: prev.dive && { ...prev.dive, t: prev.dive.t + dt }, ball: prev.ball && { ...prev.ball }, events: [] };
  if (s.phase === 'over') return s;
  if (s.dive && s.dive.t >= UP_S && s.phase !== 'result') s.dive = null;
  if (s.phase === 'ready') {
    if (s.pt < READY_S) return s;
    s.phase = 'aim';
    s.pt = 0;
    s.events.push({ type: 'whistle' });
  }
  if ((s.phase === 'aim' || s.phase === 'flight') && input.dive && !s.dive) {
    s.dive = { at: { y: clamp(input.dive.y, -1.3, 1.3), z: clamp(input.dive.z, 0.25, 1.75) }, t: 0 };
    s.events.push({ type: 'dive', at: s.dive.at });
  }
  if (s.phase === 'aim') {
    if (input.aim) {
      s.aim = input.aim;
      s.wind = (s.wind ?? 0) + dt;
    }
    const late = s.pt >= AIM_S;
    if (s.wind !== null && (input.release || late)) {
      const T = FLIGHT[0] + (FLIGHT[1] - FLIGHT[0]) * Math.min(1, s.wind / WIND_S);
      const g = () => (rng() + rng() + rng() - 1.5) * SPREAD;
      const y = s.aim.y + g();
      const z = Math.max(0.12, s.aim.z + g());
      const x = COURT.seven - 0.2;
      s.shot = { y, z, T };
      s.ball = { x, y: 0.3, z: 1.95, vx: -x / T, vy: (y - 0.3) / T, vz: (z - 1.95) / T + 4.9 * T };
      s.phase = 'flight';
      s.pt = 0;
      s.wind = null;
      s.events.push({ type: 'throw' });
    } else if (late) finish(s, 'late');
    return s;
  }
  const b = s.ball;
  if (b) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.vz -= 9.8 * dt;
    if (b.z < 0.12) [b.z, b.vz, b.vx, b.vy] = [0.12, Math.abs(b.vz) * 0.45, b.vx * 0.8, b.vy * 0.8];
    // Das Netz hält den Ball fest
    if (s.out === 'goal' && b.x < -0.8) [b.x, b.vx, b.vy] = [-0.8, 0, 0];
  }
  if (s.phase === 'flight' && b && s.pt >= s.shot!.T) {
    const p = s.shot!;
    const side = Math.abs(p.y);
    if (covers(s.dive, p) && side < HW + 0.1 && p.z < H + 0.1) {
      [b.vx, b.vy, b.vz] = [4.5, (p.y - keeperY(s.dive) || 0.2) * 3, 2];
      finish(s, 'save');
    } else if ((Math.abs(side - HW) < 0.09 && p.z < H + 0.09) || (Math.abs(p.z - H) < 0.09 && side < HW + 0.09)) {
      [b.vx, b.vy, b.vz] = [7, b.vy * -0.4, 1];
      finish(s, 'post');
    } else finish(s, side < HW && p.z < H ? 'goal' : 'wide');
  } else if (s.phase === 'result' && s.pt >= RESULT_S) {
    s.winner = decided(s.marks);
    s.pt = 0;
    if (s.winner !== null) {
      s.phase = 'over';
      s.events.push({ type: 'over' });
      return s;
    }
    Object.assign(s, { phase: 'ready', turn: s.turn ? 0 : 1, ball: null, shot: null, dive: null, out: null, aim: { y: 0, z: 1 } });
  }
  return s;
}

const START = createHand();
/** Für die 3D-Ansicht: beide Teams rund um das Tor bei x = 40, die Übrigen stehen hinter der 9-m-Linie */
export function sevenView(s: Seven, t: number): HandState {
  const { L, W } = COURT;
  const by = s.turn * 7 + 3;
  const players = START.players.map((p) => {
    const mine = p.team === s.turn;
    if (p.gk) return mine ? { ...p, x: 2, y: W / 2, fx: 1, fy: 0 } : { ...p, x: L - 0.6, y: W / 2 + keeperY(s.dive), fx: -1, fy: 0 };
    if (p.id === by) return { ...p, x: L - COURT.seven, y: W / 2, fx: 1, fy: 0 };
    const i = p.id % 7;
    if (i === 3) return { ...p, x: 22, y: W / 2, fx: 1, fy: 0 };
    // zehn Plätze, fünf auf jeder Seite, die Teams gemischt
    const n = (i < 3 ? i - 1 : i - 2) * 2 + (mine ? 0 : 1);
    const [x, y] = arcPoint(L, (n < 5 ? -1 : 1) * (0.5 + (n % 5) * 0.09), COURT.free + 0.6);
    const d = Math.hypot(L - x, W / 2 - y);
    return { ...p, x, y, fx: (L - x) / d, fy: (W / 2 - y) / d };
  });
  const b = s.ball;
  return {
    ...START, players, t, phase: 'seven', phaseT: s.wind !== null ? 2 : 0, side: s.turn, controlled: by, score: [goalsOf(s, 0), goalsOf(s, 1)],
    ball: b ? { ...START.ball, owner: null, x: L - b.x, y: W / 2 + b.y, z: b.z, vx: -b.vx, vy: b.vy, vz: b.vz, kind: s.phase === 'flight' ? 'shot' : 'loose', by } : { ...START.ball, owner: by, x: L - COURT.seven, y: W / 2 },
  };
}
