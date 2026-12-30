import { describe, expect, it } from 'vitest';
import {
  active, arcPoint, clockOf, COURT, createHand, goalDist, HALF_S, handPassTarget, HOLD_S, JUMP_S, MAX_STEPS, NO_HAND_INPUT, PASSIVE_PASSES, stepHand, stepsOf, SUSPENSION_S,
  type HandState,
} from './handball';
import { calls, DT, handBot, play } from './handball.bot';
import { seededRng } from './rng';

const { L, W } = COURT;

/** Partie bis zu einem Zustand laufen lassen */
function until(seed: number, ok: (s: HandState) => boolean, bot = () => NO_HAND_INPUT) {
  const rng = seededRng(seed);
  let s = createHand();
  for (let i = 0; i < 20000 && !ok(s); i++) s = stepHand(s, bot(), DT, rng);
  expect(ok(s)).toBe(true);
  return { s, rng };
}
const withBall = () => until(1, (s) => s.phase === 'play' && s.ball.owner !== null && s.side === 0 && s.players[s.ball.owner].role === 'RM');

describe('Handball: Feld und Aufstellung', () => {
  it('sieben je Team, ein Torwart, Anwurf in der Mitte', () => {
    const s = createHand();
    for (const t of [0, 1] as const) {
      expect(active(s, t)).toHaveLength(7);
      expect(active(s, t).filter((p) => p.gk)).toHaveLength(1);
    }
    expect(s.phase).toBe('throwoff');
    expect(s.players[s.ball.owner!].role).toBe('KM');
  });
  it('Torraumlinie: 6 m vor dem Tor gerade, um die Pfosten rund', () => {
    expect(goalDist(L - 6, 10, L)).toBeCloseTo(6);
    expect(goalDist(L - 6, 11.5, L)).toBeCloseTo(6);
    expect(goalDist(L, 8.5 - 6, L)).toBeCloseTo(6);
    for (const u of [-0.9, -0.3, 0, 0.5, 0.86]) expect(goalDist(...arcPoint(L, u, 6), L)).toBeCloseTo(6, 1);
  });
});

