// Handball 7 gegen 7: reine Spiellogik ohne Anzeige.
// Grundlage sind die Hallenhandball-Regeln der IHF (Ausgabe 1. Juli 2025); die Nummern in Klammern verweisen darauf.
// Was fürs Handy vereinfacht ist, steht als [ANNAHME] in den Konstanten.
// Koordinaten: x längs (Team 0 greift Richtung x = 40 an), y quer, z hoch. Alles in Metern und Sekunden.
import type { Rng } from './rng';

/** 1:1 bis 1:7 */
export const COURT = { L: 40, W: 20, goalW: 3, goalH: 2, area: 6, free: 9, seven: 7, center: 2 } as const;
const { L, W, goalW, goalH } = COURT;
const MID = W / 2;

/** [ANNAHME] Eine Halbzeit dauert 3 Minuten, die Uhr zeigt dabei 30 Spielminuten (2:1) */
export const HALF_S = 180;
export const CLOCK = (30 * 60) / HALF_S;
/** [ANNAHME] Zwei Minuten Strafe: im Zeitraffer wären es 12 s, das merkt man kaum */
export const SUSPENSION_S = 20;
/** [ANNAHME] So weit kommt man mit einem Schritt */
export const STEP_M = 1.25;
export const MAX_STEPS = 3; // 7:3
export const HOLD_S = 3; // 7:2
/** [ANNAHME] Ab hier hebt der Schiedsrichter den Arm: passives Spiel */
export const PASSIVE_S = 24;
export const PASSIVE_PASSES = 4; // 7:12
export const JUMP_S = 0.86;
/** Bester Abwurf im Sprung: kurz nach dem höchsten Punkt */
export const SWEET: readonly [number, number] = [0.3, 0.52];
/** kürzer gedrückt = Schlagwurf aus dem Stand */
export const TAP_S = 0.2;
/** [ANNAHME] Stärke des Computers */
export const HAND_SKILL = { leicht: 0.3, normal: 0.55, schwer: 0.85 } as const;

export type Team = 0 | 1;
export type Role = 'TW' | 'LA' | 'RL' | 'RM' | 'RR' | 'RA' | 'KM';
export const ROLES: Role[] = ['TW', 'LA', 'RL', 'RM', 'RR', 'RA', 'KM'];
export const ROLE_NAME: Record<Role, string> = {
  TW: 'Torwart', LA: 'Linksaußen', RL: 'Rückraum links', RM: 'Rückraum Mitte', RR: 'Rückraum rechts', RA: 'Rechtsaußen', KM: 'Kreisläufer',
};
/** Reihenfolge in der Abwehr von links nach rechts */
const WALL: Role[] = ['LA', 'RL', 'KM', 'RM', 'RR', 'RA'];

export interface HPlayer {
  id: number; team: Team; role: Role; gk: boolean; shirt: number;
  x: number; y: number; vx: number; vy: number; fx: number; fy: number;
  /** Zeit seit dem Absprung, -1 am Boden */
  jump: number;
  /** Arme oben zum Block, Restzeit */
  block: number;
  /** Pause bis zur nächsten Aktion */
  cool: number;
  /** Sekunden auf der Strafbank */
  out: number;
  yellow: boolean; twos: number; red: boolean;
}
export interface HBall {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  owner: number | null; last: Team; by: number; kind: 'loose' | 'pass' | 'shot'; to: number;
  t: number; tried: number[];
}
export interface Shot { by: number; ty: number; tz: number; T: number; saved: boolean; reached: boolean }
export type Restart = 'frei' | 'einwurf' | 'abwurf';
export type Phase = 'throwoff' | 'play' | 'set' | 'seven' | 'goal' | 'half' | 'over';
export type Fault = 'schritt' | 'drei' | 'kreis' | 'passiv' | 'stuermer' | 'einwurf' | 'abwurf' | 'frei' | 'sieben' | 'arm' | 'gelb' | 'zwei' | 'rot' | 'halbzeit';
export type HEvent =
  | { type: 'throw'; by: number; style: 'pass' | 'stand' | 'jump' }
  | { type: 'jump' | 'feint' | 'catch' | 'block' | 'steal' | 'raise' | 'grab'; by: number }
  | { type: 'reach'; by: number; side: number; high: boolean }
  | { type: 'save'; by: number; caught: boolean }
  | { type: 'post' | 'whistle' }
  | { type: 'bounce'; v: number }
  | { type: 'goal'; team: Team; by: number }
  | { type: 'call'; key: Fault; team: Team; by?: number };

export interface HandState {
  players: HPlayer[];
  ball: HBall;
  phase: Phase; phaseT: number;
  half: 1 | 2; time: number;
  score: [number, number];
  /** Team in Ballbesitz */
  side: Team;
  controlled: number;
  /** Wie lange hält der Ballführende schon, Schritte, Prellen (7:2 bis 7:4) */
  grip: { t: number; dist: number; dribbled: boolean; dribbling: boolean };
  /** Werfer eines Frei-, Ein- oder Abwurfs: steht, bis der Ball weg ist */
  still: number | null;
  restart: { kind: Restart; x: number; y: number; by: number } | null;
  shot: Shot | null;
  /** seit wann der Wurfknopf gedrückt ist */
  charge: number | null;
  attackT: number; warned: boolean; passes: number;
  think: number; swapT: number;
  feint: { id: number; t: number; dx: number; dy: number } | null;
  stamina: number; skill: number; t: number;
  /** Würfe, Paraden, Strafen für die Übersicht am Ende */
  stats: { shots: [number, number]; saves: [number, number] };
  events: HEvent[];
}
export interface HandInput {
  mx: number; my: number; sprint: boolean;
  /** Wurfknopf gedrückt / losgelassen */
  press: boolean; release: boolean;
  pass: boolean; pivot: boolean; feint: boolean;
  /** Abwehr */
  block: boolean; stop: boolean; swap: boolean;
}
export const NO_HAND_INPUT: HandInput = { mx: 0, my: 0, sprint: false, press: false, release: false, pass: false, pivot: false, feint: false, block: false, stop: false, swap: false };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const other = (t: Team): Team => (t ? 0 : 1);
/** Tor, auf das ein Team wirft */
const endOf = (t: Team) => (t ? 0 : L);
const dirOf = (t: Team) => (t ? -1 : 1);

/** Abstand zum Tor, gemessen wie die Linien: Viertelkreise um die Pfosten, dazwischen 3 m gerade (1:4) */
export function goalDist(x: number, y: number, end: number): number {
  const py = clamp(y, MID - goalW / 2, MID + goalW / 2);
  return Math.hypot(x - end, y - py);
}
/** Punkt aus einem Bereich um das Tor herausschieben */
function pushOut(x: number, y: number, end: number, r: number): [number, number] {
  const py = clamp(y, MID - goalW / 2, MID + goalW / 2);
  let dx = x - end;
  let dy = y - py;
  const d = Math.hypot(dx, dy);
  if (d >= r) return [x, y];
  if (d < 0.01) [dx, dy] = [end ? -1 : 1, 0];
  const k = r / Math.max(d, 1);
  let nx = end + (d < 0.01 ? dx * r : dx * (d < 1 ? r / d : k));
  let ny = py + (d < 0.01 ? 0 : dy * (d < 1 ? r / d : k));
  if (ny < 0.3 || ny > W - 0.3) {
    ny = clamp(ny, 0.3, W - 0.3);
    nx = end + (end ? -1 : 1) * Math.sqrt(Math.max(0, r * r - (ny - py) ** 2));
  }
  return [nx, ny];
}
/** Punkt auf dem Bogen mit Abstand r vor dem Tor; u von -1 (y klein) bis 1 */
export function arcPoint(end: number, u: number, r: number): [number, number] {
  const s = u * (goalW / 2 + (r * Math.PI) / 2);
  const out = end ? -1 : 1;
  if (Math.abs(s) <= goalW / 2) return [end + out * r, MID + s];
  const a = (Math.abs(s) - goalW / 2) / r;
  return [end + out * r * Math.cos(a), clamp(MID + Math.sign(s) * (goalW / 2 + r * Math.sin(a)), 0.5, W - 0.5)];
}

