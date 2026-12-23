import { describe, expect, it } from 'vitest';
import { SOCCER_GOALS_TO_WIN, SOCCER_TIME_LIMIT_S } from './config';
import { seededRng } from './rng';
import { createSoccer, NO_INPUT, PITCH, soccerBonus, soccerWinner, stepSoccer, type SoccerInput, type SoccerState } from './soccer';

const DT = 1 / 60;

/** Einfacher "Mensch": läuft zum Ball, mit Ball Richtung Tor, schießt nah am Tor */
function botInput(s: SoccerState): SoccerInput {
  const me = s.players[s.controlled];
  const b = s.ball;
  const has = b.owner === me.id;
  const tx = has ? PITCH.L : b.x;
  const ty = has ? PITCH.W / 2 : b.y;
  const dx = tx - me.x;
  const dy = ty - me.y;
  const d = Math.hypot(dx, dy) || 1;
  return { mx: dx / d, my: dy / d, shoot: has && PITCH.L - me.x < 15, pass: false };
}

function play(seed: number, input: (s: SoccerState) => SoccerInput) {
  const rng = seededRng(seed);
  let s = createSoccer();
  let goals = 0;
  for (let i = 0; i < (SOCCER_TIME_LIMIT_S + 30) * 60 && s.phase !== 'over'; i++) {
    s = stepSoccer(s, input(s), DT, rng);
    goals += s.events.filter((e) => e.type === 'goal').length;
    // ein expect pro Schritt genügt, sonst dauert der Test Sekunden
    expect(s.players.every((p) => Number.isFinite(p.x) && p.y >= 0 && p.y <= PITCH.W)).toBe(true);
    expect(Number.isFinite(s.ball.x) && Number.isFinite(s.ball.z)).toBe(true);
    expect(s.ball.y).toBeGreaterThanOrEqual(0);
    expect(s.ball.y).toBeLessThanOrEqual(PITCH.W);
  }
  return { s, goals };
}

/** Wie play, aber ohne Prüfung jedes Spielers in jedem Schritt */
function run(seed: number, seconds: number, input: (s: SoccerState) => SoccerInput, skill?: number, look?: (s: SoccerState) => void) {
  const rng = seededRng(seed);
  let s = createSoccer(skill);
  for (let i = 0; i < seconds * 60 && s.phase !== 'over'; i++) {
    s = stepSoccer(s, input(s), DT, rng);
    if (s.phase === 'play') look?.(s);
  }
  return { s };
}

