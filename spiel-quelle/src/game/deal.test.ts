import { describe, expect, it } from 'vitest';
import { CLUBS } from './data';
import { createDeal, dealOutcome, decideDeal, decideNoDeal, generateDealRounds, nextDealRound, openCase, type DealState } from './deal';
import { aiPickCase, aiWantsDeal } from './dealAi';
import { candidateMatchesClub, scoreJersey } from './points';
import { seededRng } from './rng';
import type { PlayerIdx, Result } from './types';

const ok = <T,>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const fresh = (seed = 1) => createDeal(generateDealRounds(CLUBS, seededRng(seed)));

describe('Deal or No Deal', () => {
  it('5 Spiele, erstes ist Farben, je 4 gemeinsame Koffer', () => {
    const s = fresh();
    expect(s.rounds.map((r) => r.slot)).toEqual(['farben', 'wappen', 'trikotsponsor', 'ausruester', 'trikotart']);
    for (const r of s.rounds) expect(r.candidates).toHaveLength(4);
    expect(s.turn).toBe(0);
  });

  it('pro Bauteil ist eine echte Kombi mit einem der Wappen möglich', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = fresh(seed);
      const clubs = s.rounds[1].candidates.map((c) => CLUBS.find((x) => x.id === c.value)!);
      for (const r of s.rounds.filter((r) => ['farben', 'trikotsponsor', 'ausruester'].includes(r.slot)))
        expect(r.candidates.some((c) => clubs.some((cl) => candidateMatchesClub(c, cl)))).toBe(true);
    }
  });

  it('Koffer öffnen zeigt Inhalt, Deal legt ihn aufs Trikot, dann ist der Gegner dran', () => {
    let s = fresh();
    s = ok(openCase(s, 0, 2));
    expect(s.phase).toBe('decide');
    const cand = s.cases[1].candidate;
    s = ok(decideDeal(s, 0));
    expect(s.jerseys[0].farben).toEqual(cand);
    expect(s.turn).toBe(1);
    expect(openCase(s, 1, 2).ok).toBe(false); // schon offen
  });

  it('nur ein No Deal pro Spiel, danach wird automatisch angenommen', () => {
    let s = fresh();
    s = ok(openCase(s, 0, 1));
    s = ok(decideNoDeal(s, 0));
    expect(s.cases[0].status).toBe('nodeal');
    expect(s.turn).toBe(0);
    expect(s.phase).toBe('pick');
    s = ok(openCase(s, 0, 2)); // muss annehmen
    expect(s.jerseys[0].farben).toEqual(s.cases[1].candidate);
    expect(s.events.at(-1)).toMatchObject({ type: 'deal', forced: true });
    expect(s.turn).toBe(1);
  });

  it('No Deal ist im nächsten Spiel wieder da', () => {
    let s = fresh();
    s = ok(openCase(s, 0, 1));
    s = ok(decideNoDeal(s, 0));
    s = ok(openCase(s, 0, 2));
    s = ok(openCase(s, 1, 3));
    s = ok(decideNoDeal(s, 1));
    s = ok(openCase(s, 1, 4));
    expect(s.phase).toBe('roundover');
    s = nextDealRound(s);
    expect(s.roundIndex).toBe(1);
    expect(s.turn).toBe(1); // Startspieler wechselt
    expect(s.noDealsLeft).toEqual([1, 1]);
    expect(s.noDealsUsedTotal).toEqual([1, 1]);
    expect(s.cases.every((c) => c.status === 'closed')).toBe(true);
  });

  it('nur wer dran ist darf handeln', () => {
    const s = fresh();
    expect(openCase(s, 1, 1).ok).toBe(false);
    expect(decideDeal(s, 0).ok).toBe(false);
  });

  it('KI gegen KI: Partie endet immer mit vollen Trikots', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seededRng(seed);
      let s: DealState = createDeal(generateDealRounds(CLUBS, rng));
      let guard = 0;
      while (s.phase !== 'over' && guard++ < 200) {
        if (s.phase === 'roundover') {
          s = nextDealRound(s);
          continue;
        }
        const p: PlayerIdx = s.turn;
        if (s.phase === 'pick') s = ok(openCase(s, p, aiPickCase(s, rng)));
        else s = ok(aiWantsDeal(s, p, CLUBS, rng) ? decideDeal(s, p) : decideNoDeal(s, p));
      }
      expect(s.phase).toBe('over');
      for (const p of [0, 1] as const) {
        expect(Object.keys(s.jerseys[p]).sort()).toEqual(['ausruester', 'farben', 'trikotart', 'trikotsponsor', 'wappen']);
        expect(scoreJersey(s.jerseys[p], CLUBS).total).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('Sieger: mehr Punkte, bei Gleichstand weniger No Deals', () => {
    expect(dealOutcome([4, 2], [5, 0])).toBe('win');
    expect(dealOutcome([2, 4], [0, 5])).toBe('loss');
    expect(dealOutcome([3, 3], [1, 2])).toBe('win');
    expect(dealOutcome([3, 3], [2, 2])).toBe('draw');
  });
});