/** Angriff 3:3: Abstand zur Torlinie und Lage quer (links = klein) */
const ATTACK: Record<Role, [number, number]> = { TW: [36, 10], LA: [3.4, 1.1], RL: [10.6, 4.6], RM: [11.4, 10], RR: [10.6, 15.4], RA: [3.4, 18.9], KM: [6.5, 10] };
const START: Record<Role, [number, number]> = { TW: [38.5, 10], LA: [21.5, 2.2], RL: [22.5, 6], RM: [23.5, 10], RR: [22.5, 14], RA: [21.5, 17.8], KM: [20, 10] };
const SHIRTS: Record<Role, number> = { TW: 1, LA: 7, RL: 9, RM: 10, RR: 11, RA: 17, KM: 13 };
const place = (t: Team, d: number, y: number): [number, number] => (t ? [d, W - y] : [L - d, y]);

export function createHand(skill: number = HAND_SKILL.normal): HandState {
  const players: HPlayer[] = [0, 1].flatMap((t) =>
    ROLES.map((role, i) => {
      const [x, y] = place(t as Team, ...START[role]);
      return { id: t * 7 + i, team: t as Team, role, gk: role === 'TW', shirt: SHIRTS[role] + (t ? 1 : 0), x, y, vx: 0, vy: 0, fx: dirOf(t as Team), fy: 0, jump: -1, block: 0, cool: 0, out: 0, yellow: false, twos: 0, red: false };
    }),
  );
  const s: HandState = {
    players,
    ball: { x: L / 2, y: MID, z: 1.1, vx: 0, vy: 0, vz: 0, owner: 6, last: 0, by: 6, kind: 'loose', to: -1, t: 0, tried: [] },
    phase: 'throwoff', phaseT: 0, half: 1, time: 0, score: [0, 0], side: 0, controlled: 6,
    grip: { t: 0, dist: 0, dribbled: false, dribbling: false }, still: null, restart: null, shot: null, charge: null,
    attackT: 0, warned: false, passes: 0, think: 0.6, swapT: 0, feint: null, stamina: 1, skill, t: 0,
    stats: { shots: [0, 0], saves: [0, 0] }, events: [],
  };
  return s;
}

export const active = (s: HandState, t: Team) => s.players.filter((p) => p.team === t && p.out <= 0);
export const stepsOf = (s: HandState) => Math.floor(s.grip.dist / STEP_M);
/** Anzeige auf der Uhr: 00:00 bis 60:00 */
export const clockOf = (s: HandState) => {
  const sec = Math.floor(((s.half - 1) * HALF_S + Math.min(HALF_S, s.time)) * CLOCK);
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
};
export const handWinner = (s: HandState): Team | null => (s.score[0] === s.score[1] ? null : s.score[0] > s.score[1] ? 0 : 1);

// ---------------- Ball ----------------

function give(s: HandState, id: number, rng: Rng) {
  const p = s.players[id];
  const b = s.ball;
  const changed = p.team !== s.side;
  Object.assign(b, { owner: id, last: p.team, by: id, vx: 0, vy: 0, vz: 0, kind: 'loose', to: -1, tried: [], t: 0 });
  s.shot = null;
  s.side = p.team;
  s.grip = { t: 0, dist: 0, dribbled: false, dribbling: false };
  s.charge = null;
  s.feint = null;
  s.think = 0.12 + rng() * 0.35;
  if (changed) {
    s.attackT = 0;
    s.warned = false;
    s.passes = 0;
  }
  if (p.team === 0) s.controlled = id;
}

/** Spielunterbrechung mit Frei-, Ein- oder Abwurf (Regeln 11 bis 13) */
function restart(s: HandState, kind: Restart, team: Team, x: number, y: number, key: Fault | null, rng: Rng, by?: number) {
  if (key) s.events.push({ type: 'call', key, team, by });
  if (kind !== 'abwurf') s.events.push({ type: 'whistle' });
  // 13:6: nie im eigenen Torraum und nie innerhalb der Freiwurflinie der Gegner
  if (kind === 'frei') {
    [x, y] = pushOut(x, y, endOf(team), COURT.free + 0.15);
    [x, y] = pushOut(x, y, endOf(other(team)), COURT.area + 0.4);
    x = clamp(x, 0.4, L - 0.4);
    y = clamp(y, 0.4, W - 0.4);
  }
  const mates = active(s, team);
  const thrower = kind === 'abwurf' ? mates.find((p) => p.gk)! : mates.filter((p) => !p.gk && (kind !== 'einwurf' || p.role !== 'KM')).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
  give(s, thrower.id, rng);
  if (kind === 'abwurf') [x, y] = place(team, L - 4, MID);
  s.restart = { kind, x, y, by: thrower.id };
  s.phase = 'set';
  s.phaseT = 0;
  s.still = thrower.id;
}

function seven(s: HandState, team: Team, by: number, rng: Rng) {
  s.events.push({ type: 'whistle' }, { type: 'call', key: 'sieben', team });
  const p = s.players[by].out > 0 || s.players[by].gk ? active(s, team).find((q) => q.role !== 'TW')! : s.players[by];
  give(s, p.id, rng);
  s.restart = { kind: 'frei', x: endOf(team) - dirOf(team) * (COURT.seven + 0.5), y: MID, by: p.id };
  s.phase = 'seven';
  s.phaseT = 0;
  p.jump = -1;
  s.still = p.id;
  s.think = 1.7 + rng() * 1.2;
}

/** Persönliche Strafe: erst Verwarnung (höchstens drei je Team), dann zwei Minuten, die dritte ist Rot (16:1 bis 16:6) */
function punish(s: HandState, p: HPlayer, hard: boolean) {
  const cards = s.players.filter((q) => q.team === p.team && q.yellow).length;
  if (!hard && !p.yellow && !p.twos && cards < 3) {
    p.yellow = true;
    s.events.push({ type: 'call', key: 'gelb', team: p.team, by: p.id });
    return;
  }
  p.twos++;
  p.out = SUSPENSION_S;
  p.red = p.twos >= 3;
  p.jump = -1;
  p.vx = p.vy = 0;
  s.events.push({ type: 'call', key: p.red ? 'rot' : 'zwei', team: p.team, by: p.id });
}

/** Stellt sich niemand mehr in den Weg? */
function clearChance(s: HandState, p: HPlayer) {
  const end = endOf(p.team);
  if (goalDist(p.x, p.y, end) > 13) return false;
  return !s.players.some((q) => q.team !== p.team && !q.gk && q.out <= 0 && Math.abs(q.x - end) < Math.abs(p.x - end) - 0.3 && Math.abs(q.y - p.y - ((MID - p.y) * Math.abs(q.x - p.x)) / Math.max(1, Math.abs(end - p.x))) < 1.1);
}

