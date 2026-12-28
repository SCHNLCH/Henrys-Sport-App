// Fußball: 11 gegen 11 mit den gebauten Trikots. Reine Spiellogik (Physik, Ballbesitz, Tore, KI), keine Grafik.
// Koordinaten in Metern: x = Spielfeldlänge (Team 0 greift Richtung x = L an), y = Breite, z = Höhe.
import {
  AI_DIFFICULTY,
  SOCCER_AI_SKILL,
  SOCCER_BONUS_ON_TIMEOUT_TO_LEADER,
  SOCCER_BONUS_POINTS,
  SOCCER_GOALS_TO_WIN,
  SOCCER_PLAYERS_PER_TEAM,
  SOCCER_TIME_LIMIT_S,
} from './config';
import type { Rng } from './rng';
import type { Attr, SquadMember } from './team';
import { conditionsAt, DRY, effects, type Conditions, type Weather } from './weather';

export const PITCH = { L: 84, W: 54, goalW: 7.3, goalH: 2.44, boxDepth: 13, boxW: 30 } as const;
export type Team = 0 | 1;

export interface SPlayer {
  id: number;
  team: Team;
  gk: boolean;
  num: number;
  /** Name und echte Rückennummer, wenn ein Kader übergeben wurde */
  name?: string;
  shirt?: number;
  /** Trainingswerte 0..99, 50 = normal */
  attr?: Attr;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Blickrichtung (für Dribbeln und Schüsse) */
  fx: number;
  fy: number;
  homeX: number;
  homeY: number;
  /** Laufweg ohne Ball: Ziel, Tempo (0..1) und wie lange er noch gilt */
  run?: { x: number; y: number; pace: number; t: number };
  /** Begleitet den Ballführenden: Platz in der Gruppe, Abstand zu ihm und wie lange der noch gilt */
  escort?: { slot: number; x: number; y: number; t: number };
  /** Halt auf dem Platz, 1 = trocken */
  grip: number;
  /** Sekunden bis zum nächsten Zweikampf: nach Ballverlust oder verfehlter Grätsche */
  stun: number;
}

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  owner: number | null;
  lastTouch: Team | null;
  lastTouchId: number | null;
  /** Spieler, der den Ball gerade nicht annehmen darf (eben geschossen), und wie lange noch */
  blockId: number | null;
  blockT: number;
  /** Sekunden, in denen die Gegner den gespielten Pass noch nicht lesen */
  readT: number;
  /** Sekunden, in denen der freigespitzelte Ball niemandem gehört */
  freeT: number;
}

export type SoccerEvent =
  /** by = letzter Spieler am Ball (null, wenn unbekannt) */
  | { type: 'goal'; team: Team; by: number | null }
  | { type: 'kick'; team: Team; kind: 'shot' | 'pass' | 'clear'; by: number }
  | { type: 'skill'; team: Team; by: number }
  | { type: 'tackle'; team: Team; by: number }
  | { type: 'save'; team: Team; by: number }
  | { type: 'post' }
  | { type: 'end' };

export interface SoccerState {
  players: SPlayer[];
  ball: Ball;
  score: [number, number];
  time: number;
  phase: 'kickoff' | 'play' | 'goal' | 'over';
  phaseT: number;
  kickoffTeam: Team;
  /** id des Spielers, den der Mensch steuert (Team 0) */
  controlled: number;
  switchT: number;
  /** Ausdauer des Menschen, 0..1 */
  stamina: number;
  /** Sekunden ohne Joystick; danach läuft der gewählte Spieler von selbst weiter */
  idleT: number;
  /** Mitspieler, zu dem gerade ein eigener Pass unterwegs ist */
  receiver: number | null;
  /** Knopf kurz vor der Ballannahme gedrückt: wird direkt danach ausgeführt */
  queued: { kind: 'shoot' | 'pass' | 'through'; t: number } | null;
  /** Zweikampf um den Ball: 0 = sicher, 1 = verloren */
  duel: number;
  /** Sekunden bis zum nächsten Trick */
  skillT: number;
  /** Sekunden, in denen der Antritt nach dem Trick noch wirkt */
  burstT: number;
  /** Sekunden, in denen der neue Ballführer den Ball nicht verlieren kann */
  guard: number;
  skill: number;
  weather: Weather;
  /** Startwert der Partie: bestimmt, wann das Wetter umschlägt */
  seed: number;
  cond: Conditions;
  events: SoccerEvent[];
}

export interface SoccerInput {
  /** Joystick: mx = vorwärts (Richtung gegnerisches Tor), my = nach rechts; je -1..1 */
  mx: number;
  my: number;
  shoot: boolean;
  pass: boolean;
  /** Schusskraft 0..1 (Knopf halten). Ohne Angabe: 0.5 */
  power?: number;
  /** schneller laufen, solange die Ausdauer reicht */
  sprint?: boolean;
  /** Steilpass: Ball in den freien Raum vor den Mitspieler */
  through?: boolean;
  /** anderen Feldspieler steuern (nur ohne Ball) */
  swap?: boolean;
  /** Knopf halten ohne Ball: den Ballführer von selbst stellen, der Joystick lenkt mit */
  press?: boolean;
  /** Knopf halten ohne Ball: der nächste Mitspieler geht mit auf den Ballführer */
  second?: boolean;
  /** Trick: kurze Drehung mit Antritt am Gegner vorbei (nur mit Ball) */
  skill?: boolean;
}
export const NO_INPUT: SoccerInput = { mx: 0, my: 0, shoot: false, pass: false };

const SPEED = { human: 7.6, ai: 7.2, withBall: 0.86, gk: 6 };
/** [ANNAHME] Sprint: Tempo, Verbrauch und Erholung pro Sekunde */
const SPRINT = { boost: 1.25, drain: 0.36, recover: 0.2 };
/** [ANNAHME] Trick: Pause bis zum nächsten, Dauer und Stärke des Antritts, Reichweite, Chance je nach Gegner, Ausdauer */
const SKILL = { pause: 2.5, burst: 0.45, boost: 1.45, reach: 2.6, stun: 0.8, cost: 0.15 };
/** [ANNAHME] So weit vor der Mittellinie wird aus dem Schuss ein Befreiungsschlag */
const CLEAR_LINE = 6;
/** [ANNAHME] So viel stärker drückt der gerufene zweite Mann */
const SECOND = { speed: 1.05, duel: 0.6 };
/** [ANNAHME] Stellen per Knopf läuft von selbst, dafür ist der Zweikampf schwächer als von Hand (3) */
const PRESS = 0.75;
/** [ANNAHME] Begleiter: So viele Mitspieler laufen immer mit dem eigenen Ballführenden mit; catchUp = so viel schneller als er dürfen sie aufholen, max = Obergrenze in m/s; pass = Vorzug als Passziel, wenn der Weg frei ist */
const ESCORT = { count: 3, catchUp: 1.2, max: 9.8, pass: 1.4 };
const GRAVITY = 20;
const KICKOFF_T = 1.2;
/** [ANNAHME] So lange steht der gewählte Spieler nach dem Loslassen, bevor er von selbst läuft */
const AUTO_AFTER = 0.3;
/** [ANNAHME] Zweikampf. Sekunden, bis der Ball weg ist, wenn der Gegner davor, daneben oder dahinter steht */
const DUEL = { front: 0.6, side: 1.5, back: 6, reach: 1.35, calm: 1.2, guard: 0.9, stun: 1.1, miss: 0.7 };
/** Mindestens so viele Sekunden früher am Ball, bevor die Steuerung ungefragt wechselt */
const SWITCH = { loose: 0.35, defend: 0.9, pause: 1.1 };
/** [ANNAHME] Pass: Reaktionszeit der Gegner und wie nah der Ball an ihnen vorbeirollen muss, damit sie ihn erwischen */
const PASS = { read: 0.45, reach: 1.35, cut: 0.6 };
/** [ANNAHME] So schnell springt der Ball nach einem Zweikampf von der Seite oder von hinten frei */
const POKE = 7;
const GOAL_T = 2.8; // Zeit für den Jubel

