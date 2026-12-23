import { describe, expect, it } from 'vitest';
import { createSoccer, NO_INPUT, PITCH, stepSoccer, type SoccerState } from './soccer';
import { conditionsAt, DRY, effects, lightAt, type Weather } from './weather';

const DT = 1 / 60;
/** Freier Ball mit 16 m/s, alle Spieler weit weg: wie weit rollt er in 3 Sekunden? */
function roll(weather: Weather) {
  let s: SoccerState = { ...createSoccer(0.6, [], { weather, seed: 1 }), phase: 'play', time: 100 };
  s.players = s.players.map((p) => ({ ...p, x: 1, y: 1 }));
  s.ball = { ...s.ball, owner: null, x: 20, y: 40, vx: 16, vy: 0 };
  for (let i = 0; i < 180; i++) {
    s = stepSoccer(s, NO_INPUT, DT, () => 0.99);
    s.players = s.players.map((p) => ({ ...p, x: 1, y: 1 }));
  }
  return s.ball.x - 20;
}
/** Tempo nach kurzem Antritt und Rest nach dem Bremsen */
function runUp(weather: Weather) {
  let s: SoccerState = { ...createSoccer(0.6, [], { weather, seed: 1 }), phase: 'play', time: 100 };
  s.players = s.players.map((p) => (p.team === 1 ? { ...p, x: PITCH.L - 1, y: 1 } : p));
  const id = s.controlled;
  for (let i = 0; i < 8; i++) s = stepSoccer(s, { ...NO_INPUT, mx: 1 }, DT, () => 0.99);
  return s.players[id].vx;
}

describe('Wetter', () => {
  it('Ball: rollt im Regen weiter und im Schnee kürzer als auf trockenem Platz', () => {
    const [dry, wet, snow] = [roll('sonne'), roll('regen'), roll('schnee')];
    expect(wet).toBeGreaterThan(dry * 1.15);
    expect(snow).toBeLessThan(dry * 0.8);
  });
  it('Spieler kommen auf nassem und verschneitem Platz schlechter weg', () => {
    expect(runUp('regen')).toBeLessThan(runUp('sonne') * 0.9);
    expect(runUp('schnee')).toBeLessThan(runUp('sonne') * 0.9);
  });
  it('Sonne ändert nichts', () => {
    expect(Object.values(effects(DRY)).every((v) => v === 1)).toBe(true);
  });
  it('Wechselhaft: beginnt trocken, ändert sich langsam, und jede Partie bekommt Regen oder Schnee, nie beides', () => {
    let winter = 0;
    for (let seed = 1; seed <= 40; seed++) {
      expect(conditionsAt('auto', seed, 0)).toEqual({ rain: 0, snow: 0, wet: 0, cover: 0 });
      let rain = 0;
      let snow = 0;
      for (let t = 0; t < 300; t++) {
        const [a, b] = [conditionsAt('auto', seed, t), conditionsAt('auto', seed, t + 1)];
        for (const k of ['rain', 'snow', 'wet', 'cover'] as const) {
          expect(Math.abs(a[k] - b[k])).toBeLessThan(0.05);
          expect(a[k] >= 0 && a[k] <= 1).toBe(true);
        }
        rain = Math.max(rain, a.rain);
        snow = Math.max(snow, a.snow);
      }
      expect(Math.max(rain, snow)).toBeGreaterThan(0.9);
      expect(Math.min(rain, snow)).toBe(0);
      if (snow) winter++;
    }
    expect(winter).toBeGreaterThan(5);
    expect(winter).toBeLessThan(30);
  });
  it('Licht: feste Wahl bleibt, „Wandert" wird langsam dunkler', () => {
    expect(lightAt('tag', 3, 250)).toBe(0);
    expect(lightAt('auto', 3, 250)).toBeGreaterThan(lightAt('auto', 3, 0) + 0.5);
    expect(lightAt('auto', 3, 299, 'nacht')).toBe(2);
  });
});