/** Abwehr geht an den Mann: Ball herausprellen, festmachen oder foulen (8:1 bis 8:4) */
function tackle(s: HandState, d: HPlayer, rng: Rng, sharp: number) {
  const b = s.ball;
  if (b.owner === null || d.cool > 0 || s.phase !== 'play' || s.still !== null) return;
  const c = s.players[b.owner];
  if (c.team === d.team || c.gk) return;
  const dx = d.x - c.x;
  const dy = d.y - c.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 1.35) return;
  d.cool = 1;
  s.events.push({ type: 'grab', by: d.id });
  const front = (dx * c.fx + dy * c.fy) / Math.max(0.1, dist) > -0.05;
  if (c.jump >= 0) {
    // im Sprung: gefährlich, und die Torchance ist weg (14:1a)
    punish(s, d, !front);
    if (goalDist(c.x, c.y, endOf(c.team)) < 10) seven(s, c.team, c.id, rng);
    else restart(s, 'frei', c.team, c.x, c.y, null, rng);
    return;
  }
  if (front && s.grip.dribbling && rng() < 0.22 + sharp * 0.3) {
    s.events.push({ type: 'steal', by: d.id });
    give(s, d.id, rng);
    return;
  }
  if (front) return restart(s, 'frei', c.team, c.x, c.y, 'frei', rng, d.id);
  const chance = clearChance(s, c);
  punish(s, d, chance);
  if (chance) seven(s, c.team, c.id, rng);
  else restart(s, 'frei', c.team, c.x, c.y, null, rng);
}

// ---------------- Pass und Wurf ----------------

/** Mitspieler in Richtung des Sticks; ohne Richtung der freieste in der Nähe */
export function handPassTarget(s: HandState, dir: { mx: number; my: number }): number | null {
  if (s.ball.owner === null) return null;
  const p = s.players[s.ball.owner];
  const m = Math.hypot(dir.mx, dir.my);
  let best: number | null = null;
  let top = -1e9;
  for (const q of active(s, p.team)) {
    if (q.id === p.id || q.gk) continue;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const free = Math.min(3, ...active(s, other(p.team)).map((e) => Math.hypot(e.x - q.x, e.y - q.y)));
    let v = free * 0.5 - Math.abs(d - 6) * 0.12 - (d > 18 ? 3 : 0);
    if (m > 0.3) v += ((dx * dir.mx + dy * dir.my) / d / m) * 6;
    if (q.role === 'KM') v -= 1;
    if (v > top) [top, best] = [v, q.id];
  }
  return best;
}

function pass(s: HandState, from: HPlayer, to: number) {
  const q = s.players[to];
  const b = s.ball;
  const d = Math.hypot(q.x - from.x, q.y - from.y);
  const T = Math.max(0.16, d / (d > 14 ? 19 : 15.5));
  const tx = clamp(q.x + q.vx * T * 0.8, 0.3, L - 0.3);
  const ty = clamp(q.y + q.vy * T * 0.8, 0.3, W - 0.3);
  Object.assign(b, { owner: null, x: from.x + from.fx * 0.3, y: from.y + from.fy * 0.3, z: 1.75, vx: (tx - from.x) / T, vy: (ty - from.y) / T, vz: (1.35 - 1.75) / T + 4.9 * T, kind: 'pass', to, t: 0, tried: [], last: from.team, by: from.id });
  s.still = null;
  s.charge = null;
  s.feint = null;
  if (from.jump < 0) {
    from.fx = (tx - from.x) / Math.max(0.1, Math.hypot(tx - from.x, ty - from.y));
    from.fy = (ty - from.y) / Math.max(0.1, Math.hypot(tx - from.x, ty - from.y));
  }
  s.events.push({ type: 'throw', by: from.id, style: 'pass' });
  if (from.team === 0) s.controlled = to;
}

/** aim: quer -1..1 und Höhe -1..1, null = selbst die freie Ecke suchen. guess: Ecke, auf die der Torwart spekuliert */
function shoot(s: HandState, p: HPlayer, aim: { side: number; high: number } | null, rng: Rng, acc: number, guess: number | null = null) {
  const end = endOf(p.team);
  const b = s.ball;
  const keeper = active(s, other(p.team)).find((q) => q.gk);
  const isSeven = s.phase === 'seven';
  const ky = keeper?.y ?? MID;
  const jump = p.jump >= TAP_S;
  const free = ky > MID + 0.05 ? -1 : ky < MID - 0.05 ? 1 : rng() < 0.5 ? -1 : 1;
  const side = aim && Math.abs(aim.side) > 0.25 ? clamp(aim.side * 1.3, -1, 1) : free * (rng() < 0.78 ? 1 : -1);
  const high = aim && Math.abs(aim.high) > 0.35 ? aim.high > 0 : rng() < 0.5;
  const gd = goalDist(p.x, p.y, end);
  const near = active(s, other(p.team)).filter((q) => !q.gk && Math.hypot(q.x - p.x, q.y - p.y) < 1.5).length;
  const sweet = jump && p.jump >= SWEET[0] && p.jump <= SWEET[1];
  const spread = (0.2 + Math.max(0, gd - 7) * 0.035 + (sweet || isSeven ? 0 : 0.1) + near * 0.05) * (1.35 - acc * 0.75);
  const g = () => rng() + rng() + rng() - 1.5;
  const ty = MID + side * 1.22 + g() * spread * 1.5;
  const tz = Math.max(0.12, (high ? 1.68 : 0.32) + g() * spread * 1.1);
  const speed = (jump ? (sweet ? 25.5 : 22) : isSeven ? 23 : 20.5) + acc * 2;
  const z0 = jump ? 2.75 : 1.95;
  const T = Math.hypot(end - p.x, ty - p.y) / speed;
  Object.assign(b, { owner: null, x: p.x + p.fx * 0.25, y: p.y + p.fy * 0.25, z: z0, vx: (end - p.x) / T, vy: (ty - p.y) / T, vz: (tz - z0) / T + 4.9 * T, kind: 'shot', to: -1, t: 0, tried: [], last: p.team, by: p.id });
  // Parade: Der Weg des Torwarts gegen die Zeit, die ihm bleibt
  let saved = false;
  if (keeper) {
    const good = p.team === 0 ? s.skill : 0.55;
    const off = Math.abs(ty - ky - (p.y - ky) * 0.12);
    const reach = 0.85 + Math.max(0, T - 0.12) * (1.9 + good * 1.9);
    let chance = off < reach ? 0.78 - 0.44 * (off / reach) : 0.08;
    if (sweet) chance -= 0.1;
    if (isSeven) chance = 0.16 + good * 0.12;
    if (guess !== null) chance = Math.sign(guess) === Math.sign(ty - MID) ? 0.68 : 0.04;
    if (Math.abs(ty - MID) < 0.4) chance += 0.25;
    saved = rng() < chance;
  }
  s.shot = { by: p.id, ty, tz, T, saved, reached: false };
  s.stats.shots[p.team]++;
  s.still = null;
  s.charge = null;
  s.feint = null;
  s.phase = 'play';
  s.restart = null;
  p.cool = 0.5;
  s.events.push({ type: 'throw', by: p.id, style: jump ? 'jump' : 'stand' });
}

function leap(s: HandState, p: HPlayer) {
  const g = s.grip;
  g.dribbling = false;
  g.t = 0;
  p.jump = 0;
  // Der Absprung nimmt den Schwung mit, immer ein Stück Richtung Tor
  const end = endOf(p.team);
  const d = Math.hypot(end - p.x, MID - p.y) || 1;
  const [ux, uy] = [(end - p.x) / d, (MID - p.y) / d];
  const v = clamp(p.vx * ux + p.vy * uy, 2.6, 4.6);
  p.vx = ux * v + (p.vx - ux * (p.vx * ux + p.vy * uy)) * 0.4;
  p.vy = uy * v + (p.vy - uy * (p.vx * ux + p.vy * uy)) * 0.4;
  [p.fx, p.fy] = [ux, uy];
  s.events.push({ type: 'jump', by: p.id });
}