// Aufstellung 4-3-3 (Team 0, Anteile von Länge/Breite): Torwart, 4 Abwehr, 3 Mittelfeld, 3 Sturm
const FORMATION: [number, number][] = [
  [0.025, 0.5],
  [0.2, 0.14],
  [0.16, 0.37],
  [0.16, 0.63],
  [0.2, 0.86],
  [0.36, 0.25],
  [0.32, 0.5],
  [0.36, 0.75],
  [0.56, 0.17],
  [0.6, 0.5],
  [0.56, 0.83],
];
const NUMBERS = [1, 2, 4, 5, 3, 8, 6, 10, 7, 9, 11];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const len = (x: number, y: number) => Math.hypot(x, y);
const goalX = (t: Team) => (t === 0 ? PITCH.L : 0); // Tor, auf das Team t schießt
const ownGoalX = (t: Team) => (t === 0 ? 0 : PITCH.L);
const dirSign = (t: Team) => (t === 0 ? 1 : -1);

/** Trainingswert als -1..1 rund um den Startwert 50 */
const edge = (p: SPlayer, s: keyof Attr) => ((p.attr?.[s] ?? 50) - 50) / 49;

export function createSoccer(skill = SOCCER_AI_SKILL[AI_DIFFICULTY], squads: (SquadMember[] | undefined)[] = [], sky: { weather: Weather; seed: number } = { weather: 'sonne', seed: 1 }): SoccerState {
  const players: SPlayer[] = [];
  for (const team of [0, 1] as Team[]) {
    FORMATION.slice(0, SOCCER_PLAYERS_PER_TEAM).forEach(([fx, fy], i) => {
      const homeX = team === 0 ? fx * PITCH.L : (1 - fx) * PITCH.L;
      const homeY = fy * PITCH.W;
      players.push({
        id: players.length,
        team,
        gk: i === 0,
        name: squads[team]?.[i]?.name,
        shirt: squads[team]?.[i]?.no ?? undefined,
        attr: squads[team]?.[i]?.attr,
        num: NUMBERS[i],
        x: homeX,
        y: homeY,
        vx: 0,
        vy: 0,
        fx: dirSign(team),
        fy: 0,
        homeX,
        homeY,
        grip: 1,
        stun: 0,
      });
    });
  }
  const s: SoccerState = {
    players,
    ball: { x: PITCH.L / 2, y: PITCH.W / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: null, lastTouchId: null, blockId: null, blockT: 0, readT: 0, freeT: 0 },
    score: [0, 0],
    time: 0,
    phase: 'kickoff',
    phaseT: KICKOFF_T,
    kickoffTeam: 0,
    controlled: 9,
    switchT: 0,
    skillT: 0,
    burstT: 0,
    stamina: 1,
    idleT: 0,
    receiver: null,
    queued: null,
    duel: 0,
    guard: 0,
    skill,
    ...sky,
    cond: DRY,
    events: [],
  };
  s.cond = conditionsAt(s.weather, s.seed, 0);
  return resetKickoff(s, 0);
}

/** Alle auf Anfangsposition, Anstoß für `team` */
function resetKickoff(s: SoccerState, team: Team): SoccerState {
  for (const p of s.players) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = p.vy = 0;
    p.run = undefined;
    p.escort = undefined;
    p.stun = 0;
    p.fx = dirSign(p.team);
    p.fy = 0;
    // in der eigenen Hälfte bleiben; wer nicht anstößt, wartet außerhalb des Mittelkreises
    const gap = p.team === team ? 1.5 : 6;
    if (p.team === 0) p.x = Math.min(p.x, PITCH.L / 2 - gap);
    else p.x = Math.max(p.x, PITCH.L / 2 + gap);
  }
  const striker = s.players.find((p) => p.team === team && p.num === 9)!;
  striker.x = PITCH.L / 2 - dirSign(team) * 0.7;
  striker.y = PITCH.W / 2;
  s.ball = { x: PITCH.L / 2, y: PITCH.W / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: striker.id, lastTouch: team, lastTouchId: striker.id, blockId: null, blockT: 0, readT: 0, freeT: 0 };
  s.kickoffTeam = team;
  s.phase = 'kickoff';
  s.receiver = null;
  s.queued = null;
  s.duel = 0;
  s.guard = DUEL.guard;
  s.phaseT = KICKOFF_T;
  s.controlled = team === 0 ? striker.id : s.players.find((p) => p.team === 0 && p.num === 9)!.id;
  return s;
}

const clone = (s: SoccerState): SoccerState => ({
  ...s,
  players: s.players.map((p) => ({ ...p })),
  ball: { ...s.ball },
  score: [...s.score] as [number, number],
  events: [],
});

function kick(s: SoccerState, p: SPlayer, dx: number, dy: number, power: number, lift: number) {
  const d = len(dx, dy) || 1;
  const b = s.ball;
  b.owner = null;
  b.vx = (dx / d) * power;
  b.vy = (dy / d) * power;
  b.vz = lift;
  b.z = Math.max(b.z, 0.15);
  b.lastTouch = p.team;
  b.lastTouchId = p.id;
  b.blockId = p.id;
  b.blockT = 0.35;
  b.readT = 0;
  s.receiver = null;
  s.switchT = 0; // Ball ist unterwegs: sofort den passenden Spieler anwählen
}

const FRICTION = 1.1;
/** Wo und wann kann der Spieler den rollenden oder fliegenden Ball frühestens erreichen? */
function intercept(s: SoccerState, p: SPlayer, speed: number): { t: number; x: number; y: number } {
  const b = { ...s.ball };
  const h = 0.08;
  const e = effects(s.cond);
  for (let t = 0; t < 2.8; t += h) {
    if (b.z < 1.1 && len(b.x - p.x, b.y - p.y) - 0.8 <= speed * t) return { t, x: b.x, y: b.y };
    b.vz -= GRAVITY * h;
    b.x = clamp(b.x + b.vx * h, 0.5, PITCH.L - 0.5);
    b.y = clamp(b.y + b.vy * h, 0.5, PITCH.W - 0.5);
    b.z = Math.max(0, b.z + b.vz * h);
    if (b.z === 0) {
      b.vz = b.vz < -1.5 ? -b.vz * 0.45 * e.bounce : 0;
      b.vx *= 1 - FRICTION * e.friction * h;
      b.vy *= 1 - FRICTION * e.friction * h;
    }
  }
  return { t: 2.8 + len(b.x - p.x, b.y - p.y) / speed, x: b.x, y: b.y };
}

