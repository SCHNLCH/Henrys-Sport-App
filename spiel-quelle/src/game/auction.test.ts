import { describe, expect, it } from 'vitest';
import { chooseLeftover, createAuction, currentCandidate, currentSlot, leftovers, pass, placeBid, pointsOutcome, type AuctionState } from './auction';
import { CLUBS } from './data';
import { generateSlots, scoreJersey, SLOT_ORDER } from './points';
import { aiAuctionAction, aiChooseLeftover, aiLimit } from './pointsAi';
import { seededRng } from './rng';
import type { PlayerIdx, Result } from './types';

const ok = <T,>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const fresh = (seed = 1) => createAuction(generateSlots(CLUBS, seededRng(seed)));

describe('Auktion', () => {
  it('Start: 20 Budget, Spieler 0 beginnt beim ersten Wappen', () => {
    const s = fresh();
    expect(s.budget).toEqual([20, 20]);
    expect(s.turn).toBe(0);
    expect(currentSlot(s).slot).toBe('wappen');
  });

  it('Gebot über Budget wird abgelehnt', () => {
    const r = placeBid(fresh(), 0, 21);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Budget/);
  });

  it('Gebot muss höher sein als das letzte', () => {
    let s = ok(placeBid(fresh(), 0, 5));
    const r = placeBid(s, 1, 5);
    expect(r.ok).toBe(false);
    s = ok(placeBid(s, 1, 6));
    expect(s.highest).toBe(6);
    expect(s.highBy).toBe(1);
  });

  it('nur wer dran ist darf bieten', () => {
    expect(placeBid(fresh(), 1, 3).ok).toBe(false);
  });

  it('Passen: Gegner bekommt das Bauteil und zahlt sein letztes Gebot', () => {
    let s = fresh();
    const cand = currentCandidate(s)!;
    s = ok(placeBid(s, 0, 3));
    s = ok(placeBid(s, 1, 5));
    s = ok(pass(s, 0));
    expect(s.jerseys[1].wappen?.id).toBe(cand.id);
    expect(s.budget).toEqual([20, 15]);
  });

  it('wer den Slot hat, bietet nicht mehr mit; allein kostet es 1', () => {
    let s = fresh();
    s = ok(placeBid(s, 0, 2));
    s = ok(pass(s, 1)); // Spieler 0 hat Wappen
    expect(s.turn).toBe(1);
    expect(placeBid(s, 0, 3).ok).toBe(false);
    s = ok(placeBid(s, 1, 9)); // allein -> zahlt nur 1
    expect(s.budget).toEqual([18, 19]);
    expect(currentSlot(s).slot).toBe('trikotsponsor');
  });

  it('beide passen ohne Gebot: unverkauft; leerer Slot wird gratis gefüllt', () => {
    let s = fresh();
    for (let i = 0; i < 3; i++) {
      s = ok(pass(s, s.turn));
      s = ok(pass(s, s.turn));
    }
    // alle 3 Wappen unverkauft -> Spieler 0 wählt zuerst gratis
    expect(s.phase).toBe('leftover');
    expect(s.leftoverQueue[0]).toBe(0);
    s = ok(chooseLeftover(s, 0, leftovers(s)[1].id));
    s = ok(chooseLeftover(s, 1, leftovers(s)[0].id));
    expect(s.jerseys[0].wappen).toBeDefined();
    expect(s.jerseys[1].wappen).toBeDefined();
    expect(s.budget).toEqual([20, 20]);
    expect(currentSlot(s).slot).toBe('trikotsponsor');
  });

  it('Budget wird nie negativ, alle Slots gefüllt (KI gegen KI, viele Partien)', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rng = seededRng(seed);
      let s: AuctionState = createAuction(generateSlots(CLUBS, rng));
      let limits: [number, number] = [0, 0];
      let lastCand = '';
      let guard = 0;
      while (s.phase !== 'over' && guard++ < 1000) {
        const p: PlayerIdx = s.phase === 'leftover' ? s.leftoverQueue[0] : s.turn;
        if (s.phase === 'leftover') {
          s = ok(chooseLeftover(s, p, aiChooseLeftover(s, p, CLUBS)));
          continue;
        }
        const key = `${s.slotIndex}:${s.candIndex}`;
        if (key !== lastCand) {
          limits = [aiLimit(s, 0, CLUBS, rng), aiLimit(s, 1, CLUBS, rng)];
          lastCand = key;
        }
        const a = aiAuctionAction(s, p, limits[p], CLUBS, rng);
        s = ok(a.type === 'bid' ? placeBid(s, p, a.amount) : pass(s, p));
        expect(s.budget[0]).toBeGreaterThanOrEqual(0);
        expect(s.budget[1]).toBeGreaterThanOrEqual(0);
      }
      expect(s.phase).toBe('over');
      for (const p of [0, 1] as const) for (const slot of SLOT_ORDER) expect(s.jerseys[p][slot], `${seed} ${slot}`).toBeDefined();
      expect(s.jerseys[0].trikotart!.value).not.toBe(s.jerseys[1].trikotart!.value);
      for (const p of [0, 1] as const) expect(scoreJersey(s.jerseys[p], CLUBS).total).toBeGreaterThanOrEqual(0);
    }
  });

  it('Sieger: mehr Punkte, bei Gleichstand mehr Restbudget', () => {
    expect(pointsOutcome([6, 2], [0, 20])).toBe('win');
    expect(pointsOutcome([2, 4], [20, 0])).toBe('loss');
    expect(pointsOutcome([3, 3], [5, 2])).toBe('win');
    expect(pointsOutcome([3, 3], [2, 5])).toBe('loss');
    expect(pointsOutcome([3, 3], [4, 4])).toBe('draw');
  });
});