function fake(s: HandState, p: HPlayer, dx: number, dy: number) {
  const d = Math.hypot(dx, dy) || 1;
  s.grip.dribbling = false;
  s.feint = { id: p.id, t: 0.3, dx: dx / d, dy: dy / d };
  p.cool = 1.1;
  // Wer nah dran ist, fällt darauf herein und steht kurz
  for (const q of active(s, other(p.team))) if (!q.gk && Math.hypot(q.x - p.x, q.y - p.y) < 2.2) q.cool = Math.max(q.cool, 0.65);
  s.events.push({ type: 'feint', by: p.id });
}

// ---------------- Laufwege ----------------

function run(p: HPlayer, vx: number, vy: number, dt: number, grip = 22) {
  const dx = vx - p.vx;
  const dy = vy - p.vy;
  const d = Math.hypot(dx, dy);
  const k = d > 0 ? Math.min(1, (grip * dt) / d) : 0;
  p.vx += dx * k;
  p.vy += dy * k;
}
function goTo(p: HPlayer, x: number, y: number, max: number, dt: number) {
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.hypot(dx, dy);
  const v = Math.min(max, d * 4.5);
  run(p, d > 0.05 ? (dx / d) * v : 0, d > 0.05 ? (dy / d) * v : 0, dt);
}
function look(p: HPlayer, x: number, y: number, dt: number) {
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.05) return;
  const k = Math.min(1, dt * 12);
  p.fx += (dx / d - p.fx) * k;
  p.fy += (dy / d - p.fy) * k;
  const m = Math.hypot(p.fx, p.fy) || 1;
  p.fx /= m;
  p.fy /= m;
}

/** Wo steht der Mitspieler im Angriff? */
function attackSpot(s: HandState, p: HPlayer): [number, number] {
  let [d, y] = ATTACK[p.role];
  const sway = Math.sin(s.t * 1.25 + p.id * 1.7);
  const by = p.team ? W - s.ball.y : s.ball.y;
  if (p.role === 'KM') {
    // Kreisläufer sucht die Lücke in der Abwehrkette
    let top = -1e9;
    const [, mine] = [0, p.team ? W - p.y : p.y];
    for (let c = 6; c <= 14; c += 0.8) {
      const [cx, cy] = place(p.team, 6.5, c);
      const gap = Math.min(2.4, ...active(s, other(p.team)).filter((q) => !q.gk).map((q) => Math.hypot(q.x - cx, q.y - cy)));
      const v = gap - Math.abs(c - mine) * 0.16 - Math.abs(c - by) * 0.05;
      if (v > top) [top, y] = [v, c];
    }
  } else if (p.role === 'LA' || p.role === 'RA') d += s.ball.to === p.id ? -0.8 : 1.4 + sway * 0.5;
  else {
    d += s.ball.to === p.id ? -1.6 : sway * 0.9;
    y += (by - 10) * 0.12 + Math.cos(s.t * 0.8 + p.id) * 0.8;
  }
  const [x, yy] = place(p.team, d, y);
  return [x, yy];
}

/** Abwehr 6:0 am Kreis, wer dem Ball am nächsten ist, tritt heraus */
function defendSpot(s: HandState, p: HPlayer, wall: HPlayer[], out: number): [number, number] {
  const end = endOf(other(p.team));
  const n = wall.length;
  const i = wall.indexOf(p);
  const by = (s.ball.y - MID) / MID;
  if (p.id === out) {
    const c = s.ball.owner !== null ? s.players[s.ball.owner] : s.ball;
    if (goalDist(c.x, c.y, end) < 12.5) {
      const dx = end - c.x;
      const dy = MID - c.y;
      const d = Math.hypot(dx, dy) || 1;
      return pushOut(c.x + (dx / d) * 0.95, c.y + (dy / d) * 0.95, end, COURT.area + 0.15);
    }
    return arcPoint(end, clamp(by * 0.7, -0.8, 0.8), 8.4);
  }
  const u = (n < 2 ? 0 : -0.76 + (1.52 * i) / (n - 1)) * (p.team ? -1 : 1);
  return arcPoint(end, clamp(u * 0.94 + by * 0.13, -0.86, 0.86), COURT.area + 0.75);
}

// ---------------- Der Computer am Ball ----------------

function brain(s: HandState, p: HPlayer, dt: number, rng: Rng) {
  const end = endOf(p.team);
  const skill = p.team === 0 ? 0.55 : s.skill;
  const gd = goalDist(p.x, p.y, end);
  if (p.jump >= 0) {
    if (p.jump > s.think) shoot(s, p, null, rng, 0.35 + skill * 0.6);
    return;
  }
  s.think -= dt;
  const foes = active(s, other(p.team)).filter((q) => !q.gk);
  const dist = (q: HPlayer) => Math.hypot(q.x - p.x, q.y - p.y);
  const ux = (end - p.x) / (Math.hypot(end - p.x, MID - p.y) || 1);
  const uy = (MID - p.y) / (Math.hypot(end - p.x, MID - p.y) || 1);
  const ahead = foes.filter((q) => (q.x - p.x) * ux + (q.y - p.y) * uy > 0 && Math.abs((q.x - p.x) * uy - (q.y - p.y) * ux) < 0.85 && dist(q) < 4.5);
  const near = Math.min(9, ...ahead.map(dist));
  const wing = Math.abs(p.y - MID) > 7;
  if (s.think <= 0) {
    s.think = 0.46 - skill * 0.3 + rng() * 0.3;
    const must = s.attackT > PASSIVE_S - 4 || (s.warned && s.passes >= PASSIVE_PASSES - 1) || (s.grip.dribbled && !s.grip.dribbling && (stepsOf(s) >= 2 || s.grip.t > 1.8));
    // freie Bahn oder Zeitnot: Sprungwurf
    const lane = 1 - ahead.length * 0.24 + (near > 2 ? 0.25 : 0);
    const want = gd < 7.8 ? 0.95 : gd < 9.6 ? 0.62 : gd < 11.4 ? 0.26 : 0;
    const angle = wing ? (Math.abs(p.x - end) > 2.6 ? 0.6 : 0.25) : 1;
    if (gd < 13 && rng() < (must ? 0.9 : want * lane * angle * (0.6 + skill * 0.6))) {
      leap(s, p);
      s.think = 0.24 + rng() * 0.3;
      return;
    }
    if (near < 1.7 && p.cool <= 0 && !s.grip.dribbled && rng() < 0.1 + skill * 0.4) return fake(s, p, -uy * (rng() < 0.5 ? 1 : -1) + ux * 0.6, ux * (rng() < 0.5 ? 1 : -1) + uy * 0.6);
    if (gd < 16 && rng() < (near < 2 ? 0.62 : 0.26)) {
      // Kreisläufer frei? Sonst Nachbar im Rückraum oder außen
      const km = active(s, p.team).find((q) => q.role === 'KM' && q.id !== p.id);
      const gap = km ? Math.min(...foes.map((q) => Math.hypot(q.x - km.x, q.y - km.y))) : 0;
      if (km && gap > 1.25 && rng() < 0.4 + skill * 0.35) return pass(s, p, km.id);
      const side = rng() < 0.5 ? 1 : -1;
      const to = handPassTarget(s, { mx: rng() * 0.4 * dirOf(p.team), my: side });
      if (to !== null) return pass(s, p, to);
    }
  }
  // zur Lücke ziehen
  const dodge = near < 2.4 ? (ahead[0].y > p.y ? -1 : 1) : 0;
  const max = s.attackT < 5 && gd > 14 ? 6.8 : gd > 12 ? 5.8 : 4.8;
  const hold = gd < 6.6 && !wing;
  run(p, hold ? 0 : ux * max, (hold ? 0 : uy * max * (gd > 12 ? 0.3 : 1)) + dodge * 2.6, dt);
}