/** Wen würde ein Pass jetzt treffen? Für die Markierung im Bild */
export function passTarget(s: SoccerState, input: SoccerInput): number | null {
  const o = s.ball.owner;
  return o === s.controlled ? bestPassTarget(s, s.players[o], input.mx, input.my)?.id ?? null : null;
}

function shoot(s: SoccerState, p: SPlayer, aimY: number, accuracy: number, rng: Rng, charge = 0.5) {
  const gx = goalX(p.team);
  const dist = len(gx - p.x, PITCH.W / 2 - p.y);
  accuracy = Math.min(0.99, accuracy + edge(p, 'schuss') * 0.09);
  const spread = (1 - accuracy) * (PITCH.goalW * 0.9) * effects(s.cond).spread + dist * 0.04;
  const ty = PITCH.W / 2 + aimY * PITCH.goalW * 0.38 + (rng() - 0.5) * spread;
  // voll aufgeladen: härter, aber auch höher (kann über das Tor gehen)
  const power = clamp(16 + dist * 0.5, 18, 29) * (0.85 + 0.3 * charge) * (1 + edge(p, 'schuss') * 0.14);
  const lift = clamp(1.2 + dist * 0.08 + (rng() - 0.5) * 1.2, 0.6, 4.2) + (charge - 0.5) * 2;
  kick(s, p, gx - p.x, ty - p.y, power, lift);
  s.events.push({ type: 'kick', team: p.team, kind: 'shot', by: p.id });
}

/** Bester Mitspieler für einen Pass: weit vorne, frei, in Blickrichtung */
function bestPassTarget(s: SoccerState, p: SPlayer, prefX = 0, prefY = 0): SPlayer | null {
  let best: SPlayer | null = null;
  let bestScore = -Infinity;
  const sign = dirSign(p.team);
  for (const m of s.players) {
    if (m.team !== p.team || m.id === p.id || m.gk) continue;
    const dx = m.x - p.x;
    const dy = m.y - p.y;
    const d = len(dx, dy);
    if (d < 3 || d > 40) continue;
    const forward = (dx * sign) / d;
    const nearestOpp = Math.min(...s.players.filter((o) => o.team !== p.team).map((o) => len(o.x - m.x, o.y - m.y)));
    // Passweg zugestellt? Gegner nah an der Linie kosten Punkte
    const blocked = s.players.filter((o) => {
      if (o.team === p.team) return false;
      const along = ((o.x - p.x) * dx + (o.y - p.y) * dy) / d;
      return along > 1 && along < d && Math.abs((o.x - p.x) * dy - (o.y - p.y) * dx) / d < 1.2 + along * 0.05;
    }).length;
    const want = prefX || prefY ? (dx * sign * prefX + dy * prefY) / (d * (len(prefX, prefY) || 1)) : 0;
    const score = forward * 1.2 + Math.min(nearestOpp, 6) * 0.35 - d * 0.035 + want * 3.4 - blocked * 1.6 + (m.escort && !blocked ? ESCORT.pass : 0);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/** In der eigenen Hälfte wird „Schuss“ zu „Klären“ */
export const isClear = (s: SoccerState) => s.ball.owner === s.controlled && s.players[s.controlled].x < PITCH.L / 2 - CLEAR_LINE;

/** Befreiungsschlag: hoch und weit nach vorne, der Joystick bestimmt die Seite */
function clearBall(s: SoccerState, p: SPlayer, my: number, charge: number) {
  kick(s, p, dirSign(p.team), my * 0.8, 21 + 7 * charge, 10);
  s.events.push({ type: 'kick', team: p.team, kind: 'clear', by: p.id });
}

function skillMove(s: SoccerState, p: SPlayer, mx: number, my: number, rng: Rng) {
  if (s.skillT > 0 || s.stamina < SKILL.cost) return;
  s.skillT = SKILL.pause;
  s.stamina -= SKILL.cost;
  s.burstT = SKILL.burst;
  s.duel = 0;
  const m = len(mx, my);
  const x = m > 0.2 ? mx / m : p.fx;
  const y = m > 0.2 ? my / m : p.fy;
  const v = SPEED.human * SKILL.boost * SPEED.withBall;
  p.vx = x * v;
  p.vy = y * v;
  // Gute Gegner fallen seltener darauf herein
  for (const o of s.players)
    if (o.team !== p.team && !o.gk && len(o.x - p.x, o.y - p.y) < SKILL.reach && rng() < 1.15 - s.skill * 0.6) o.stun = SKILL.stun;
  s.events.push({ type: 'skill', team: p.team, by: p.id });
}

function pass(s: SoccerState, p: SPlayer, target: SPlayer, ahead = 0) {
  // erst die Flugzeit schätzen, dann dorthin spielen, wo der Mitspieler sein wird
  const d0 = len(target.x - p.x, target.y - p.y);
  const time = 0.25 + d0 * 0.022;
  const tx = clamp(target.x + target.vx * time + dirSign(p.team) * ahead, 2, PITCH.L - 2);
  const ty = clamp(target.y + target.vy * time, 1.5, PITCH.W - 1.5);
  const d = len(tx - p.x, ty - p.y);
  const quick = 1 + edge(p, 'pass') * 0.14; // schneller Pass wird seltener abgefangen
  if (d > 24) kick(s, p, tx - p.x, ty - p.y, d * 0.9 * quick, 9);
  else kick(s, p, tx - p.x, ty - p.y, clamp(5.5 + d * 1.1, 10, 32) * quick * effects(s.cond).pass, 0.3);
  s.receiver = target.id;
  s.ball.readT = PASS.read;
  s.events.push({ type: 'kick', team: p.team, kind: 'pass', by: p.id });
}

function moveToward(p: SPlayer, tx: number, ty: number, speed: number, dt: number) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = len(dx, dy);
  const v = d < 0.3 ? 0 : Math.min(speed, d * 4);
  const ax = d > 0 ? (dx / d) * v : 0;
  const ay = d > 0 ? (dy / d) * v : 0;
  // weiche Beschleunigung
  const k = Math.min(1, dt * 10 * p.grip);
  p.vx += (ax - p.vx) * k;
  p.vy += (ay - p.vy) * k;
}

type Spot = { x: number; y: number };
const distTo = (p: Spot, q: Spot) => len(p.x - q.x, p.y - q.y);

/** Ist der Weg von a nach b frei von Gegnern? 0 = zugestellt, 1 = frei */
function laneOpen(foes: SPlayer[], a: Spot, b: Spot): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = len(dx, dy) || 1;
  let open = 1;
  for (const o of foes) {
    const along = ((o.x - a.x) * dx + (o.y - a.y) * dy) / d;
    if (along < 0.5 || along > d) continue;
    open = Math.min(open, Math.abs((o.x - a.x) * dy - (o.y - a.y) * dx) / d / (1.5 + along * 0.06));
  }
  return open;
}

type Job = 'support' | 'deep' | 'overlap' | 'hold';

