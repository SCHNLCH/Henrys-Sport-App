import { AI_BID_LIMITS, AI_DIFFICULTY, LONE_BIDDER_PRICE, type Difficulty } from './config';
import { currentCandidate, currentSlot, leftovers, minNextBid, participants, type AuctionState } from './auction';
import { candidateMatchesClub, type Candidate, type JerseyKind } from './points';
import { randInt, type Rng } from './rng';
import type { Club, PlayerIdx } from './types';

function ownClub(s: AuctionState, p: PlayerIdx, clubs: Club[]): Club | undefined {
  const w = s.jerseys[p].wappen;
  return w ? clubs.find((c) => c.id === w.value) : undefined;
}

/** Wie gut ist ein Kandidat für die KI? Für Wappen: Verein, zu dem schon Teile passen. */
export function aiMatches(s: AuctionState, p: PlayerIdx, c: Candidate, clubs: Club[]): boolean {
  const club = ownClub(s, p, clubs);
  const kind = s.jerseys[p].trikotart?.value as JerseyKind | undefined;
  if (c.slot === 'trikotart') return c.value === 'heim';
  if (c.slot === 'wappen') return false;
  return !!club && candidateMatchesClub(c, club, kind);
}

/**
 * Höchstgebot der KI für den aktuellen Kandidaten. Einmal pro Kandidat berechnen (Zufall!).
 * Hält 1 € pro noch leerem späteren Slot zurück.
 */
export function aiLimit(
  s: AuctionState,
  p: PlayerIdx,
  clubs: Club[],
  rng: Rng,
  difficulty: Difficulty = AI_DIFFICULTY,
): number {
  const c = currentCandidate(s);
  if (!c) return 0;
  const cfg = AI_BID_LIMITS[difficulty];
  const laterEmpty = s.slots.slice(s.slotIndex + 1).filter((sl) => !s.jerseys[p][sl.slot]).length;
  const spendable = Math.max(0, s.budget[p] - laterEmpty);
  const base = aiMatches(s, p, c, clubs)
    ? randInt(rng, cfg.matching[0], cfg.matching[1])
    : randInt(rng, cfg.random[0], cfg.random[1]);
  return Math.min(base, spendable);
}

export type AiAuctionAction = { type: 'bid'; amount: number } | { type: 'pass' };

export function aiAuctionAction(
  s: AuctionState,
  p: PlayerIdx,
  limit: number,
  clubs: Club[],
  rng: Rng,
): AiAuctionAction {
  const c = currentCandidate(s);
  if (!c) return { type: 'pass' };
  if (participants(s).length === 1) {
    // Allein: nehmen, wenn es passt; sonst lieber auf den Gratis-Rest warten (außer beim letzten Kandidaten)
    const isLast = s.candIndex === currentSlot(s).candidates.length - 1;
    const want = aiMatches(s, p, c, clubs) || (!isLast && rng() < 0.25);
    return want && s.budget[p] >= LONE_BIDDER_PRICE && limit >= LONE_BIDDER_PRICE
      ? { type: 'bid', amount: LONE_BIDDER_PRICE }
      : { type: 'pass' };
  }
  const need = minNextBid(s);
  if (need <= limit && need <= s.budget[p]) return { type: 'bid', amount: need };
  return { type: 'pass' };
}

export function aiChooseLeftover(s: AuctionState, p: PlayerIdx, clubs: Club[]): string {
  const opts = leftovers(s);
  const good = opts.find((c) => aiMatches(s, p, c, clubs));
  return (good ?? opts[0]).id;
}