// ---------------- Ein Zeitschritt ----------------

export function stepHand(old: HandState, input: HandInput, dt: number, rng: Rng): HandState {
  const s: HandState = {
    ...old, players: old.players.map((p) => ({ ...p })), ball: { ...old.ball }, grip: { ...old.grip }, score: [...old.score], shot: old.shot && { ...old.shot },
    feint: old.feint && { ...old.feint }, stats: { shots: [...old.stats.shots], saves: [...old.stats.saves] }, events: [], phaseT: old.phaseT + dt, t: old.t + dt,
  };
  if (s.phase === 'over') return s;
  const b = s.ball;

  // Uhr: läuft weiter, steht nur beim Siebenmeter und in der Halbzeit (2:8)
  if (s.phase !== 'seven' && s.phase !== 'half') s.time += dt;
  for (const p of s.players) {
    p.cool = Math.max(0, p.cool - dt);
    p.block = Math.max(0, p.block - dt);
    if (p.out > 0) {
      if (s.phase !== 'half') p.out -= dt;
      Object.assign(p, { x: L / 2 + dirOf(p.team) * -(4 + (p.id % 7) * 0.7), y: -1.7, vx: 0, vy: 0, fx: 0, fy: 1, jump: -1 });
      if (p.out <= 0) {
        // Wer dreimal draußen war, bleibt draußen: Ein anderer kommt (16:8)
        if (p.red) Object.assign(p, { red: false, twos: 0, yellow: false, shirt: p.shirt + 20 });
        p.out = 0;
        p.y = 0.4;
      }
    }
  }
  if (s.time >= HALF_S && (s.phase === 'play' || s.phase === 'set') && b.kind !== 'shot' && (b.owner === null || s.players[b.owner].jump < 0)) {
    s.events.push({ type: 'whistle' });
    if (s.half === 2) {
      s.phase = 'over';
      return s;
    }
    s.phase = 'half';
    s.phaseT = 0;
    s.still = null;
    s.events.push({ type: 'call', key: 'halbzeit', team: 0 });
  }

  // --- Phasen ---
  if (s.phase === 'goal' && s.phaseT > 1.7) {
    s.phase = 'throwoff';
    s.phaseT = 0;
    kickoff(s, other(s.side), rng);
  } else if (s.phase === 'half' && s.phaseT > 2.6) {
    s.half = 2;
    s.time = 0;
    s.phase = 'throwoff';
    s.phaseT = -0.8;
    kickoff(s, 1, rng); // 10:1: zweite Halbzeit wirft das andere Team an
  } else if (s.phase === 'throwoff' && s.phaseT > 1.1) {
    // 10:3: Pfiff, dann muss der Ball innerhalb von 3 Sekunden weg
    s.phase = 'play';
    s.events.push({ type: 'whistle' });
    const p = s.players[b.owner!];
    const to = active(s, p.team).find((q) => q.role === 'RM') ?? active(s, p.team).find((q) => !q.gk && q.id !== p.id)!;
    s.still = null;
    pass(s, p, to.id);
  } else if (s.phase === 'set' && s.phaseT > (s.restart!.kind === 'abwurf' ? 0.8 : 0.85)) {
    s.phase = 'play';
    s.grip = { t: 0, dist: 0, dribbled: false, dribbling: false };
  }

  const live = s.phase === 'play';
  const owner = b.owner === null ? null : s.players[b.owner];
  const human = s.players[s.controlled];
  const has = owner?.id === human.id;

  // --- Eingaben am Ball ---
  if (has && (live || (s.phase === 'seven' && s.phaseT > 1.5))) {
    const p = human;
    const aim = { side: input.my, high: input.mx };
    const gd = goalDist(p.x, p.y, L);
    if (s.charge !== null) s.charge += dt;
    if (s.phase === 'seven') {
      if (input.press) s.charge = 0;
      if (input.release && s.charge !== null) shoot(s, p, aim, rng, 0.72);
    } else {
      if (input.press && !p.gk && p.jump < 0) {
        s.charge = 0;
        if (s.still === null && gd < 12.5) leap(s, p);
      }
      if (input.release && s.charge !== null) shoot(s, p, aim, rng, 0.72);
      else if (input.pass) {
        const to = handPassTarget(s, input);
        if (to !== null) pass(s, p, to);
      } else if (input.pivot) {
        const km = active(s, 0).find((q) => q.role === 'KM' && q.id !== p.id);
        const to = km?.id ?? handPassTarget(s, input);
        if (to !== null) pass(s, p, to);
      } else if (input.feint && p.jump < 0 && !p.gk && p.cool <= 0 && s.still === null) {
        const side = Math.abs(input.my) > 0.2 ? Math.sign(input.my) : p.y > MID ? -1 : 1;
        fake(s, p, 0.55, side);
      }
    }
  } else if (s.side === 1 && live && human.out <= 0) {
    if (input.stop) tackle(s, human, rng, 0.75);
    if (input.block && human.block <= 0 && human.jump < 0) {
      human.block = 0.7;
      s.events.push({ type: 'raise', by: human.id });
    }
  }
  if (input.release) s.charge = null;

  // --- Wer deckt? ---
  s.swapT -= dt;
  if (s.side === 1 || (b.owner === null && b.kind !== 'pass')) pickDefender(s, input.swap);

  const walls = ([0, 1] as Team[]).map((t) => WALL.map((r) => active(s, t).find((p) => p.role === r)).filter((p): p is HPlayer => !!p));
  const nearest = ([0, 1] as Team[]).map((t) => {
    if (t === s.side) return -1;
    const target = b.owner !== null ? s.players[b.owner] : b.to >= 0 ? s.players[b.to] : b;
    // Wer schon draußen ist, bleibt etwas länger dran
    return walls[t].slice().sort((p, q) => Math.hypot(p.x - target.x, p.y - target.y) - Math.hypot(q.x - target.x, q.y - target.y))[0]?.id ?? -1;
  });
  const loose = b.owner === null && b.kind === 'loose';
  const chaser = loose ? s.players.filter((p) => p.out <= 0 && !p.gk).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y)).filter((p, i, a) => a.findIndex((q) => q.team === p.team) === i).map((p) => p.id) : [];

  // --- Bewegung ---
  s.stamina = clamp(s.stamina + (input.sprint && Math.hypot(input.mx, input.my) > 0.3 ? -0.13 : 0.09) * dt, 0, 1);
  for (const p of s.players) {
    if (p.out > 0) continue;
    const mineBall = b.owner === p.id;
    if (p.jump >= 0) {
      p.jump += dt;
      if (mineBall && live && p.id !== s.controlled) brain(s, p, dt, rng);
      if (p.jump >= JUMP_S) {
        p.jump = -1;
        if (mineBall && live) {
          // mit dem Ball gelandet: im Torraum gibt es Abwurf (6:2a), davor zählt es als Schritt
          if (goalDist(p.x, p.y, endOf(p.team)) < COURT.area) {
            restart(s, 'abwurf', other(p.team), 0, 0, 'kreis', rng, p.id);
            return finish(s, old, dt, rng);
          }
          s.charge = null;
          s.grip.dribbled = true;
          s.grip.dist = Math.max(s.grip.dist, STEP_M * 2);
        }
      }
    } else if (p.gk) keeperMove(s, p, dt);
    else if (s.phase === 'half' || s.phase === 'goal' || s.phase === 'throwoff') {
      const thrower = s.phase === 'throwoff' && mineBall;
      const team = s.phase === 'goal' ? other(s.side) : s.side;
      if (s.phase === 'goal' && p.team === s.side && s.phaseT < 1.1) run(p, 0, 0, dt);
      else if (thrower) goTo(p, L / 2 - dirOf(p.team) * 0.2, MID, 7, dt);
      else if (p.team === team || s.phase === 'half') goTo(p, ...place(p.team, ...START[p.role]), 6.6, dt);
      else goTo(p, ...defendSpot(s, p, walls[p.team], -1), 6.2, dt);
      look(p, thrower ? endOf(p.team) : b.x, thrower ? MID : b.y, dt);
    } else if (s.still === p.id) {
      const r = s.restart!;
      if (live) run(p, 0, 0, dt, 60);
      else {
        const d = Math.hypot(r.x - p.x, r.y - p.y);
        if (d < 0.25) Object.assign(p, { x: r.x, y: r.y, vx: 0, vy: 0 });
        else run(p, ((r.x - p.x) / d) * Math.max(2, Math.min(7.5, d * 6)), ((r.y - p.y) / d) * Math.max(2, Math.min(7.5, d * 6)), dt, 60);
      }
      look(p, endOf(p.team), s.phase === 'seven' || r.kind !== 'einwurf' ? MID : MID, dt);
    } else if (s.feint?.id === p.id) {
      s.feint.t -= dt;
      run(p, s.feint.dx * 7.4, s.feint.dy * 7.4, dt, 90);
      look(p, endOf(p.team), MID, dt);
      if (s.feint.t <= 0) s.feint = null;
    } else if (p.id === s.controlled && Math.hypot(input.mx, input.my) > 0.12 && s.phase !== 'seven') {
      const m = Math.hypot(input.mx, input.my);
      const k = Math.min(1, m) / m;
      const fast = input.sprint && s.stamina > 0.02;
      let max = fast ? 7.1 : 5.3;
      if (mineBall) max *= s.grip.dribbling ? 0.9 : 0.95;
      run(p, input.mx * k * max, input.my * k * max, dt);
      if (mineBall) look(p, p.x + p.vx, p.y + p.vy, dt);
      else look(p, b.x, b.y, dt);
    } else if (mineBall) {
      if (p.id === s.controlled) run(p, 0, 0, dt);
      else if (live) brain(s, p, dt, rng);
      look(p, endOf(p.team), MID, dt);
    } else if (chaser.includes(p.id) && live) {
      goTo(p, b.x + b.vx * 0.15, b.y + b.vy * 0.15, 6.8, dt);
      look(p, b.x, b.y, dt);
    } else if (b.kind === 'pass' && b.to === p.id) {
      const [x, y] = [b.x + b.vx * 0.12, b.y + b.vy * 0.12];
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < 2.4) goTo(p, x, y, 5.5, dt);
      else goTo(p, ...attackSpot(s, p), 5.5, dt);
      look(p, b.x, b.y, dt);
    } else if (p.team === s.side) {
      let [x, y] = attackSpot(s, p);
      const mine = Math.abs(p.x - endOf(p.team));
      if (s.phase === 'set' || s.phase === 'seven' || (s.still !== null && s.restart?.kind === 'frei')) [x, y] = pushOut(x, y, endOf(p.team), COURT.free + 0.3); // 13:7, 14:7
      goTo(p, x, y, mine > 16 ? (p.role === 'LA' || p.role === 'RA' ? 7.4 : 6.4) : 4.6, dt);
      look(p, b.x, b.y, dt);
    } else {
      let [x, y] = s.phase === 'seven' ? pushOut(...defendSpot(s, p, walls[p.team], -1), endOf(other(p.team)), COURT.free + 0.3) : defendSpot(s, p, walls[p.team], nearest[p.team]);
      if (s.still !== null && live === false) [x, y] = awayFrom(s, x, y);
      const back = goalDist(p.x, p.y, endOf(other(p.team)));
      goTo(p, x, y, p.cool > 0.3 && live ? 1.6 : back > 13 ? 6.9 : 4.4 + s.skill * (p.team ? 0.8 : 0.3), dt);
      look(p, b.x, b.y, dt);
      if (live && owner && p.id !== s.controlled) defenderActs(s, p, owner, dt, rng);
      if ((s.phase as Phase) !== 'play' && live) return finish(s, old, dt, rng);
    }
  }
  bodies(s, dt, rng, live);

  // --- Ballführender: Schritte, 3 Sekunden, Prellen ---
  const now = b.owner === null ? null : s.players[b.owner];
  if (now && s.phase === 'play') {
    const g = s.grip;
    if (s.still === now.id) {
      g.t += dt;
      const mine = now.id === s.controlled;
      if (g.t > (mine ? 2.7 : 0.35)) {
        const to = handPassTarget(s, now.gk ? { mx: dirOf(now.team) * 0.2, my: rng() - 0.5 } : { mx: 0, my: rng() < 0.5 ? -1 : 1 });
        if (to !== null) pass(s, now, to);
      }
    } else if (now.jump < 0) {
      if (g.dribbling) g.t = 0;
      else {
        g.t += dt;
        g.dist += Math.hypot(now.vx, now.vy) * dt;
      }
      if (!g.dribbled && (g.dist > STEP_M * MAX_STEPS || g.t > HOLD_S - 0.4)) {
        // 7:4: einmal darf geprellt werden; das Spiel fängt von selbst damit an
        g.dribbled = g.dribbling = true;
        g.dist = 0;
      } else if (g.dribbled && !g.dribbling && g.dist > STEP_M * (MAX_STEPS + 0.6)) {
        restart(s, 'frei', other(now.team), now.x, now.y, 'schritt', rng, now.id);
      } else if (g.dribbled && !g.dribbling && g.t > HOLD_S) restart(s, 'frei', other(now.team), now.x, now.y, 'drei', rng, now.id);
    }
  }
  if (s.phase === 'seven' && b.owner !== null) {
    const p = s.players[b.owner];
    if (old.phaseT <= 1.5 && s.phaseT > 1.5) s.events.push({ type: 'whistle' });
    if (p.id !== s.controlled || p.team === 1) {
      if (s.phaseT > 1.5 && s.phaseT > s.think) shoot(s, p, null, rng, 0.4 + s.skill * 0.5, p.team === 1 && Math.abs(input.my) > 0.4 ? input.my : null);
    } else if (s.phaseT > 1.5 + HOLD_S + 0.6) restart(s, 'frei', other(p.team), p.x, p.y, 'drei', rng, p.id); // 14:4
  }

  // --- passives Spiel (7:11, 7:12) ---
  if (s.phase === 'play' && b.kind !== 'shot') {
    s.attackT += dt;
    if (!s.warned && s.attackT > PASSIVE_S) {
      s.warned = true;
      s.passes = 0;
      s.events.push({ type: 'call', key: 'arm', team: s.side });
    } else if (s.warned && s.attackT > PASSIVE_S + 9 && b.owner !== null && s.players[b.owner].jump < 0) {
      restart(s, 'frei', other(s.side), b.x, b.y, 'passiv', rng);
    }
  }
  return finish(s, old, dt, rng);
}