/** Wer macht was, wenn das eigene Team den Ball hat? Drei bieten sich kurz an, der Rest läuft in die Tiefe, hinterläuft oder sichert ab. */
function attackJobs(s: SoccerState, team: Team): Map<number, Job> {
  const b = s.ball;
  const sign = dirSign(team);
  const jobs = new Map<number, Job>();
  const mates = s.players.filter((p) => p.team === team && !p.gk && p.id !== b.owner);
  const progress = (b.x - ownGoalX(team)) * sign;
  const role = (p: SPlayer) => p.id % SOCCER_PLAYERS_PER_TEAM;
  for (const p of mates) {
    const n = role(p);
    const wide = n === 1 || n === 4;
    // Außenverteidiger auf der Ballseite geht mit nach vorne
    if (wide && progress > PITCH.L * 0.45 && (p.homeY - PITCH.W / 2) * (b.y - PITCH.W / 2) > 0) jobs.set(p.id, 'overlap');
    else if (n >= 8) jobs.set(p.id, 'deep');
    else jobs.set(p.id, 'hold');
  }
  // Innenverteidiger bleiben hinten, solange der Ball in der gegnerischen Hälfte ist
  mates
    .filter((p) => jobs.get(p.id) !== 'overlap' && !((role(p) === 2 || role(p) === 3) && progress > PITCH.L * 0.4))
    .sort((a, c) => distTo(a, b) - distTo(c, b))
    .slice(0, 3)
    .forEach((p) => jobs.set(p.id, 'support'));
  return jobs;
}

/** Neuen Laufweg wählen: mehrere Punkte vergleichen und den mit dem meisten Platz nehmen */
function planAttack(s: SoccerState, p: SPlayer, job: Job, rng: Rng) {
  const b = s.ball;
  const sign = dirSign(p.team);
  const foes = s.players.filter((o) => o.team !== p.team);
  const mates = s.players.filter((o) => o.team === p.team && o.id !== p.id && !o.gk);
  const line = (p.homeX - ownGoalX(p.team)) * sign; // 0 = eigenes Tor
  const shift = clamp((b.x - PITCH.L / 2) * 0.62, -22, 22) + sign * (line > 40 ? 9 : line > 24 ? 5 : 2);
  const zone = { x: p.homeX + shift, y: p.homeY + (b.y - PITCH.W / 2) * 0.2 };
  // Tiefenlauf: knapp hinter den letzten Verteidiger, aber nicht bis zum Torwart
  const back = foes.filter((o) => !o.gk).map((o) => (o.x - ownGoalX(p.team)) * sign).sort((a, c) => c - a)[1] ?? PITCH.L * 0.7;
  const spots: Spot[] = [];
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1;
    if (job === 'support') {
      // kurz anbieten: rechts, links, vorne und hinten vom Ballführer
      const a = (i / 8) * Math.PI * 2 + rng() * 0.6;
      const d = 8 + rng() * 6;
      spots.push({ x: b.x + Math.cos(a) * d, y: b.y + Math.sin(a) * d });
    } else if (job === 'deep') {
      const depth = Math.min(Math.max(back + 1 + rng() * 6, (b.x - ownGoalX(p.team)) * sign + 5), PITCH.L - 7);
      spots.push({ x: ownGoalX(p.team) + sign * (i < 5 ? depth : depth - 9 - rng() * 5), y: zone.y + side * rng() * 9 });
    } else if (job === 'overlap') {
      spots.push({ x: b.x + sign * (2 + rng() * 9), y: p.homeY < PITCH.W / 2 ? 3 + rng() * 5 : PITCH.W - 3 - rng() * 5 });
    } else spots.push({ x: zone.x + side * rng() * 5, y: zone.y + (rng() - 0.5) * 12 });
  }
  let best = spots[0];
  let bestScore = -Infinity;
  for (const q of spots) {
    q.x = clamp(q.x, 4, PITCH.L - 4);
    q.y = clamp(q.y, 2.5, PITCH.W - 2.5);
    const way = distTo(q, p);
    const free = Math.min(7, ...foes.map((o) => distTo(o, q)));
    const crowd = Math.min(9, ...mates.map((m) => distTo(m.run ?? m, q)));
    const score = free * 0.5 + crowd * 0.45 + laneOpen(foes, b, q) * (job === 'hold' ? 0.5 : 2.4) - way * (job === 'support' ? 0.12 : 0.04) - distTo(q, zone) * 0.05 - (way < 3 ? 3 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = q;
    }
  }
  const way = distTo(best, p);
  const pace = job === 'hold' ? clamp(0.3 + way / 22, 0.35, 0.9) : clamp(0.5 + way / 18, 0.6, 1);
  p.run = { x: best.x, y: best.y, pace, t: 0.8 + rng() * 0.9 };
}

/** Plätze der Begleiter um den Ballführenden (vor = Richtung gegnerisches Tor): einer schräg voraus, einer auf der anderen Seite, einer dahinter */
const SLOTS: [number, number][] = [
  [6, 1],
  [1.5, -1],
  [-7, 0],
];

/** Bestimmt die Begleiter. Wer schon mitläuft, bleibt es, solange nicht ein anderer klar näher ist. */
function pickEscorts(s: SoccerState, lead: SPlayer) {
  const sign = dirSign(lead.team);
  lead.escort = undefined;
  const mates = s.players.filter((p) => p.team === lead.team && !p.gk && p.id !== lead.id);
  const far = (p: SPlayer) => distTo(p, lead) - (p.escort ? 5 : 0);
  const crew = [...mates].sort((a, c) => far(a) - far(c)).slice(0, ESCORT.count);
  for (const p of mates) if (!crew.includes(p)) p.escort = undefined;
  // freie Plätze an die Neuen: jeweils der, der am nächsten dran ist
  const open = SLOTS.map((_, i) => i).filter((i) => !crew.some((p) => p.escort?.slot === i));
  for (const p of crew) {
    if (p.escort) continue;
    const near = (i: number) => Math.abs(lead.x + sign * SLOTS[i][0] - p.x);
    open.sort((a, c) => near(a) - near(c));
    p.escort = { slot: open.shift()!, x: 0, y: 0, t: 0 };
    p.run = undefined;
  }
}

/** Sucht rund um den eigenen Platz die Stelle, an der man am besten anspielbar ist */
function planEscort(s: SoccerState, p: SPlayer, lead: SPlayer, rng: Rng) {
  const e = p.escort!;
  const sign = dirSign(p.team);
  const foes = s.players.filter((o) => o.team !== p.team);
  const others = s.players.filter((o) => o.team === p.team && o.id !== p.id && o.escort);
  // Der Vordere läuft auf der Seite mit mehr Platz, der Zweite auf der anderen
  const wide = lead.y < PITCH.W / 2 ? 1 : -1;
  const [ahead, side] = SLOTS[e.slot];
  let bestScore = -Infinity;
  for (let i = 0; i < 7; i++) {
    const q = {
      x: clamp(lead.x + sign * (ahead + (rng() - 0.5) * 5), 4, PITCH.L - 5),
      y: clamp(lead.y + (side ? side * wide * (6.5 + rng() * 4) : (rng() - 0.5) * 9), 2.5, PITCH.W - 2.5),
    };
    const free = Math.min(5, ...foes.map((o) => distTo(o, q)));
    const crowd = Math.min(6, distTo(q, lead), ...others.map((o) => distTo({ x: lead.x + o.escort!.x, y: lead.y + o.escort!.y }, q)));
    const score = laneOpen(foes, lead, q) * 3 + free * 0.4 + crowd * 0.6 - distTo(q, p) * 0.12;
    if (score > bestScore) {
      bestScore = score;
      e.x = q.x - lead.x;
      e.y = q.y - lead.y;
    }
  }
  e.t = 0.7 + rng() * 0.7;
}

