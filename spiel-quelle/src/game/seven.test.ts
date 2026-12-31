import { describe, expect, it } from 'vitest';
import { seededRng } from './rng';
import { AIM_S, createSeven, decided, goalsOf, NO_SEVEN_INPUT, sevenView, stepSeven, THROWS, type Outcome, type Seven, type SevenInput, type Spot } from './seven';

const DT = 1 / 60;
const rng = () => 0.5; // ohne Streuung
const wait = (s: Seven, ok: (s: Seven) => boolean, r = rng) => {
  for (let i = 0; i < 2000 && !ok(s); i++) s = stepSeven(s, NO_SEVEN_INPUT, DT, r);
  expect(ok(s)).toBe(true);
  return s;
};
/** Ein Wurf: lead = so viele Sekunden nach (oder vor) dem Loslassen springt der Torwart */
function shot(s: Seven, aim: Spot, dive: Spot | null, lead: number, hold = 0.6, r = rng) {
  s = wait(s, (x) => x.phase === 'aim', r);
  for (let t = 0; s.phase === 'aim' || s.phase === 'flight'; t += DT) {
    const input: SevenInput = { aim: t < hold ? aim : null, release: t >= hold, dive: dive && t >= hold + lead ? dive : null };
    s = stepSeven(s, input, DT, r);
    if (s.dive) dive = null;
  }
  return s;
}
const out = (...a: Parameters<typeof shot>): Outcome => shot(...a).out!;
const LOW: Spot = { y: -1.2, z: 0.35 };
const HIGH: Spot = { y: 1.2, z: 1.6 };

describe('Siebenmeter-Duell: ein Wurf', () => {
  it('richtige Ecke rechtzeitig gehalten, falsche Ecke Tor', () => {
    for (const c of [LOW, HIGH]) {
      expect(out(createSeven(0), c, c, 0.05)).toBe('save');
      expect(out(createSeven(0), c, { y: -c.y, z: c.z }, 0.05)).toBe('goal');
      expect(out(createSeven(0), c, null, 0)).toBe('goal');
    }
  });
  it('wer zu spät springt, kommt nicht mehr hin', () => expect(out(createSeven(0), HIGH, HIGH, 0.45)).toBe('goal'));
  it('wer zu früh springt, steht beim Wurf schon wieder auf', () => expect(out(createSeven(0), LOW, LOW, -0.6, 1.2)).toBe('goal'));
  it('in die Mitte: Der stehende Torwart hält', () => expect(out(createSeven(0), { y: 0, z: 1 }, null, 0)).toBe('save'));
  it('Pfosten, Latte, daneben', () => {
    expect(out(createSeven(0), { y: 1.5, z: 0.5 }, null, 0)).toBe('post');
    expect(out(createSeven(0), { y: 1, z: 2 }, null, 0)).toBe('post');
    expect(out(createSeven(0), { y: 1.8, z: 0.5 }, null, 0)).toBe('wide');
  });
  it('voll ausgeholt fliegt der Ball schneller', () => expect(shot(createSeven(0), LOW, null, 0, 0.05).shot!.T).toBeGreaterThan(shot(createSeven(0), LOW, null, 0, 0.8).shot!.T));
  it('drei Sekunden: ohne Wurf verfallen, wer noch hält, wirft', () => {
    expect(wait(createSeven(0), (s) => s.phase === 'result').out).toBe('late');
    expect(out(createSeven(0), LOW, null, 0, AIM_S + 1)).toBe('goal');
  });
  it('vor dem Pfiff geht nichts', () => {
    const s = stepSeven(createSeven(0), { aim: LOW, release: true, dive: LOW }, DT, rng);
    expect([s.phase, s.dive, s.wind]).toEqual(['ready', null, null]);
  });
});

describe('Siebenmeter-Duell: Ablauf', () => {
  it('sie wechseln sich ab, fünf Würfe, vorzeitig entschieden', () => {
    let s = createSeven(1);
    const turns: number[] = [];
    while (s.phase !== 'over') {
      turns.push(s.turn);
      s = wait(shot(s, s.turn ? LOW : { y: 0, z: 1 }, null, 0), (x) => x.phase !== 'result');
    }
    expect(turns).toEqual([1, 0, 1, 0, 1, 0]);
    expect([s.winner, goalsOf(s, 1), goalsOf(s, 0)]).toEqual([1, 3, 0]);
  });
  it('Gleichstand nach fünf: Wurf um Wurf', () => {
    const all = (n: number, v = true) => Array<boolean>(n).fill(v);
    expect(decided([all(THROWS), all(THROWS)])).toBeNull();
    expect(decided([[...all(5), true], all(5)])).toBeNull();
    expect(decided([[...all(5), true], [...all(5), false]])).toBe(0);
    expect(decided([[...all(5), false], [...all(5), true]])).toBe(1);
    expect(decided([[], []])).toBeNull();
  });
  it('die 3D-Ansicht bekommt je einen Werfer und einen Torwart am selben Tor, für beide Seiten', () => {
    for (const t of [0, 1] as const) {
      const v = sevenView(createSeven(t), 0);
      expect(v.players[v.ball.owner!]).toMatchObject({ team: t, x: 33, y: 10 });
      expect(v.players.filter((p) => p.gk && p.x > 35).map((p) => p.team)).toEqual([1 - t]);
      for (const p of v.players) for (const q of v.players) if (p.id < q.id) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(0.6);
    }
  });
  it('fair: Raten hält manchmal, Lesen oft, aber nie alles', () => {
    const r = seededRng(7);
    const spots: Spot[] = [-1.15, 1.15].flatMap((y) => [0.4, 1.55].map((z) => ({ y, z })));
    const rate = (read: number, lead: number, hold = 0.6) => {
      let n = 0;
      for (let i = 0; i < 400; i++) {
        const aim = spots[Math.floor(r() * 4)];
        if (out(createSeven(0), aim, r() < read ? aim : spots[Math.floor(r() * 4)], lead, hold, r) === 'save') n++;
      }
      return n / 400;
    };
    // 0,4 s braucht ein Mensch, um zu sehen, wohin der Ball fliegt, und zu tippen
    const [guess, slow, hard] = [rate(0, -0.05), rate(1, 0.4, 0.05), rate(1, 0.4)];
    console.log('Paraden: geraten', guess, 'auf schwachen Wurf reagiert', slow, 'auf vollen Wurf reagiert', hard);
    expect(guess).toBeGreaterThan(0.15);
    expect(guess).toBeLessThan(0.4);
    expect(slow).toBeGreaterThan(0.8);
    expect(hard).toBeLessThan(0.2);
  });
});
