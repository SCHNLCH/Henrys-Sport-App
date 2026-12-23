import { describe, expect, it } from 'vitest';
import { applyMatchResult, defaultProfile, parseProfile } from './profile';

describe('Profil', () => {
  it('Sieg/Niederlage getrennt nach Modus und Kategorie, Streak', () => {
    let p = defaultProfile();
    p = applyMatchResult(p, 'deal', 'jersey', 'win');
    p = applyMatchResult(p, 'deal', 'jersey', 'win');
    p = applyMatchResult(p, 'points', 'jersey', 'loss');
    expect(p.stats.deal.jersey.wins).toBe(2);
    expect(p.stats.points.jersey.losses).toBe(1);
    expect(p.stats.deal.boot.wins).toBe(0);
    expect(p.streak).toBe(0);
    expect(p.bestStreak).toBe(2);
    p = applyMatchResult(p, 'deal', 'crest', 'win');
    p = applyMatchResult(p, 'deal', 'crest', 'draw');
    expect(p.streak).toBe(1);
    expect(p.stats.deal.crest.draws).toBe(1);
  });
  it('Speichern und Laden (JSON round trip), kaputte Daten -> Standard', () => {
    const p = applyMatchResult(defaultProfile(), 'points', 'jersey', 'win');
    expect(parseProfile(JSON.stringify(p))).toEqual(p);
    expect(parseProfile('kaputt{').name).toBe(defaultProfile().name);
    expect(parseProfile('{"name":7,"avatar":"x"}')).toEqual(defaultProfile());
    expect(parseProfile('{"name":"Alt"}').stats.deal.boot.wins).toBe(0);
  });
});