/** Mitlaufen: das Tempo des Ballführenden halten und den Abstand zum eigenen Platz ausgleichen */
function runEscort(s: SoccerState, p: SPlayer, lead: SPlayer, speed: number, dt: number, rng: Rng) {
  const e = p.escort!;
  if ((e.t -= dt) <= 0) planEscort(s, p, lead, rng);
  const dx = clamp(lead.x + e.x, 4, PITCH.L - 4) - p.x;
  const dy = clamp(lead.y + e.y, 2, PITCH.W - 2) - p.y;
  let vx = lead.vx + dx * 2;
  let vy = lead.vy + dy * 2;
  const v = len(vx, vy) || 1;
  // Wer zurückliegt, darf schneller laufen als der Ballführende. Sonst hängt ein Sprint alle ab
  const top = len(dx, dy) > 1.5 ? Math.max(speed, Math.min(ESCORT.max, len(lead.vx, lead.vy) * ESCORT.catchUp)) : Math.max(speed, len(lead.vx, lead.vy));
  if (v > top) {
    vx *= top / v;
    vy *= top / v;
  }
  const k = Math.min(1, dt * 7 * p.grip);
  p.vx += (vx - p.vx) * k;
  p.vy += (vy - p.vy) * k;
}

/** Verteidigen ohne Zweikampf: Raum halten, den nächsten freien Gegner decken, mit dem Ball verschieben */
function planDefence(s: SoccerState, p: SPlayer, rng: Rng) {
  const b = s.ball;
  const sign = dirSign(p.team);
  let x = p.homeX + clamp((b.x - PITCH.L / 2) * 0.62, -22, 22) - sign * 2;
  let y = p.homeY + (b.y - PITCH.W / 2) * 0.38;
  const foe = s.players
    .filter((o) => o.team !== p.team && !o.gk && o.id !== b.owner && len(o.x - x, o.y - y) < 9)
    .sort((a, c) => len(a.x - x, a.y - y) - len(c.x - x, c.y - y))[0];
  if (foe) {
    // zwischen Gegner und eigenem Tor, seinen Lauf mitgehen
    x = x * 0.35 + (foe.x + foe.vx * 0.5 - sign * 1.8) * 0.65;
    y = y * 0.35 + (foe.y + foe.vy * 0.5) * 0.65;
  }
  // nie ganz stehen: immer ein paar Schritte nachrücken
  const a = rng() * Math.PI * 2;
  x = clamp(x + Math.cos(a) * 1.8, 4, PITCH.L - 4);
  y = clamp(y + Math.sin(a) * 1.8, 2, PITCH.W - 2);
  const way = len(x - p.x, y - p.y);
  p.run = { x, y, pace: clamp(0.3 + way / 12, 0.3, 1), t: 0.45 + rng() * 0.4 };
}

/** Zum Laufziel, ohne davor abzubremsen: am Ziel gibt es gleich das nächste */
function followRun(p: SPlayer, speed: number, dt: number) {
  const r = p.run!;
  const d = len(r.x - p.x, r.y - p.y) || 1;
  const v = speed * r.pace;
  const k = Math.min(1, dt * 7 * p.grip);
  p.vx += (((r.x - p.x) / d) * v - p.vx) * k;
  p.vy += (((r.y - p.y) / d) * v - p.vy) * k;
}

/** Den Ballführer stellen: auf die Seite zum eigenen Tor laufen, dann zugreifen */
function press(s: SoccerState, p: SPlayer, gap: number, speed: number, dt: number) {
  const b = s.ball;
  const gx = ownGoalX(p.team) - b.x;
  const gy = PITCH.W / 2 - b.y;
  const g = len(gx, gy) || 1;
  moveToward(p, b.x + b.vx * 0.3 + (gx / g) * gap, b.y + b.vy * 0.3 + (gy / g) * gap, speed, dt);
}