/** Anwurf in der Mitte (Regel 10) */
function kickoff(s: HandState, team: Team, rng: Rng) {
  const p = active(s, team).find((q) => q.role === 'KM') ?? active(s, team).find((q) => q.role !== 'TW')!;
  give(s, p.id, rng);
  s.attackT = 0;
  s.warned = false;
  s.passes = 0;
  s.still = null;
  s.restart = null;
}

/** Gegner halten 3 m Abstand vom Werfer (13:8), dürfen aber direkt am Torraum stehen */
function awayFrom(s: HandState, x: number, y: number): [number, number] {
  const r = s.restart!;
  const d = Math.hypot(x - r.x, y - r.y);
  if (d >= 3) return [x, y];
  const end = endOf(s.side);
  const k = 3 / Math.max(0.2, d);
  return pushOut(r.x + (x - r.x) * k, r.y + (y - r.y) * k, end, COURT.area + 0.2);
}

function pickDefender(s: HandState, swap: boolean) {
  const b = s.ball;
  const end = 0;
  const list = active(s, 0).filter((p) => !p.gk).sort((p, q) => score(p) - score(q));
  function score(p: HPlayer) {
    // lieber jemand zwischen Ball und eigenem Tor
    return Math.hypot(p.x - b.x, p.y - b.y) + (Math.abs(p.x - end) > Math.abs(b.x - end) + 0.5 ? 2.5 : 0);
  }
  if (!list.length) return;
  const cur = s.players[s.controlled];
  if (swap) {
    s.controlled = (list[0].id === cur.id ? list[1] ?? list[0] : list[0]).id;
    s.swapT = 1.6;
  } else if (cur.out > 0 || cur.gk || cur.team === 1 || (s.swapT <= 0 && score(list[0]) + 1.4 < score(cur))) {
    s.controlled = list[0].id;
    s.swapT = 0.7;
  }
}

