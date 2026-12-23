import { describe, expect, it } from 'vitest';
import { applyTourResult, isUnlocked, newTour, OPPONENTS, parseTour } from './tour';

describe('Pokal-Tour', () => {
  it('nur ein Sieg gegen den aktuellen Gegner schaltet den nächsten frei', () => {
    let t = newTour();
    expect([isUnlocked(t, 0), isUnlocked(t, 1)]).toEqual([true, false]);
    t = applyTourResult(t, 0, 'loss', 2);
    t = applyTourResult(t, 0, 'draw', 1);
    expect(t.beaten).toBe(0);
    t = applyTourResult(t, 0, 'win', 5);
    expect(t).toMatchObject({ beaten: 1, wins: 1, draws: 1, losses: 1, goals: 8 });
    expect(applyTourResult(t, 0, 'win', 5).beaten).toBe(1);
  });
  it('Gegner werden immer stärker, Ende nach dem letzten', () => {
    for (let i = 1; i < OPPONENTS.length; i++) expect(OPPONENTS[i].skill).toBeGreaterThan(OPPONENTS[i - 1].skill);
    expect(isUnlocked({ ...newTour(), beaten: OPPONENTS.length }, OPPONENTS.length)).toBe(false);
  });
  it('kaputter Speicherstand ergibt eine neue Tour', () => {
    expect(parseTour(null)).toEqual(newTour());
    expect(parseTour({ beaten: 99, colors: 3 })).toMatchObject({ beaten: OPPONENTS.length, colors: ['Blau', 'Weiß'] });
  });
});