/** Ein Simulationsschritt. Rein: gibt einen neuen Zustand zurück. */
export function stepSoccer(prev: SoccerState, input: SoccerInput, dt: number, rng: Rng): SoccerState {
  const s = clone(prev);
  if (s.phase === 'over') return s;

  if (s.phase === 'goal') {
    s.phaseT -= dt;
    advanceBall(s, dt);
    for (const p of s.players) {
      p.vx *= 0.9;
      p.vy *= 0.9;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    if (s.phaseT <= 0) {
      if (isOver(s)) return finish(s);
      return resetKickoff(s, s.kickoffTeam);
    }
    return s;
  }

  s.time += dt;
  s.cond = conditionsAt(s.weather, s.seed, s.time);
  const ground = effects(s.cond);
  for (const p of s.players) p.grip = ground.grip;
  if (s.time >= SOCCER_TIME_LIMIT_S) return finish(s);

  if (s.phase === 'kickoff') {
    s.phaseT -= dt;
    if (s.phaseT > 0) return s;
    s.phase = 'play';
  }

  const b = s.ball;
  const owner = b.owner !== null ? s.players[b.owner] : null;

  // Wen steuert der Mensch? Ballführer; bei eigenem Pass sofort der Empfänger; sonst wer am schnellsten am Ball ist.
  s.switchT -= dt;
  const mine = s.players.filter((p) => p.team === 0 && !p.gk);
  if (owner) s.receiver = null;
  if (owner && owner.team === 0 && !owner.gk) {
    s.controlled = owner.id;
  } else if (s.receiver !== null && s.players[s.receiver].team === 0 && !s.players[s.receiver].gk && !input.swap && s.switchT <= 0) s.controlled = s.receiver;
  else if (s.switchT <= 0) {
    // Zeit bis zum Ball; beim Verteidigen zählt der Punkt etwas näher am eigenen Tor
    const cost = (p: SPlayer) => (owner ? len(p.x - (b.x - 2), p.y - b.y) / SPEED.human : intercept(s, p, SPEED.human).t);
    const best = mine.map((p) => ({ p, c: cost(p) })).sort((x, y) => x.c - y.c)[0];
    // Wer gerade lenkt, behält seinen Spieler, solange ein anderer nicht klar besser steht
    const lead = owner && len(input.mx, input.my) > 0.12 ? SWITCH.defend : SWITCH.loose;
    if (best.p.id !== s.controlled && cost(s.players[s.controlled]) - best.c > lead) {
      s.controlled = best.p.id;
      s.switchT = SWITCH.pause; // kein Flackern
    }
  }
  if (input.swap && !(owner && owner.team === 0)) {
    // nächster zum Ball; mehrmals drücken geht die drei nächsten durch
    const near = mine.sort((a, c) => len(a.x - b.x, a.y - b.y) - len(c.x - b.x, c.y - b.y)).slice(0, 3);
    const at = near.findIndex((p) => p.id === s.controlled);
    s.controlled = near[at < 0 ? 0 : (at + 1) % near.length].id;
    s.switchT = 1.5; // die Automatik soll nicht sofort zurückwechseln
  }
  // Knöpfe während der Ball unterwegs ist: merken und nach der Annahme ausführen
  if (s.queued && (s.queued.t -= dt) <= 0) s.queued = null;
  if (!owner && (input.shoot || input.pass || input.through)) s.queued = { kind: input.shoot ? 'shoot' : input.pass ? 'pass' : 'through', t: 0.6 };
  if (owner && owner.team === 1) s.queued = null;
  s.skillT = Math.max(0, s.skillT - dt);
  s.burstT = Math.max(0, s.burstT - dt);
  const sprinting = s.stamina > 0 && ((!!input.sprint && len(input.mx, input.my) > 0.3) || (!!input.press && owner?.team === 1));
  s.stamina = clamp(s.stamina + (sprinting ? -SPRINT.drain * (1 - 0.35 * edge(s.players[s.controlled], 'kondition')) : SPRINT.recover) * dt, 0, 1);

  s.idleT = len(input.mx, input.my) > 0.12 ? 0 : s.idleT + dt;
  const auto = s.idleT > AUTO_AFTER && !(input.press && owner?.team === 1);

  // Pro Team: wer geht zum Ball, wer sichert dahinter ab?
  const chaser: Record<Team, number> = { 0: -1, 1: -1 };
  const second: Record<Team, number> = { 0: -1, 1: -1 };
  for (const t of [0, 1] as Team[]) {
    if (owner && owner.team === t) continue;
    if (!owner && b.readT > 0 && b.lastTouch !== t) continue;
    const field = s.players.filter((p) => p.team === t && !p.gk && !(t === 0 && p.id === s.controlled));
    const cost = new Map(field.map((p) => [p.id, owner ? len(p.x - b.x - b.vx * 0.35, p.y - b.y - b.vy * 0.35) : intercept(s, p, SPEED.ai).t]));
    field.sort((a, c) => cost.get(a.id)! - cost.get(c.id)!);
    if (!field.length) continue;
    if (t === 1 || owner) {
      // Team 0: der Mitspieler hilft beim Pressing, auch wenn der Mensch schon dran ist
      chaser[t] = field[0].id;
      if (t === 1) second[t] = field[1]?.id ?? -1;
    } else if (cost.get(field[0].id)! < intercept(s, s.players[s.controlled], SPEED.human).t - 0.4) chaser[0] = field[0].id;
  }
  // Pass unterwegs: der Empfänger der KI geht dem Ball entgegen
  if (!owner && s.receiver !== null && s.players[s.receiver].team === 1 && !s.players[s.receiver].gk) chaser[1] = s.receiver;
  const attacking = b.lastTouch;
  const jobs = attacking === null ? new Map<number, Job>() : attackJobs(s, attacking);
  // Begleiter gibt es nur für das Team des Menschen: Er soll immer jemanden zum Abspielen haben
  const lead = owner ?? (s.receiver !== null ? s.players[s.receiver] : null);
  const led = lead && lead.team === 0 && !lead.gk ? lead : null;
  if (led) pickEscorts(s, led);
  else if (attacking !== 0 || (owner && owner.gk)) for (const p of s.players) p.escort = undefined;
  /** Laufen ohne Ball; der Plan wird erneuert, wenn das Ziel erreicht oder die Zeit um ist */
  const offBall = (p: SPlayer, speed: number) => {
    const r = p.run;
    if (!r || (r.t -= dt) <= 0 || len(r.x - p.x, r.y - p.y) < 1) {
      if (attacking === p.team) planAttack(s, p, jobs.get(p.id) ?? 'hold', rng);
      else planDefence(s, p, rng);
    }
    followRun(p, speed, dt);
  };

  for (const p of s.players) {
    const isHuman = p.team === 0 && p.id === s.controlled;
    const hasBall = b.owner === p.id;
    p.stun = Math.max(0, p.stun - dt);
    const speed = (p.stun > 0 ? 0.7 : 1) * (isHuman ? SPEED.human * (hasBall && s.burstT > 0 ? SKILL.boost : sprinting ? SPRINT.boost : 1) : SPEED.ai * (p.team === 1 ? s.skill + 0.12 : 0.95)) * (hasBall ? SPEED.withBall : 1) * ground.speed * (1 + edge(p, 'tempo') * 0.14);

    if (isHuman) {
      const m = len(input.mx, input.my);
      const mx = m > 1 ? input.mx / m : input.mx;
      const my = m > 1 ? input.my / m : input.my;
      const k = Math.min(1, dt * 17 * p.grip);
      let gx = mx * speed;
      let gy = my * speed;
      // Ohne Joystick läuft er von selbst weiter: mit Ball nach vorne, ohne Ball stellen oder anbieten
      const chase = !!input.press && owner?.team === 1;
      const alone = chase || (auto && (owner || s.ball.lastTouch !== 0));
      if (alone) {
        if (hasBall) dribble(s, p, speed * 0.8, dt, 16);
        else if (chase) {
          press(s, p, 0.9, speed, dt);
          p.vx += gx * 0.25 * k;
          p.vy += gy * 0.25 * k;
        } else if (owner && owner.team === 1) press(s, p, 1.6, speed * 0.9, dt);
        else if (!owner) {
          const at = intercept(s, p, speed);
          moveToward(p, at.x, at.y, speed, dt);
        } else offBall(p, speed * 0.9);
      }
      if (!owner && s.ball.lastTouch === 0) {
        // Annahmehilfe: dem eigenen Ball entgegenlaufen, der Joystick lenkt mit
        const at = intercept(s, p, speed);
        const dx = at.x - p.x;
        const dy = at.y - p.y;
        const d = len(dx, dy) || 1;
        const v = Math.min(speed, d * 5);
        const help = m < 0.25 ? 1 : 0.4;
        gx = gx * (1 - help) + (dx / d) * v * help;
        gy = gy * (1 - help) + (dy / d) * v * help;
      }
      if (!alone) {
        p.vx += (gx - p.vx) * k;
        p.vy += (gy - p.vy) * k;
      }
      const q = hasBall ? s.queued?.kind : undefined;
      if (hasBall) s.queued = null;
      if (hasBall && input.skill) skillMove(s, p, mx, my, rng);
      if (hasBall && (input.shoot || q === 'shoot') && isClear(s)) clearBall(s, p, clamp(my, -1, 1), clamp(input.power ?? 0.5, 0, 1));
      else if (hasBall && (input.shoot || q === 'shoot')) shoot(s, p, clamp(my, -1, 1), 0.9, rng, clamp(input.power ?? 0.5, 0, 1));
      else if (hasBall && (input.pass || input.through || q)) {
        const t = bestPassTarget(s, p, mx, my);
        if (t) pass(s, p, t, input.through || q === 'through' ? 8 : 0);
      } else if (!hasBall && input.shoot && owner && owner.team === 1) {
        // Grätsche: nah dran = gute Chance
        // Grätsche von hinten gelingt selten; daneben heißt kurz aus dem Spiel
        if (p.stun <= 0 && s.guard <= 0 && len(owner.x - p.x, owner.y - p.y) < 2.2 * ground.slide) {
          if (rng() < (facing(owner, p) < -0.35 ? 0.3 : 0.7)) steal(s, p);
          else p.stun = DUEL.miss;
        }
      }
    } else if (p.gk) {
      aiKeeper(s, p, dt, rng);
    } else if (hasBall) {
      aiWithBall(s, p, speed, dt, rng);
    } else if (chaser[p.team] === p.id) {
      if (owner) press(s, p, p.team === 0 && !input.second && distTo(s.players[s.controlled], b) < 3 ? 2.2 : 0, p.team === 0 && input.second ? speed * SECOND.speed : speed, dt);
      else {
        const at = intercept(s, p, speed);
        moveToward(p, at.x, at.y, speed, dt);
      }
      p.run = undefined;
    } else if (second[p.team] === p.id && owner) {
      press(s, p, 6, speed * 0.95, dt);
      p.run = undefined;
    } else if (led && p.escort && p.id !== led.id) runEscort(s, p, led, speed, dt, rng);
    else offBall(p, speed);
  }

  // Abstand zwischen Mitspielern
  for (const p of s.players)
    for (const q of s.players) {
      if (p.id >= q.id || p.team !== q.team) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = len(dx, dy);
      if (d > 0 && d < 1.6) {
        const push = (1.6 - d) * 2;
        p.vx -= (dx / d) * push;
        p.vy -= (dy / d) * push;
        q.vx += (dx / d) * push;
        q.vy += (dy / d) * push;
      }
    }

  for (const p of s.players) {
    p.x = clamp(p.x + p.vx * dt, -0.5, PITCH.L + 0.5);
    p.y = clamp(p.y + p.vy * dt, 0.3, PITCH.W - 0.3);
    const v = len(p.vx, p.vy);
    const m = len(input.mx, input.my);
    if (p.id === s.controlled && m > 0.25) {
      // schaut sofort dorthin, wohin der Joystick zeigt
      p.fx = input.mx / m;
      p.fy = input.my / m;
    } else if (v > 0.5) {
      p.fx = p.vx / v;
      p.fy = p.vy / v;
    }
  }

  duels(s, auto, input, dt);

  advanceBall(s, dt);
  checkPickup(s, rng);
  return s;
}

/** Wo steht q aus Sicht von p? 1 = genau davor, -1 = im Rücken */
function facing(p: SPlayer, q: Spot): number {
  const d = len(q.x - p.x, q.y - p.y) || 1;
  return ((q.x - p.x) * p.fx + (q.y - p.y) * p.fy) / d;
}

/**
 * Zweikampf ohne Glück: Wer nah am Ballführer steht, drückt den Ball nach und nach weg.
 * Von vorne geht das schnell, von der Seite langsam. Mit dem Rücken zum Gegner schirmt man den Ball ab.
 */
function duels(s: SoccerState, auto: boolean, input: SoccerInput, dt: number) {
  const b = s.ball;
  s.guard = Math.max(0, s.guard - dt);
  if (b.owner === null) {
    s.duel = 0;
    return;
  }
  const o = s.players[b.owner];
  let best: SPlayer | null = null;
  let push = 0;
  for (const p of s.players) {
    if (p.team === o.team || p.stun > 0 || len(p.x - o.x, p.y - o.y) > DUEL.reach) continue;
    // Abschirmen kann nur, wer auch lenkt: der Automatik-Lauf ist leichte Beute
    const f = o.id === s.controlled && auto ? 1 : facing(o, p);
    const time = f > 0.5 ? DUEL.front : f > -0.35 ? DUEL.side : DUEL.back;
    // selbst verteidigen lohnt sich: Mitspieler und der Automatik-Lauf brauchen länger
    const who = p.team === 1 ? s.skill + 0.3 : p.id === s.controlled && !auto ? (input.press ? PRESS : 3) : input.second ? SECOND.duel : 0.6;
    const rate = (who * (1 + edge(p, 'abwehr') * 0.5) * (1 - 0.35 * edge(o, 'pass'))) / time;
    if (rate > push) {
      push = rate;
      best = p;
    }
  }
  if (!best || s.guard > 0) s.duel = Math.max(0, s.duel - dt / DUEL.calm);
  else if ((s.duel += push * dt) >= 1) steal(s, best, facing(o, best) <= 0.5);
}

/** loose: der Ball springt sichtbar frei, statt sofort am Fuß des Gegners zu kleben */
function steal(s: SoccerState, p: SPlayer, loose = false) {
  const b = s.ball;
  const from = b.owner;
  if (b.owner !== null) s.players[b.owner].stun = DUEL.stun;
  s.duel = 0;
  s.guard = DUEL.guard;
  b.owner = p.id;
  b.lastTouch = p.team;
  b.lastTouchId = p.id;
  b.blockId = null;
  s.events.push({ type: 'tackle', team: p.team, by: p.id });
  if (!loose || from === null) return;
  const o = s.players[from];
  const d = len(p.x - o.x, p.y - o.y) || 1;
  b.owner = null;
  b.vx = o.vx * 0.4 + ((p.x - o.x) / d) * POKE;
  b.vy = o.vy * 0.4 + ((p.y - o.y) / d) * POKE;
  b.blockId = from;
  b.blockT = 0.7;
  b.freeT = 0.25;
  s.guard = 0;
  s.receiver = null;
}

function aiWithBall(s: SoccerState, p: SPlayer, speed: number, dt: number, rng: Rng) {
  const gx = goalX(p.team);
  const distGoal = len(gx - p.x, PITCH.W / 2 - p.y);
  const opp = s.players.filter((o) => o.team !== p.team);
  const nearest = Math.min(...opp.map((o) => len(o.x - p.x, o.y - p.y)));
  const skill = p.team === 1 ? s.skill : 0.8;

  if (distGoal < 21 && rng() < dt * 2.5) return shoot(s, p, (rng() - 0.5) * 1.6, skill, rng);
  if (nearest < 2.6 && rng() < dt * 2.2 * skill) {
    const t = bestPassTarget(s, p);
    if (t) return pass(s, p, t);
  }
  // Mitspieler steht besser: auch ohne Druck abspielen
  if (nearest < 6 && rng() < dt * 0.6 * skill) {
    const t = bestPassTarget(s, p);
    if (t && (t.x - p.x) * dirSign(p.team) > 4) return pass(s, p, t);
  }
  dribble(s, p, speed, dt);
}

/** Richtung Tor dribbeln, Gegnern leicht ausweichen */
function dribble(s: SoccerState, p: SPlayer, speed: number, dt: number, stop = 0) {
  const gx = goalX(p.team) - dirSign(p.team) * stop;
  const opp = s.players.filter((o) => o.team !== p.team);
  let tx = gx;
  let ty = PITCH.W / 2 + Math.sin(s.time * 0.7 + p.id) * 5;
  const close = opp.find((o) => len(o.x - p.x, o.y - p.y) < 4);
  if (close) ty += (p.y > close.y ? 1 : -1) * 6;
  // Automatik-Lauf: vor dem Strafraum quer ziehen und auf den Menschen warten, statt ins Tor zu laufen
  if (stop && Math.abs(gx - p.x) < 5) ty = PITCH.W / 2 + Math.sin(s.time * 0.55) * 24;
  ty = clamp(ty, 2, PITCH.W - 2);
  tx = clamp(tx, 0, PITCH.L);
  moveToward(p, tx, ty, speed, dt);
}

function aiKeeper(s: SoccerState, p: SPlayer, dt: number, rng: Rng) {
  const b = s.ball;
  const gx = ownGoalX(p.team);
  const sign = dirSign(p.team);
  if (b.owner === p.id) {
    // Abschlag nach vorne zu einem Mitspieler
    const t = bestPassTarget(s, p) ?? s.players.find((m) => m.team === p.team && m.num === 9)!;
    kick(s, p, t.x - p.x, t.y - p.y, clamp(len(t.x - p.x, t.y - p.y) * 0.9, 14, 34), 9);
    s.receiver = t.id;
    s.events.push({ type: 'kick', team: p.team, kind: 'pass', by: p.id });
    return;
  }
  const inBox = Math.abs(b.x - gx) < PITCH.boxDepth && Math.abs(b.y - PITCH.W / 2) < PITCH.boxW / 2;
  const looseNear = b.owner === null && inBox && Math.abs(b.x - gx) < 5;
  const tx = looseNear ? b.x : gx + sign * 1.2;
  const ty = looseNear ? b.y : clamp(b.y, PITCH.W / 2 - PITCH.goalW / 2 + 0.4, PITCH.W / 2 + PITCH.goalW / 2 - 0.4);
  moveToward(p, tx, ty, SPEED.gk * (p.team === 1 ? s.skill + 0.15 : 1), dt);
  void rng;
}

function advanceBall(s: SoccerState, dt: number) {
  const b = s.ball;
  if (b.blockT > 0) b.blockT -= dt;
  if (b.readT > 0) b.readT -= dt;
  if (b.freeT > 0) b.freeT -= dt;
  if (b.owner !== null) {
    const o = s.players[b.owner];
    // Der Ball rollt zum neuen Ballführer, statt zu springen. Im Lauf legt er ihn sich ein Stück vor.
    const v = len(o.vx, o.vy);
    const lead = 0.62 + Math.min(0.3, v * 0.035) * (0.5 + 0.5 * Math.sin(s.time * 11));
    const k = Math.min(1, dt * 22);
    b.x += o.vx * dt + (o.x + o.fx * lead - b.x - o.vx * dt) * k;
    b.y += o.vy * dt + (o.y + o.fy * lead - b.y - o.vy * dt) * k;
    b.z = Math.max(0, b.z - dt * 8);
    b.vx = o.vx;
    b.vy = o.vy;
    b.vz = 0;
    return;
  }
  const e = effects(s.cond);
  b.vz -= GRAVITY * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.z <= 0) {
    b.z = 0;
    if (b.vz < -1.5) b.vz = -b.vz * 0.45 * e.bounce;
    else b.vz = 0;
    const f = Math.max(0, 1 - FRICTION * e.friction * dt);
    b.vx *= f;
    b.vy *= f;
  } else {
    b.vx *= 1 - 0.08 * dt;
    b.vy *= 1 - 0.08 * dt;
  }
  // Banden an den Seiten
  if (b.y < 0.2) {
    b.y = 0.2;
    b.vy = Math.abs(b.vy) * 0.7;
  } else if (b.y > PITCH.W - 0.2) {
    b.y = PITCH.W - 0.2;
    b.vy = -Math.abs(b.vy) * 0.7;
  }
  // Torlinien: Tor oder Bande
  const inMouth = Math.abs(b.y - PITCH.W / 2) < PITCH.goalW / 2 && b.z < PITCH.goalH;
  if (s.phase !== 'goal' && b.x < 0 && inMouth) return scoreGoal(s, 1);
  if (s.phase !== 'goal' && b.x > PITCH.L && inMouth) return scoreGoal(s, 0);
  const crossed = (b.x < 0 || b.x > PITCH.L) && !inMouth && s.phase !== 'goal';
  if (crossed && Math.abs(b.y - PITCH.W / 2) < PITCH.goalW / 2 + 0.3 && b.z < PITCH.goalH + 0.3) s.events.push({ type: 'post' });
  if (b.x < -1.5 || (b.x < 0 && !inMouth)) {
    b.x = s.phase === 'goal' ? -1.5 : 0;
    b.vx = s.phase === 'goal' ? 0 : Math.abs(b.vx) * 0.6;
  } else if (b.x > PITCH.L + 1.5 || (b.x > PITCH.L && !inMouth)) {
    b.x = s.phase === 'goal' ? PITCH.L + 1.5 : PITCH.L;
    b.vx = s.phase === 'goal' ? 0 : -Math.abs(b.vx) * 0.6;
  }
}

