import { describe, expect, it } from 'vitest';
import { colorDistance, MIN_KIT_DISTANCE, pickAwayShirt } from './kitClash';

describe('Ausweichtrikot', () => {
  it('verschiedene Farben bleiben, wie sie sind', () => {
    expect(pickAwayShirt('#d62828', ['#1d4ed8', '#ffffff'])).toEqual({ shirt: '#1d4ed8', changed: false });
  });
  it('gleiche Farbe: KI nimmt ihre zweite Farbe', () => {
    expect(pickAwayShirt('#d62828', ['#d62828', '#ffffff'])).toEqual({ shirt: '#ffffff', changed: true });
  });
  it('findet immer eine unterscheidbare Farbe', () => {
    const all = ['#d62828', '#ffffff', '#2a9d47', '#1c1c1c', '#1d4ed8', '#facc15', '#f97316', '#7c3aed', '#7dd3fc', '#7c4a21', '#9ca3af', '#ec4899'];
    for (const mine of all)
      for (const their of all) expect(colorDistance(mine, pickAwayShirt(mine, [their]).shirt)).toBeGreaterThanOrEqual(MIN_KIT_DISTANCE);
  });
});
