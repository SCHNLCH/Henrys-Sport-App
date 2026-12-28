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

  it('KI kommt zum Schuss, wenn der Mensch nichts tut, und trifft, wenn er nie schießt', () => {
    let shots = 0;
    let against = 0;
    const slow = (s: SoccerState) => ({ ...botInput(s), mx: botInput(s).mx * 0.7, my: botInput(s).my * 0.7, shoot: false });
    for (const seed of [7, 8, 9]) {
      run(seed, 180, () => NO_INPUT, 0.73, (s) => (shots += s.events.filter((e) => e.type === 'kick' && e.team === 1 && e.kind === 'shot').length));
      against += run(seed, 240, slow, 0.73).s.score[1];
    }
    expect(shots).toBeGreaterThan(0);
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
      s.guard = 1; // ungestört, es geht nur ums Laufen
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

  /** Eigener Ballführer steht, ein Gegner klebt an ihm: davor (1), daneben (0) oder dahinter (-1). Sekunden bis zum Ballverlust. */
  const held = (side: number, guard = 0) => {
    let s: SoccerState = { ...createSoccer(0.65), phase: 'play', guard };
    const id = s.controlled;
    const foe = 11 + 6;
    for (let i = 0; i < 600; i++) {
      s.players = s.players.map((p) => (p.id === id ? { ...p, x: 40, y: 27, vx: 0, vy: 0, fx: 1, fy: 0 } : p.id === foe ? { ...p, x: 40 + side, y: 27 + (side ? 0 : 1), vx: 0, vy: 0 } : p.team === 1 ? { ...p, x: 80, y: 1 } : p));
      s = stepSoccer(s, { ...NO_INPUT, mx: 0.3 }, DT, () => 0.99);
      if (s.ball.owner === foe) return i * DT;
    }
    return Infinity;
  };

  it('Zweikampf: von vorne schnell verloren, von der Seite langsamer, mit dem Rücken abgeschirmt', () => {
    expect(held(1)).toBeGreaterThan(0.4);
    expect(held(1)).toBeLessThan(1.2);
    expect(held(0)).toBeGreaterThan(held(1) * 1.8);
    expect(held(-1)).toBeGreaterThan(4);
  });

  it('Nach der Annahme ist der Ball kurz sicher, nach dem Ballgewinn kommt er nicht sofort zurück', () => {
    expect(held(1, 0.9)).toBeGreaterThan(held(1) + 0.8);
    let s: SoccerState = { ...createSoccer(0.65), phase: 'play', guard: 0, duel: 0.999 };
    const id = s.controlled;
    const foe = 11 + 6;
    s.players = s.players.map((p) => (p.id === foe ? { ...p, x: s.players[id].x + 0.8, y: s.players[id].y } : p));
    s = stepSoccer(s, { ...NO_INPUT, mx: 0.3 }, DT, () => 0.99);
    expect(s.ball.owner).toBe(foe);
    expect(s.players[id].stun).toBeGreaterThan(0.8);
    expect(s.guard).toBeGreaterThan(0.6);
  });

  it('Auf Normal verliert man den Ball selten durch Abnahme, und der Ball springt nie weit', () => {
    let lost = 0;
    let own = 0;
    let jump = 0;
    for (const seed of [1, 2, 3]) {
      let last: SoccerState | null = null;
      run(seed, 120, botInput, 0.65, (s) => {
        if (s.ball.owner !== null && s.players[s.ball.owner].team === 0) own += DT;
        lost += s.events.filter((e) => e.type === 'tackle' && e.team === 1).length;
        if (last && s.time - last.time < 0.02) jump = Math.max(jump, Math.hypot(s.ball.x - last.ball.x, s.ball.y - last.ball.y));
        last = s;
      });
    }
    expect(lost / (own / 60)).toBeLessThan(22); // sturer Lauf in den Gegner, vorher rund 40
    expect(jump).toBeLessThan(0.9);
  });

  it('Der gesteuerte Spieler dreht sofort um und erreicht schnell volles Tempo', () => {
    let s: SoccerState = { ...createSoccer(), phase: 'play' };
    const id = s.controlled;
    for (let i = 0; i < 40; i++) s = stepSoccer(s, { ...NO_INPUT, mx: 1 }, DT, () => 0.99);
    const v = s.players[id].vx;
    s = stepSoccer(s, { ...NO_INPUT, mx: -1 }, DT, () => 0.99);
    expect(s.players[id].fx).toBe(-1);
    for (let i = 0; i < 11; i++) s = stepSoccer(s, { ...NO_INPUT, mx: -1 }, DT, () => 0.99);
    expect(s.players[id].vx).toBeLessThan(-v * 0.8);
  });

  it('Pässe: auch blind gespielte kommen meistens an', () => {
    let sent = 0;
    let got = 0;
    for (let seed = 1; seed <= 16; seed++) {
      let last: SoccerState | null = null;
      run(seed, 150, (s) => ({ ...botInput(s), pass: s.ball.owner === s.controlled && s.time % 1.5 < DT }), 0.65, (s) => {
        // nur die Pässe des eigenen Teams
        sent += s.events.filter((e) => e.type === 'kick' && e.kind === 'pass' && e.team === 0).length;
        if (last && last.ball.owner === null && last.receiver !== null && last.receiver < 11 && s.ball.owner === last.receiver) got++;
        last = s;
      });
    }
    expect(sent).toBeGreaterThan(200);
    expect(got / sent).toBeGreaterThan(0.62); // Schnitt über viele Partien: 0,68
  }, 20000);

  it('Drei Mitspieler laufen mit dem Ballführenden mit, auch im Sprint', () => {
    let held = 0;
    let near = 0;
    let own = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      run(seed, 60, (s) => ({ ...botInput(s), sprint: true }), 0.55, (s) => {
        const o = s.ball.owner === null ? null : s.players[s.ball.owner];
        own = o && o.team === 0 && !o.gk ? own + 1 : 0;
        if (own < 60) return; // eine Sekunde zum Aufschließen
        held++;
        if (s.players.filter((p) => p.team === 0 && !p.gk && p !== o && Math.hypot(p.x - o!.x, p.y - o!.y) < 14).length >= 3) near++;
      });
    }
    expect(held).toBeGreaterThan(600);
    expect(near / held).toBeGreaterThan(0.75); // vorher im Spiel: rund 0,1
  });

  it('Zweikampf von der Seite: der Ball springt frei und klebt nicht am Gegner', () => {
    let s: SoccerState = { ...createSoccer(0.65), phase: 'play', guard: 0, duel: 0.999 };
    const id = s.controlled;
    s.players = s.players.map((p) => (p.id === 17 ? { ...p, x: s.players[id].x, y: s.players[id].y + 0.8 } : p));
    s = stepSoccer(s, { ...NO_INPUT, mx: 0.3 }, DT, () => 0.99);
    expect(s.events.some((e) => e.type === 'tackle')).toBe(true);
    expect(s.ball.owner).toBeNull();
    expect(Math.hypot(s.ball.vx, s.ball.vy)).toBeGreaterThan(4);
  });

  it('Grätsche halten: der gewählte Spieler läuft von selbst zum Ballführer', () => {
    let s: SoccerState = { ...createSoccer(0.3), phase: 'play' };
    const foe = 17;
    const me = s.controlled;
    s.ball = { ...s.ball, owner: foe, lastTouch: 1 };
    s.players = s.players.map((p) => (p.id === foe ? { ...p, x: s.players[me].x + 12, y: s.players[me].y } : p));
    const gap = () => Math.hypot(s.players[me].x - s.players[foe].x, s.players[me].y - s.players[foe].y);
    const from = gap();
    for (let i = 0; i < 40 && s.ball.owner === foe; i++) s = stepSoccer({ ...s, controlled: me, switchT: 1 }, { ...NO_INPUT, press: true }, DT, () => 0.99);
    expect(gap()).toBeLessThan(from - 4);
  });

  describe('Knöpfe', () => {
    /** Mensch am Ball, ein Gegner direkt davor */
    const duelAt = (x: number): SoccerState => {
      const s: SoccerState = { ...createSoccer(0.65), phase: 'play' };
      const id = s.controlled;
      return {
        ...s,
        ball: { ...s.ball, owner: id, lastTouch: 0 },
        players: s.players.map((p) => (p.id === id ? { ...p, x, y: 27 } : p.id === 17 ? { ...p, x: x + 1.6, y: 27 } : p.team === 1 && !p.gk ? { ...p, x: 80, y: 3 } : p)),
      };
    };

    it('Trick: Antritt, Gegner steht kurz neben sich, danach Pause', () => {
      let s = stepSoccer(duelAt(45), { ...NO_INPUT, mx: 1, skill: true }, DT, () => 0);
      expect(s.events.some((e) => e.type === 'skill')).toBe(true);
      expect(s.players[17].stun).toBeGreaterThan(0.5);
      expect(s.stamina).toBeLessThan(0.9);
      s = stepSoccer(s, { ...NO_INPUT, mx: 1, skill: true }, DT, () => 0);
      expect(s.events.some((e) => e.type === 'skill')).toBe(false);
    });

    it('Trick ohne Ball bewirkt nichts', () => {
      const s = duelAt(45);
      const n = stepSoccer({ ...s, ball: { ...s.ball, owner: 17, lastTouch: 1 } }, { ...NO_INPUT, skill: true }, DT, () => 0);
      expect(n.events.some((e) => e.type === 'skill')).toBe(false);
    });

    it('Schuss in der eigenen Hälfte klärt, vorne schießt er', () => {
      const kind = (x: number) => stepSoccer(duelAt(x), { ...NO_INPUT, mx: 1, shoot: true }, DT, () => 0.5).events.find((e) => e.type === 'kick');
      expect(kind(15)).toMatchObject({ kind: 'clear' });
      expect(kind(65)).toMatchObject({ kind: 'shot' });
      let s = stepSoccer(duelAt(15), { ...NO_INPUT, mx: 1, shoot: true }, DT, () => 0.5);
      for (let i = 0; i < 90 && s.ball.owner === null; i++) s = stepSoccer(s, NO_INPUT, DT, () => 0.5);
      expect(s.ball.x).toBeGreaterThan(PITCH.L / 2 - 6);
    });

    it('2. Mann: der nächste Mitspieler rückt näher an den Ballführer', () => {
      const gap = (second: boolean) => {
        let s = duelAt(40);
        const me = s.controlled;
        s = { ...s, skill: 0, guard: 9, ball: { ...s.ball, owner: 17, lastTouch: 1 } };
        let sum = 0;
        for (let i = 0; i < 180; i++) {
          s = stepSoccer({ ...s, controlled: me, switchT: 1, guard: 9 }, { ...NO_INPUT, press: true, second }, DT, () => 0.99);
          if (s.ball.owner === null || i < 60) continue;
          const o = s.players[s.ball.owner];
          sum += Math.min(...s.players.filter((p) => p.team === 0 && !p.gk && p.id !== me).map((p) => Math.hypot(p.x - o.x, p.y - o.y)));
        }
        return sum;
      };
      expect(gap(true)).toBeLessThan(gap(false));
    });
  });
});