function scoreGoal(s: SoccerState, team: Team) {
  s.score[team]++;
  s.events.push({ type: 'goal', team, by: s.ball.lastTouchId });
  s.phase = 'goal';
  s.phaseT = GOAL_T;
  s.kickoffTeam = team === 0 ? 1 : 0; // wer kassiert, stößt an
  s.ball.owner = null;
}

/** [ANNAHME] Torwart hält harte Schüsse nur mit dieser Chance (sonst rutscht der Ball durch) */
const KEEPER_SAVE = { human: 0.45, ai: 0.5 };

function checkPickup(s: SoccerState, rng: Rng) {
  const b = s.ball;
  if (b.owner !== null || b.freeT > 0 || s.phase !== 'play') return;
  let best: SPlayer | null = null;
  let bestD = Infinity;
  for (const p of s.players) {
    if (b.blockId === p.id && b.blockT > 0) continue;
    const d = len(p.x - b.x, p.y - b.y);
    const inOwnBox = Math.abs(b.x - ownGoalX(p.team)) < PITCH.boxDepth && Math.abs(b.y - PITCH.W / 2) < PITCH.boxW / 2;
    // Beim Pass: der Empfänger streckt sich, ein Gegner muss wirklich im Weg stehen
    const onPass = s.receiver !== null && s.players[s.receiver].team !== p.team && len(b.vx, b.vy) > 6;
    const reach = p.gk && inOwnBox ? 1.5 : p.id === s.receiver ? PASS.reach : onPass ? PASS.cut : 1.0;
    const maxZ = p.gk && inOwnBox ? 2.5 : 1.0;
    if (d < reach && b.z < maxZ && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  if (best) {
    const speed = len(b.vx, b.vy);
    if (best.gk && speed > 11 && b.lastTouch !== best.team) {
      const chance = best.team === 1 ? KEEPER_SAVE.ai * (s.skill + 0.15) : KEEPER_SAVE.human + edge(best, 'abwehr') * 0.3;
      if (rng() > chance * effects(s.cond).save) {
        // abgefälscht: Ball läuft etwas langsamer weiter, Torwart kommt nicht mehr ran
        b.blockId = best.id;
        b.blockT = 0.6;
        b.vx *= 0.8;
        b.vy = b.vy * 0.8 + (rng() - 0.5) * 3;
        return;
      }
    }
    if (best.gk && speed > 11 && b.lastTouch !== best.team) s.events.push({ type: 'save', team: best.team, by: best.id });
    s.duel = 0;
    s.guard = DUEL.guard;
    b.owner = best.id;
    b.lastTouch = best.team;
    b.lastTouchId = best.id;
  }
}

const isOver = (s: SoccerState) => s.score[0] >= SOCCER_GOALS_TO_WIN || s.score[1] >= SOCCER_GOALS_TO_WIN;

function finish(s: SoccerState): SoccerState {
  s.phase = 'over';
  s.events.push({ type: 'end' });
  return s;
}

/** Wer hat das Finale gewonnen? null = unentschieden */
export function soccerWinner(s: SoccerState): Team | null {
  if (s.score[0] >= SOCCER_GOALS_TO_WIN) return 0;
  if (s.score[1] >= SOCCER_GOALS_TO_WIN) return 1;
  if (!SOCCER_BONUS_ON_TIMEOUT_TO_LEADER || s.score[0] === s.score[1]) return null;
  return s.score[0] > s.score[1] ? 0 : 1;
}

/** Extrapunkte für beide Spieler nach dem Finale */
export function soccerBonus(s: SoccerState): [number, number] {
  const w = soccerWinner(s);
  return w === null ? [0, 0] : w === 0 ? [SOCCER_BONUS_POINTS, 0] : [0, SOCCER_BONUS_POINTS];
}