describe('Handball: Regeln', () => {
  it('Schrittfehler: nach dem Prellen höchstens drei Schritte mit Ball', () => {
    const { s: a, rng } = withBall();
    let s: HandState = { ...a, grip: { t: 0, dist: 0, dribbled: true, dribbling: false }, players: a.players.map((p) => (p.team === 1 ? { ...p, x: 38, y: 10 } : p)) };
    s.players[s.ball.owner!] = { ...s.players[s.ball.owner!], x: 15, y: 10 };
    let most = 0;
    for (let i = 0; i < 200 && s.phase === 'play'; i++) {
      most = Math.max(most, stepsOf(s));
      s = stepHand(s, { ...NO_HAND_INPUT, mx: 1 }, DT, rng);
    }
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'call', key: 'schritt', team: 1 }));
    expect(most).toBe(MAX_STEPS);
    expect(s.side).toBe(1);
  });
  it('drei Sekunden: wer nach dem Prellen nur hält, verliert den Ball', () => {
    const { s: a, rng } = withBall();
    let s: HandState = { ...a, grip: { t: 0, dist: 0, dribbled: true, dribbling: false }, players: a.players.map((p) => (p.team === 1 ? { ...p, x: 38, y: 10 } : p)) };
    let t = 0;
    while (s.phase === 'play' && t < 6) {
      s = stepHand(s, NO_HAND_INPUT, DT, rng);
      t += DT;
    }
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'call', key: 'drei' }));
    expect(t).toBeCloseTo(HOLD_S, 1);
  });
  it('Landen im Torraum mit Ball: Abwurf für den Gegner', () => {
    const { s: a, rng } = withBall();
    const id = a.ball.owner!;
    let s: HandState = { ...a, players: a.players.map((p) => (p.id === id ? { ...p, x: L - 6.3, y: 10, vx: 4 } : p.team === 1 && !p.gk ? { ...p, x: 10, y: 1 } : p)) };
    s = stepHand(s, { ...NO_HAND_INPUT, press: true }, DT, rng);
    for (let i = 0; i < 70 && s.phase === 'play'; i++) s = stepHand(s, NO_HAND_INPUT, DT, rng);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'call', key: 'kreis', team: 1 }));
    expect(s.players[s.ball.owner!]).toMatchObject({ gk: true, team: 1 });
  });
  it('Sprungwurf: Abwurf in der Luft ist erlaubt, auch über dem Torraum', () => {
    const { s: a, rng } = withBall();
    const id = a.ball.owner!;
    let s: HandState = { ...a, players: a.players.map((p) => (p.id === id ? { ...p, x: L - 6.3, y: 10, vx: 4 } : p.team === 1 && !p.gk ? { ...p, x: 10, y: 1 } : p)) };
    s = stepHand(s, { ...NO_HAND_INPUT, press: true }, DT, rng);
    for (let i = 0; i < 24; i++) s = stepHand(s, NO_HAND_INPUT, DT, rng);
    expect(goalDist(s.players[id].x, s.players[id].y, L)).toBeLessThan(6);
    s = stepHand(s, { ...NO_HAND_INPUT, release: true, my: 1 }, DT, rng);
    expect(s.events).toContainEqual({ type: 'throw', by: id, style: 'jump' });
    expect(s.ball.kind).toBe('shot');
    expect(JUMP_S).toBeGreaterThan(0.5);
  });
  it('festmachen von vorn gibt Freiwurf, nie näher als neun Meter', () => {
    const { s: a, rng } = until(3, (s) => s.phase === 'play' && s.side === 1 && s.ball.owner !== null && s.still === null && !s.players[s.ball.owner].gk && goalDist(s.players[s.ball.owner].x, s.players[s.ball.owner].y, 0) < 10);
    const c = a.players[a.ball.owner!];
    let s: HandState = { ...a, grip: { ...a.grip, dribbling: false }, players: a.players.map((p) => (p.id === a.controlled ? { ...p, x: c.x + c.fx, y: c.y + c.fy, cool: 0 } : p.id === c.id ? { ...p, jump: -1 } : p)) };
    s = stepHand(s, { ...NO_HAND_INPUT, stop: true }, DT, rng);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'call', key: 'frei', team: 1 }));
    expect(s.phase).toBe('set');
    expect(goalDist(s.restart!.x, s.restart!.y, 0)).toBeGreaterThanOrEqual(COURT.free);
  });
  it('Foul im Sprung vor dem Tor: Siebenmeter und persönliche Strafe', () => {
    const { s: a, rng } = until(3, (s) => s.phase === 'play' && s.side === 1 && s.ball.owner !== null && s.still === null && !s.players[s.ball.owner].gk && goalDist(s.players[s.ball.owner].x, s.players[s.ball.owner].y, 0) < 9);
    const c = a.players[a.ball.owner!];
    let s: HandState = { ...a, think: 9, players: a.players.map((p) => (p.id === a.controlled ? { ...p, x: c.x - c.fx, y: c.y - c.fy, cool: 0 } : p.id === c.id ? { ...p, jump: 0.2 } : p)) };
    s = stepHand(s, { ...NO_HAND_INPUT, stop: true }, DT, rng);
    expect(s.phase).toBe('seven');
    const d = s.players[a.controlled];
    expect(d.out).toBeGreaterThan(SUSPENSION_S - 1);
    expect(active(s, 0)).toHaveLength(6);
    // beim Wurf stehen alle anderen hinter der Neun-Meter-Linie
    while (s.phase === 'seven' && s.phaseT < 1.5) s = stepHand(s, NO_HAND_INPUT, DT, rng);
    for (const p of s.players) if (!p.gk && p.out <= 0 && p.id !== s.ball.owner) expect(goalDist(p.x, p.y, 0)).toBeGreaterThan(8.2);
    expect(goalDist(s.ball.x, s.ball.y, 0)).toBeGreaterThanOrEqual(COURT.seven - 0.05);
  });
  it('nach der Strafe ist das Team wieder vollzählig', () => {
    const { s: a, rng } = withBall();
    let s: HandState = { ...a, players: a.players.map((p) => (p.id === 9 ? { ...p, out: 1 } : p)) };
    for (let i = 0; i < 70; i++) s = stepHand(s, NO_HAND_INPUT, DT, rng);
    expect(active(s, 1)).toHaveLength(7);
  });
  it('dritte Zeitstrafe ist Rot', () => {
    const { s: a, rng } = until(3, (s) => s.phase === 'play' && s.side === 1 && s.ball.owner !== null && s.still === null && !s.players[s.ball.owner].gk && goalDist(s.players[s.ball.owner].x, s.players[s.ball.owner].y, 0) < 9);
    const c = a.players[a.ball.owner!];
    const s = stepHand({ ...a, think: 9, players: a.players.map((p) => (p.id === a.controlled ? { ...p, twos: 2, x: c.x - c.fx, y: c.y - c.fy, cool: 0 } : p.id === c.id ? { ...p, jump: 0.2 } : p)) }, { ...NO_HAND_INPUT, stop: true }, DT, rng);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'call', key: 'rot' }));
  });
  it('passives Spiel: Arm oben, nach vier Pässen ist Schluss', () => {
    const { s: a, rng } = withBall();
    let s: HandState = { ...a, warned: true, attackT: 25, passes: PASSIVE_PASSES };
    for (let i = 0; i < 90 && s.side === 0; i++) s = stepHand(s, { ...NO_HAND_INPUT, pass: s.ball.owner !== null }, DT, () => 0.99);
    expect(s.side).toBe(1);
    void rng;
  });
  it('Feldspieler stehen nie im Torraum, außer im Sprung oder kurz danach', () => {
    const inside = new Map<number, number>();
    play(5, handBot, 0.55, (s) => {
      for (const p of s.players) {
        const isIn = !p.gk && p.out <= 0 && p.jump < 0 && Math.min(goalDist(p.x, p.y, 0), goalDist(p.x, p.y, L)) < COURT.area - 0.05;
        inside.set(p.id, isIn ? (inside.get(p.id) ?? 0) + DT : 0);
        if (inside.get(p.id)! > 1.6) throw new Error(`${p.role} steht im Torraum`);
      }
    });
  });
});