describe('Fußball 11 gegen 11', () => {
  it('11 Spieler pro Team, je ein Torwart, Anstoß mit Ball beim Stürmer', () => {
    const s = createSoccer();
    expect(s.players.filter((p) => p.team === 0)).toHaveLength(11);
    expect(s.players.filter((p) => p.team === 1)).toHaveLength(11);
    expect(s.players.filter((p) => p.gk)).toHaveLength(2);
    expect(s.ball.owner).not.toBeNull();
    expect(s.phase).toBe('kickoff');
  });

  it('Partie endet immer: bei 5 Toren oder Zeitlimit; Tore werden gezählt', () => {
    for (const seed of [1, 2, 3]) {
      const { s, goals } = play(seed, botInput);
      expect(s.phase).toBe('over');
      expect(s.score[0] + s.score[1]).toBe(goals);
      const reached5 = s.score.some((x) => x >= SOCCER_GOALS_TO_WIN);
      if (!reached5) expect(s.time).toBeGreaterThanOrEqual(SOCCER_TIME_LIMIT_S - 0.1);
      expect(Math.max(...s.score)).toBeLessThanOrEqual(SOCCER_GOALS_TO_WIN);
    }
  });

  it('KI schießt auch Tore, wenn der Mensch nichts tut', () => {
    let against = 0;
    for (const seed of [7, 8, 9]) against += run(seed, 240, () => NO_INPUT, 0.73).s.score[1];
    expect(against).toBeGreaterThan(0);
  });

  it('Niemand bleibt stehen: alle Feldspieler laufen, auch der gewählte ohne Joystick', () => {
    for (const input of [() => NO_INPUT, botInput]) {
      let still = 0;
      let all = 0;
      let way = 0;
      run(4, 60, input, 0.65, (s) => {
        for (const p of s.players) {
          if (p.gk || (p.id === s.controlled && input === botInput)) continue;
          const v = Math.hypot(p.vx, p.vy);
          all++;
          way += v;
          if (v < 0.6) still++;
        }
      });
      expect(still / all).toBeLessThan(0.05);
      expect(way / all).toBeGreaterThan(3);
    }
  });

  it('Eigene Mitspieler bieten sich an: im Schnitt mindestens zwei freie Anspielstationen in der Nähe', () => {
    let open = 0;
    let n = 0;
    run(5, 90, botInput, 0.65, (s) => {
      const o = s.ball.owner === null ? null : s.players[s.ball.owner];
      if (!o || o.team !== 0 || o.gk) return;
      n++;
      open += s.players.filter((m) => m.team === 0 && !m.gk && m !== o && Math.hypot(m.x - o.x, m.y - o.y) < 20 && s.players.every((f) => f.team === 0 || Math.hypot(f.x - m.x, f.y - m.y) > 2.5)).length;
    });
    expect(n).toBeGreaterThan(60);
    expect(open / n).toBeGreaterThan(2);
  });

  it('Mitspieler pressen von selbst, auch wenn der gewählte Spieler weit weg ist', () => {
    let s: SoccerState = { ...createSoccer(0.3), phase: 'play', controlled: 1, switchT: 99 };
    const foe = 11 + 6;
    s.players = s.players.map((p) => (p.id === 1 ? { ...p, x: 2, y: 2 } : p));
    s.ball = { ...s.ball, owner: foe, lastTouch: 1 };
    let near = Infinity;
    for (let i = 0; i < 240 && s.ball.owner === foe; i++) {
      s = stepSoccer(s, { ...NO_INPUT, mx: -1 }, DT, () => 0.99);
      const o = s.players[foe];
      near = Math.min(near, ...s.players.filter((p) => p.team === 0 && p.id !== s.controlled && !p.gk).map((p) => Math.hypot(p.x - o.x, p.y - o.y)));
    }
    expect(near).toBeLessThan(1.6);
  });

  it('Ohne Joystick dribbelt der Ballführer weiter, schießt und passt aber nicht von selbst', () => {
    let s: SoccerState = { ...createSoccer(), phase: 'play' };
    s.players = s.players.map((p) => (p.team === 1 ? { ...p, x: 1, y: 1 } : p));
    const id = s.controlled;
    const x = s.players[id].x;
    const kinds: string[] = [];
    let still = 0;
    for (let i = 0; i < 1200; i++) {
      s = stepSoccer(s, NO_INPUT, DT, () => 0.99);
      kinds.push(...s.events.map((e) => e.type));
      if (i === 120) expect(s.players[id].x).toBeGreaterThan(x + 4);
      if (i > 60 && Math.hypot(s.players[id].vx, s.players[id].vy) < 0.6) still++;
      expect(s.players[id].x).toBeLessThan(PITCH.L - 8); // läuft nicht mit dem Ball ins Tor
    }
    expect(still).toBeLessThan(90);
    expect(kinds).toEqual([]);
  });

  it('Extrapunkt: wer 5 Tore hat, bekommt +1', () => {
    const s = createSoccer();
    s.score = [5, 3];
    expect(soccerWinner(s)).toBe(0);
    expect(soccerBonus(s)).toEqual([1, 0]);
    s.score = [2, 5];
    expect(soccerBonus(s)).toEqual([0, 1]);
    s.score = [2, 2];
    expect(soccerBonus(s)).toEqual([0, 0]);
    s.score = [3, 1]; // Zeit abgelaufen: Führender bekommt den Punkt (ANNAHME)
    expect(soccerBonus(s)).toEqual([1, 0]);
  });

  it('Tor zählt nur zwischen den Pfosten und unter der Latte', () => {
    const rng = seededRng(1);
    let s = createSoccer();
    s = { ...s, phase: 'play' };
    s.players = s.players.map((p) => ({ ...p, y: p.gk ? 1 : p.y, x: p.gk ? p.x : PITCH.L / 2 }));
    s.ball = { ...s.ball, owner: null, x: PITCH.L - 1, y: PITCH.W / 2, z: 0.5, vx: 20, vy: 0, vz: 0 };
    for (let i = 0; i < 10; i++) s = stepSoccer(s, NO_INPUT, DT, rng);
    expect(s.score).toEqual([1, 0]);
    let t = createSoccer();
    t = { ...t, phase: 'play' };
    t.players = t.players.map((p) => ({ ...p, y: p.gk ? 1 : p.y, x: p.gk ? p.x : PITCH.L / 2 }));
    t.ball = { ...t.ball, owner: null, x: PITCH.L - 1, y: 8, z: 0.5, vx: 20, vy: 0, vz: 0 };
    for (let i = 0; i < 10; i++) t = stepSoccer(t, NO_INPUT, DT, rng);
    expect(t.score).toEqual([0, 0]);
  });

  it('Pfostentreffer: Meldung, aber kein Tor', () => {
    let s: SoccerState = { ...createSoccer(), phase: 'play' };
    s.players = s.players.map((p) => ({ ...p, y: 1, x: PITCH.L / 2 }));
    s.ball = { ...s.ball, owner: null, x: PITCH.L - 0.5, y: PITCH.W / 2 + PITCH.goalW / 2 + 0.1, z: 0.5, vx: 20, vy: 0, vz: 0 };
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      s = stepSoccer(s, NO_INPUT, DT, seededRng(1));
      seen.push(...s.events.map((e) => e.type));
    }
    expect(seen).toContain('post');
    expect(s.score).toEqual([0, 0]);
  });

  it('Schuss: mehr Kraft = schneller und höher, Ereignis nennt den Schützen', () => {
    const shot = (power: number) => {
      const s: SoccerState = { ...createSoccer(), phase: 'play' };
      return stepSoccer(s, { ...NO_INPUT, shoot: true, power }, DT, seededRng(3));
    };
    const [weak, strong] = [shot(0), shot(1)];
    expect(strong.ball.vx).toBeGreaterThan(weak.ball.vx);
    expect(strong.ball.vz).toBeGreaterThan(weak.ball.vz);
    expect(strong.events).toContainEqual({ type: 'kick', team: 0, kind: 'shot', by: strong.controlled });
  });

  it('Sprint ist schneller und kostet Ausdauer, danach erholt man sich', () => {
    const go = (sprint: boolean) => {
      let s: SoccerState = { ...createSoccer(), phase: 'play' };
      const id = s.controlled;
      const x = s.players[id].x;
      for (let i = 0; i < 40; i++) s = stepSoccer(s, { ...NO_INPUT, mx: 1, sprint }, DT, () => 0.99);
      return { s, way: s.players[id].x - x };
    };
    const [walk, run] = [go(false), go(true)];
    expect(run.way).toBeGreaterThan(walk.way);
    expect(run.s.stamina).toBeLessThan(1);
    expect(stepSoccer(run.s, NO_INPUT, DT, () => 0.99).stamina).toBeGreaterThan(run.s.stamina);
  });

  it('Spielerwechsel geht nur ohne eigenen Ball', () => {
    const s: SoccerState = { ...createSoccer(), phase: 'play' };
    const same = stepSoccer(s, { ...NO_INPUT, swap: true }, DT, () => 0.99);
    expect(same.controlled).toBe(s.controlled);
    const lost = { ...s, ball: { ...s.ball, owner: 20 } };
    expect(stepSoccer(lost, { ...NO_INPUT, swap: true }, DT, () => 0.99).controlled).not.toBe(s.controlled);
  });

  it('Eigener Pass: der Empfänger ist sofort angewählt und nimmt den Ball ohne Joystick an', () => {
    let s: SoccerState = { ...createSoccer(), phase: 'play' };
    s.players = s.players.map((p) => (p.team === 1 ? { ...p, x: PITCH.L - 1, y: 1 } : p));
    const from = s.controlled;
    s = stepSoccer(s, { ...NO_INPUT, pass: true }, DT, () => 0.99);
    const to = s.receiver;
    s = stepSoccer(s, NO_INPUT, DT, () => 0.99);
    expect(to).not.toBeNull();
    expect(s.controlled).toBe(to);
    expect(s.controlled).not.toBe(from);
    for (let i = 0; i < 150 && s.ball.owner === null; i++) s = stepSoccer(s, NO_INPUT, DT, () => 0.99);
    expect(s.ball.owner).toBe(to);
  });

  it('Wechsel-Knopf nimmt den nächsten Spieler zum Ball', () => {
    const base: SoccerState = { ...createSoccer(), phase: 'play', controlled: 1, switchT: 9 };
    base.ball = { ...base.ball, owner: 20 };
    const s = stepSoccer(base, { ...NO_INPUT, swap: true }, DT, () => 0.99);
    const d = (id: number) => Math.hypot(base.players[id].x - base.ball.x, base.players[id].y - base.ball.y);
    const nearest = [...Array(10).keys()].map((i) => i + 1).sort((a, c) => d(a) - d(c))[0];
    expect(s.controlled).toBe(nearest);
  });

  it('Schuss kurz vor der Annahme wird direkt danach ausgeführt', () => {
    let s: SoccerState = { ...createSoccer(), phase: 'play' };
    const me = s.players[s.controlled];
    s.ball = { ...s.ball, owner: null, lastTouch: 0, x: me.x + 4, y: me.y, vx: -14, vy: 0 };
    const kinds: string[] = [];
    for (let i = 0; i < 40; i++) {
      s = stepSoccer(s, { ...NO_INPUT, shoot: i === 0 }, DT, () => 0.99);
      kinds.push(...s.events.map((e) => (e.type === 'kick' ? e.kind : e.type)));
    }
    expect(kinds[0]).toBe('shot');
  });
});