function defenderActs(s: HandState, p: HPlayer, c: HPlayer, dt: number, rng: Rng) {
  if (c.team === p.team || c.gk || p.cool > 0) return;
  const d = Math.hypot(c.x - p.x, c.y - p.y);
  const sharp = p.team === 1 ? s.skill : 0.5;
  if (c.jump >= 0) {
    if (d < 2.6 && p.block <= 0 && c.jump < 0.3 && rng() < dt * (2.5 + sharp * 4)) {
      p.block = 0.7;
      s.events.push({ type: 'raise', by: p.id });
    } else if (d < 1.1 && rng() < dt * 0.28) tackle(s, p, rng, sharp);
    return;
  }
  if (d < 1.25 && goalDist(c.x, c.y, endOf(c.team)) < 12 && rng() < dt * (0.1 + sharp * 0.2)) tackle(s, p, rng, sharp);
}

function keeperMove(s: HandState, p: HPlayer, dt: number) {
  const b = s.ball;
  const end = endOf(other(p.team));
  const out = end ? -1 : 1;
  const holds = b.owner === p.id;
  if (holds) {
    goTo(p, end + out * 4, MID, 5, dt);
    look(p, L - end, MID, dt);
    return;
  }
  if (s.shot && s.players[s.shot.by].team !== p.team) {
    // zum Ball: ganz, wenn er ihn bekommt, sonst nur ein Stück
    const left = Math.max(0.05, s.shot.T - b.t);
    const goal = s.shot.saved ? s.shot.ty : p.y + (s.shot.ty - p.y) * 0.35;
    const v = b.t < 0.08 ? 0 : clamp((goal - p.y) / left, -5.5, 5.5);
    run(p, 0, v, dt, 60);
    look(p, b.x, b.y, dt);
    return;
  }
  if (b.owner === null && b.kind === 'loose' && goalDist(b.x, b.y, end) < COURT.area) goTo(p, b.x, b.y, 5.5, dt);
  else {
    const dx = b.x - end;
    const dy = b.y - MID;
    const d = Math.hypot(dx, dy) || 1;
    const r = s.phase === 'seven' ? 2.6 : clamp(d * 0.12, 0.8, 1.5);
    goTo(p, end + (dx / d) * r * (Math.abs(dx) < 3 ? 0.6 : 1), clamp(MID + (dy / d) * r * 1.05, MID - 1.35, MID + 1.35), 3.4, dt);
  }
  look(p, b.x, b.y, dt);
}

/** Körper gegen Körper, Torraumlinie, Hallenrand */
function bodies(s: HandState, dt: number, rng: Rng, live: boolean) {
  const b = s.ball;
  const list = s.players.filter((p) => p.out <= 0);
  const c = b.owner !== null ? s.players[b.owner] : null;
  for (const p of list) {
    if (c && live && p.team !== c.team && !p.gk && !c.gk && c.jump < 0 && p.jump < 0 && s.still === null) {
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.85) {
        const v = Math.hypot(c.vx, c.vy);
        const into = (c.vx * dx + c.vy * dy) / Math.max(0.1, d);
        // Stürmerfoul: mit Tempo in einen, der schon steht (8:2)
        if (into > 5.4 && Math.hypot(p.vx, p.vy) < 1.3 && c.cool <= 0) {
          c.cool = 1;
          if (rng() < 0.3) return restart(s, 'frei', p.team, c.x, c.y, 'stuermer', rng, c.id);
        }
        if (into > 0 && v > 0) {
          const k = Math.min(1, dt * 14);
          c.vx -= (dx / d) * into * k;
          c.vy -= (dy / d) * into * k;
        }
      }
    }
  }
  for (const p of list) {
    const wasIn = goalDist(p.x, p.y, 0) < COURT.area || goalDist(p.x, p.y, L) < COURT.area;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.jump < 0 && !p.gk)
      for (const end of [0, L]) {
        const gd = goalDist(p.x, p.y, end);
        if (gd >= COURT.area + 0.05) continue;
        // 6:1: Der Torraum gehört dem Torwart. Wer nach dem Sprung drin landet, läuft hinaus
        const [x, y] = pushOut(p.x, p.y, end, COURT.area + 0.06);
        const d = Math.hypot(x - p.x, y - p.y);
        const k = wasIn && d > 0.12 ? Math.min(1, (4.5 * dt) / d) : 1;
        p.x += (x - p.x) * k;
        p.y += (y - p.y) * k;
      }
    if (p.gk) {
      const end = endOf(other(p.team));
      p.x = clamp(p.x, end ? L - 5 : 0.3, end ? L - 0.3 : 5);
      p.y = clamp(p.y, MID - 5, MID + 5);
    }
    const edge = s.still === p.id ? 0 : 0.35;
    p.x = clamp(p.x, edge, L - edge);
    p.y = clamp(p.y, edge, W - edge);
  }
  // niemand steht im anderen
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const p = list[i];
      const q = list[j];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.hypot(dx, dy);
      const min = p.team === q.team ? 0.75 : 0.62;
      if (d >= min || d < 1e-4 || p.gk || q.gk) continue;
      const k = (min - d) / d / 2;
      const a = p.jump >= 0 || s.still === p.id ? 0 : 1;
      const e = q.jump >= 0 || s.still === q.id ? 0 : 1;
      p.x -= dx * k * a;
      p.y -= dy * k * a;
      q.x += dx * k * e;
      q.y += dy * k * e;
    }
}