describe('Handball: ganze Partie', () => {
  it('endet nach zwei Halbzeiten, alles bleibt in der Halle, Tore zählen', () => {
    for (const seed of [1, 2, 3]) {
      const { s, events, seconds } = play(seed, handBot, 0.55, (q) => {
        if (!q.players.every((p) => Number.isFinite(p.x + p.y) && p.x >= 0 && p.x <= L && p.y >= -2 && p.y <= W)) throw new Error('außerhalb');
        if (!Number.isFinite(q.ball.x + q.ball.y + q.ball.z) || Math.abs(q.ball.x - 20) > 22) throw new Error('Ball weg');
      });
      expect(s.phase).toBe('over');
      expect(clockOf(s)).toBe('60:00');
      expect(seconds).toBeGreaterThan(HALF_S * 2);
      expect(events.filter((e) => e.type === 'goal')).toHaveLength(s.score[0] + s.score[1]);
      expect(calls(events, 'halbzeit')).toBe(1);
    }
  });
  it('Pass geht in die Richtung des Sticks', () => {
    const { s } = withBall();
    const left = s.players[handPassTarget(s, { mx: 0, my: -1 })!];
    const right = s.players[handPassTarget(s, { mx: 0, my: 1 })!];
    expect(left.y).toBeLessThan(s.players[s.ball.owner!].y);
    expect(right.y).toBeGreaterThan(s.players[s.ball.owner!].y);
  });
});

describe('Handball: Wurfknopf', () => {
  const styles = (hold: number) => {
    const human = new Set<string>();
    play(4, (s) => {
      const i = handBot(s);
      const me = s.players[s.controlled];
      const mine = s.ball.owner === me.id && me.jump >= 0;
      return mine ? { ...i, release: me.jump > hold } : i;
    }, 0.3, (s) => s.events.forEach((e) => e.type === 'throw' && e.style !== 'pass' && s.phase !== 'seven' && e.by === s.controlled && human.add(`${e.style}`)));
    return human;
  };
  it('kurz getippt ist ein Schlagwurf, gehalten ein Sprungwurf', () => {
    expect(styles(0.09).has('stand')).toBe(true);
    expect(styles(0.4).has('jump')).toBe(true);
  });
});
