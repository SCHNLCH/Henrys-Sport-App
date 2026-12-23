import { describe, expect, it } from 'vitest';
import { attrOf, improve, newTeam, SKILLS, squadOf, START_VALUE, valueOf, type Team } from './team';
import { applyDrill, createDrill, DRILL_FOR, drillById, DRILLS, NO_DRILL_INPUT, starsFor, stepDrill, type Drill, type DrillId, type DrillInput } from './training';

const DT = 1 / 60;
const MID = 27;
function rand(seed: number) {
  let r = seed * 7919 + 1;
  return () => ((r = (r * 16807) % 2147483647) / 2147483647);
}
const trained = (n: number): Team => {
  let t = newTeam();
  for (const id of t.lineup) for (const k of SKILLS) t = improve(t, id, k, n);
  return t;
};
type Bot = (d: Drill, rng: () => number) => DrillInput;
const good: Record<DrillId, Bot> = {
  elfmeter: (d) => {
    const aim = { y: MID + (d.marks.length % 2 ? 3 : -3) * 0.98, z: 1.2 };
    const t = d.target;
    return { ...NO_DRILL_INPUT, aim, fire: d.phase === 'aim' && d.pt > 0.3 && !!t && Math.abs(t.y - MID) > 2.86 && Math.abs(t.y - MID) < 3.4 && t.z < 2.2 };
  },
  parade: (d) => ({ ...NO_DRILL_INPUT, aim: d.target, fire: d.phase === 'fly' && d.pt > 0.45 && !d.tapped }),
  passen: (d) => {
    const m = d.s.players[d.called];
    const me = d.s.players[d.me];
    const a = Math.atan2(m.y - me.y, m.x - me.x);
    const clear = [12, 14, 17].every((i) => {
      const p = d.s.players[i];
      const t = 0.42;
      const b = Math.atan2(p.y + p.vy * t - me.y, p.x + p.vx * t - me.x);
      return Math.abs(b - a) > 0.13;
    });
    return { ...NO_DRILL_INPUT, mx: Math.cos(a), my: Math.sin(a), fire: d.phase === 'aim' && d.pt > 0.3 && clear };
  },
  zirkel: (d) => {
    const me = d.s.players[d.me];
    const g = d.gates[d.marks.length];
    const y = Math.max(g.y - 1.2, Math.min(g.y + 1.2, me.y));
    const n = Math.hypot(g.x + 0.8 - me.x, y - me.y);
    return { ...NO_DRILL_INPUT, mx: (g.x + 0.8 - me.x) / n, my: (y - me.y) / n, sprint: d.s.stamina > 0.05 };
  },
  lauf: (d) => ({ ...NO_DRILL_INPUT, fire: !d.tapped && Math.abs(d.beatT) < 0.03 }),
};
function play(id: DrillId, team: Team, bot: Bot, seed: number) {
  const rng = rand(seed);
  let d = createDrill(id, squadOf(team), 9, rng);
  for (let i = 0; i < 60 * 120 && d.phase !== 'over'; i++) d = stepDrill(d, bot(d, rng), DT, rng);
  expect(d.phase).toBe('over');
  return d.stars;
}
const mean = (id: DrillId, team: Team, bot: Bot) => [1, 2, 3, 4, 5, 6, 7, 8].reduce((a, s) => a + play(id, team, bot, s), 0) / 8;

describe('Übungsspiele', () => {
  for (const { id } of DRILLS) {
    it(`${id}: wer es kann, bekommt Sterne; wer nichts tut, bekommt keine`, () => {
      expect(mean(id, newTeam(), good[id])).toBeGreaterThanOrEqual(1.9);
      // beim Elfmeter wartet das Spiel auf den Schuss
      if (id !== 'elfmeter') expect(play(id, newTeam(), () => NO_DRILL_INPUT, 3)).toBe(0);
    });
    it(`${id}: bleibt auch mit voll trainierten Spielern lösbar`, () => expect(mean(id, trained(49), good[id])).toBeGreaterThanOrEqual(1.4));
  }
  it('wildes Tippen im Mannschaftslauf bringt nichts', () => {
    let n = 0;
    expect(play('lauf', newTeam(), () => ({ ...NO_DRILL_INPUT, fire: n++ % 6 === 0 }), 1)).toBe(0);
  });
  it('Belohnung: nur mit Sternen, nur der passende Wert, Mannschaftslauf für alle elf', () => {
    const t = newTeam();
    const [a, b] = [t.lineup[9], t.lineup[8]];
    expect(applyDrill(t, 'elfmeter', a, 0)).toBe(t);
    const u = applyDrill(t, 'elfmeter', a, 3);
    expect(valueOf(u, a, 'schuss')).toBeGreaterThan(valueOf(applyDrill(t, 'elfmeter', a, 1), a, 'schuss'));
    expect({ ...attrOf(u, a), schuss: 0 }).toEqual({ ...attrOf(t, a), schuss: 0 });
    expect(attrOf(u, b)).toEqual(attrOf(t, b));
    const v = applyDrill(t, 'lauf', a, 3);
    expect(v.lineup.every((id) => valueOf(v, id, 'tempo') > START_VALUE && valueOf(v, id, 'kondition') > START_VALUE)).toBe(true);
    for (const s of SKILLS) expect(drillById(DRILL_FOR[s]).skills).toContain(s);
    expect([0.1, 0.2, 0.6, 1].map(starsFor)).toEqual([0, 1, 2, 3]);
  });
});