/** Ballflug, Block, Parade, Tor, Aus */
function finish(s: HandState, old: HandState, dt: number, rng: Rng): HandState {
  const b = s.ball;
  if (b.owner !== null) {
    const p = s.players[b.owner];
    b.x = p.x + p.fx * 0.35;
    b.y = p.y + p.fy * 0.35;
    b.z = p.jump >= 0 ? 2.4 : 1.1;
    if (s.grip.dribbling) b.z = Math.abs(Math.cos(s.t * 7.2)) * 0.9 + 0.1;
    const beat = (t: number) => Math.floor((t * 7.2) / Math.PI + 0.5);
    if (s.grip.dribbling && beat(s.t) !== beat(old.t)) s.events.push({ type: 'bounce', v: 5 });
    return s;
  }
  const px = b.x;
  b.t += dt;
  if (b.kind === 'pass') {
    // Der Ball findet seinen Fänger: leichte Korrektur, damit Pässe im Laufen ankommen
    const q = s.players[b.to];
    const left = Math.hypot(q.x - b.x, q.y - b.y) / Math.max(4, Math.hypot(b.vx, b.vy));
    if (left > 0.05) {
      const k = Math.min(1, dt * 5);
      b.vx += ((q.x - b.x) / left - b.vx) * k;
      b.vy += ((q.y - b.y) / left - b.vy) * k;
    }
  }
  b.vz -= 9.8 * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.z < 0.1) {
    b.z = 0.1;
    if (b.vz < -1.5) s.events.push({ type: 'bounce', v: -b.vz });
    b.vz = b.vz < -1.2 ? -b.vz * 0.62 : 0;
    if (b.kind !== 'pass') {
      b.vx *= 0.8;
      b.vy *= 0.8;
    }
  }
  if (b.kind === 'loose') {
    b.vx *= 1 - dt * 0.7;
    b.vy *= 1 - dt * 0.7;
  }
  if (s.phase === 'goal') {
    // im Netz
    const end = b.x > L / 2 ? L : 0;
    if (Math.abs(b.x - end) > 0.85) b.vx = b.vy = 0;
    b.x = clamp(b.x, -0.95, L + 0.95);
    return s;
  }
  if (s.phase !== 'play') return s;
  const team = b.last;
  const foes = active(s, other(team));

  if (b.kind === 'shot') {
    const end = endOf(team);
    const shot = s.shot!;
    const keeper = foes.find((p) => p.gk);
    if (keeper && !shot.reached && b.t > 0.07) {
      shot.reached = true;
      s.events.push({ type: 'reach', by: keeper.id, side: Math.sign(shot.ty - keeper.y) * (Math.abs(shot.ty - keeper.y) < 0.3 ? 0 : 1), high: shot.tz > 1 });
    }
    // Block: Arme oben und in der Flugbahn
    for (const p of foes) {
      if (p.gk || b.tried.includes(p.id) || Math.hypot(p.x - b.x, p.y - b.y) > 0.6) continue;
      b.tried = [...b.tried, p.id];
      const top = p.block > 0 ? 2.95 : 2.05;
      if (b.z < top && rng() < (p.block > 0 ? 0.42 : 0.1)) {
        s.events.push({ type: 'block', by: p.id });
        Object.assign(b, { vx: -b.vx * (0.1 + rng() * 0.2), vy: (rng() - 0.5) * 9, vz: 1.5 + rng() * 2.5, kind: 'loose', last: p.team, by: p.id, t: 0 });
        s.shot = null;
        return s;
      }
    }
    if (shot.saved && keeper && Math.abs(end - b.x) < Math.abs(end - keeper.x) + 0.35) {
      s.stats.saves[keeper.team]++;
      s.shot = null;
      const r = rng();
      s.events.push({ type: 'save', by: keeper.id, caught: r < 0.4 });
      if (r < 0.4) {
        restart(s, 'abwurf', keeper.team, 0, 0, null, rng);
        return s;
      }
      // Abgewehrt: ins Feld zurück oder über die Torauslinie. Vom Torwart ins Aus gibt Abwurf (12:1)
      const back = r < 0.72;
      Object.assign(b, { vx: (back ? -1 : 0.6) * dirOf(team) * (3 + rng() * 5), vy: (Math.sign(shot.ty - MID) || 1) * (3 + rng() * 5), vz: 1 + rng() * 3, kind: 'loose', last: keeper.team, by: keeper.id, t: 0 });
      s.attackT = Math.min(s.attackT, 8);
      s.warned = false;
      return s;
    }
  }
  if (b.kind === 'pass') {
    const q = s.players[b.to];
    // abfangen
    for (const p of foes) {
      if (p.gk || b.t < 0.09 || b.tried.includes(p.id) || Math.hypot(p.x - b.x, p.y - b.y) > 0.62 || b.z > 2.35) continue;
      b.tried = [...b.tried, p.id];
      if (rng() < (p.team === 1 ? 0.1 + s.skill * 0.18 : p.id === s.controlled ? 0.42 : 0.18)) {
        s.events.push({ type: 'steal', by: p.id });
        give(s, p.id, rng);
        return s;
      }
    }
    if (Math.hypot(q.x - b.x, q.y - b.y) < 0.75 && b.z < 2.6 && q.out <= 0) {
      give(s, q.id, rng);
      s.events.push({ type: 'catch', by: q.id });
      // Beim fünften gefangenen Pass nach dem Warnzeichen ist Schluss (7:12)
      if (s.warned && ++s.passes > PASSIVE_PASSES) restart(s, 'frei', other(s.side), b.x, b.y, 'passiv', rng);
      return s;
    }
    if (b.t > 1.7 || q.out > 0) Object.assign(b, { kind: 'loose', to: -1 });
  }
  // Tor, Pfosten, Aus
  const end = b.x > L / 2 ? L : 0;
  if ((b.x - end) * (px - end) <= 0 || b.x <= 0 || b.x >= L) {
    const dy = Math.abs(b.y - MID);
    const post = (dy > goalW / 2 - 0.02 && dy < goalW / 2 + 0.14 && b.z < goalH + 0.1) || (b.z > goalH - 0.02 && b.z < goalH + 0.14 && dy < goalW / 2);
    if (post) {
      s.events.push({ type: 'post' });
      Object.assign(b, { x: end + (end ? -0.1 : 0.1), vx: -b.vx * 0.4, vy: b.vy * 0.5 + (rng() - 0.5) * 4, vz: 1 + rng() * 2, kind: 'loose', t: 0 });
      s.shot = null;
      return s;
    }
    if (dy < goalW / 2 && b.z < goalH) {
      const t: Team = end ? 0 : 1;
      s.score[t]++;
      s.side = t;
      s.phase = 'goal';
      s.phaseT = 0;
      s.shot = null;
      s.still = null;
      b.vx *= 0.35;
      b.vy *= 0.35;
      s.events.push({ type: 'goal', team: t, by: b.by });
      return s;
    }
    s.shot = null;
    // Torauslinie: vom Abwehrspieler Einwurf an der Ecke, sonst Abwurf (11:1, 12:1)
    const def: Team = end ? 1 : 0;
    if (b.last === def && !s.players[b.by].gk) restart(s, 'einwurf', other(def), end + (end ? -0.05 : 0.05), b.y < MID ? 0.05 : W - 0.05, 'einwurf', rng);
    else restart(s, 'abwurf', def, 0, 0, 'abwurf', rng);
    return s;
  }
  if (b.y <= 0 || b.y >= W) {
    s.shot = null;
    restart(s, 'einwurf', other(b.last), clamp(b.x, 0.1, L - 0.1), b.y <= 0 ? 0.05 : W - 0.05, 'einwurf', rng);
    return s;
  }
  if (b.kind === 'loose' && b.t > 0.12) {
    for (const e of [0, L])
      if (goalDist(b.x, b.y, e) < COURT.area && b.z < 0.6) {
        // Am Boden im Torraum gehört der Ball dem Torwart (6:5)
        const k = active(s, e ? 1 : 0).find((p) => p.gk)!;
        if (Math.hypot(k.x - b.x, k.y - b.y) < 1.1) restart(s, 'abwurf', k.team, 0, 0, null, rng);
        return s;
      }
    const got = s.players.filter((p) => p.out <= 0 && !p.gk && Math.hypot(p.x - b.x, p.y - b.y) < 0.8 && b.z < 2.2).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
    if (got) {
      give(s, got.id, rng);
      s.events.push({ type: 'catch', by: got.id });
    }
  }
  return s;
}
