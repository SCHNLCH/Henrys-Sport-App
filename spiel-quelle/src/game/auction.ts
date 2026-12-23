import { LONE_BIDDER_PRICE, MIN_BID, POINTS_BUDGET } from './config';
import type { Candidate, Jersey, SlotAuction, SlotId } from './points';
import type { Outcome, PlayerIdx, Result } from './types';

export type AuctionEvent =
  | { type: 'bid'; player: PlayerIdx; amount: number }
  | { type: 'pass'; player: PlayerIdx }
  | { type: 'won'; player: PlayerIdx; candidate: Candidate; price: number }
  | { type: 'unsold'; candidate: Candidate }
  | { type: 'free'; player: PlayerIdx; candidate: Candidate };

export interface AuctionState {
  slots: SlotAuction[];
  slotIndex: number;
  candIndex: number;
  /** Wer welchen Kandidaten bekommen hat (id -> Spieler) */
  ownerOf: Record<string, PlayerIdx>;
  jerseys: [Jersey, Jersey];
  budget: [number, number];
  highest: number;
  highBy: PlayerIdx | null;
  turn: PlayerIdx;
  passesWithoutBid: number;
  /** zählt versteigerte Kandidaten, damit der Startspieler wechselt */
  counter: number;
  phase: 'bidding' | 'leftover' | 'over';
  leftoverQueue: PlayerIdx[];
  events: AuctionEvent[];
}

const other = (p: PlayerIdx): PlayerIdx => (p === 0 ? 1 : 0);
const err = (error: string): { ok: false; error: string } => ({ ok: false, error });

export const currentSlot = (s: AuctionState): SlotAuction => s.slots[Math.min(s.slotIndex, s.slots.length - 1)];
export const currentCandidate = (s: AuctionState): Candidate | undefined =>
  s.phase === 'bidding' ? currentSlot(s).candidates[s.candIndex] : undefined;

/** Spieler, die im aktuellen Slot noch mitbieten (Slot noch leer) */
export const participants = (s: AuctionState): PlayerIdx[] =>
  ([0, 1] as PlayerIdx[]).filter((p) => !s.jerseys[p][currentSlot(s).slot]);

export const leftovers = (s: AuctionState): Candidate[] =>
  currentSlot(s).candidates.filter((c) => s.ownerOf[c.id] === undefined);

export function createAuction(slots: SlotAuction[], budget = POINTS_BUDGET): AuctionState {
  return startCandidate({
    slots,
    slotIndex: 0,
    candIndex: 0,
    ownerOf: {},
    jerseys: [{}, {}],
    budget: [budget, budget],
    highest: 0,
    highBy: null,
    turn: 0,
    passesWithoutBid: 0,
    counter: 0,
    phase: 'bidding',
    leftoverQueue: [],
    events: [],
  });
}

function startCandidate(s: AuctionState): AuctionState {
  const slot = currentSlot(s);
  const parts = participants(s);
  if (s.candIndex >= slot.candidates.length || parts.length === 0) return endSlot(s);
  const turn: PlayerIdx = parts.length === 1 ? parts[0] : s.counter % 2 === 0 ? 0 : 1;
  return { ...s, phase: 'bidding', highest: 0, highBy: null, passesWithoutBid: 0, turn, counter: s.counter + 1 };
}

function endSlot(s: AuctionState): AuctionState {
  const slot = currentSlot(s).slot;
  const first: PlayerIdx = s.slotIndex % 2 === 0 ? 0 : 1;
  const queue = [first, other(first)].filter((p) => !s.jerseys[p][slot]);
  return processLeftovers({ ...s, phase: 'leftover', leftoverQueue: queue });
}

/** Leere Slots gratis füllen. Bei nur einer Möglichkeit automatisch, sonst wählt der Spieler. */
function processLeftovers(s: AuctionState): AuctionState {
  let st = s;
  while (st.leftoverQueue.length > 0) {
    const opts = leftovers(st);
    if (opts.length > 1) return { ...st, turn: st.leftoverQueue[0] };
    if (opts.length === 0) break; // kann nicht passieren, da jeder Slot ≥ 2 Kandidaten hat
    st = assignFree(st, st.leftoverQueue[0], opts[0]);
  }
  return nextSlot({ ...st, leftoverQueue: [] });
}

function assignFree(s: AuctionState, p: PlayerIdx, c: Candidate): AuctionState {
  const jerseys: [Jersey, Jersey] = [{ ...s.jerseys[0] }, { ...s.jerseys[1] }];
  jerseys[p][c.slot] = c;
  return {
    ...s,
    jerseys,
    ownerOf: { ...s.ownerOf, [c.id]: p },
    leftoverQueue: s.leftoverQueue.filter((x) => x !== p),
    events: [...s.events, { type: 'free', player: p, candidate: c }],
  };
}

function nextSlot(s: AuctionState): AuctionState {
  const slotIndex = s.slotIndex + 1;
  if (slotIndex >= s.slots.length) return { ...s, slotIndex: s.slots.length, phase: 'over' };
  return startCandidate({ ...s, slotIndex, candIndex: 0 });
}

function award(s: AuctionState, p: PlayerIdx, price: number): AuctionState {
  const c = currentCandidate(s)!;
  const budget: [number, number] = [...s.budget];
  budget[p] -= price;
  const jerseys: [Jersey, Jersey] = [{ ...s.jerseys[0] }, { ...s.jerseys[1] }];
  jerseys[p][c.slot as SlotId] = c;
  return startCandidate({
    ...s,
    budget,
    jerseys,
    ownerOf: { ...s.ownerOf, [c.id]: p },
    candIndex: s.candIndex + 1,
    events: [...s.events, { type: 'won', player: p, candidate: c, price }],
  });
}

function unsold(s: AuctionState): AuctionState {
  const c = currentCandidate(s)!;
  return startCandidate({ ...s, candIndex: s.candIndex + 1, events: [...s.events, { type: 'unsold', candidate: c }] });
}

/** Mindestgebot, das ein Spieler gerade abgeben muss */
export const minNextBid = (s: AuctionState): number => Math.max(MIN_BID, s.highest + 1);

export function placeBid(s: AuctionState, p: PlayerIdx, amount: number): Result<AuctionState> {
  if (s.phase !== 'bidding') return err('Gerade wird nicht geboten.');
  if (s.turn !== p) return err('Du bist gerade nicht dran.');
  if (!Number.isInteger(amount) || amount < MIN_BID) return err(`Gebote sind ganze Zahlen ab ${MIN_BID}.`);
  const parts = participants(s);
  if (!parts.includes(p)) return err('Du hast diesen Slot schon gefüllt.');
  if (parts.length === 1) {
    if (s.budget[p] < LONE_BIDDER_PRICE) return err(`Zu wenig Budget: Du hast nur ${s.budget[p]} €.`);
    return {
      ok: true,
      state: award({ ...s, events: [...s.events, { type: 'bid', player: p, amount: LONE_BIDDER_PRICE }] }, p, LONE_BIDDER_PRICE),
    };
  }
  if (amount > s.budget[p]) return err(`Zu wenig Budget: Du hast nur ${s.budget[p]} €.`);
  if (amount < minNextBid(s)) return err(`Dein Gebot muss mindestens ${minNextBid(s)} € sein.`);
  return {
    ok: true,
    state: {
      ...s,
      highest: amount,
      highBy: p,
      turn: other(p),
      events: [...s.events, { type: 'bid', player: p, amount }],
    },
  };
}

/** Passen ("Kannst du haben"): der Gegner bekommt das Bauteil und zahlt sein letztes Gebot */
export function pass(s: AuctionState, p: PlayerIdx): Result<AuctionState> {
  if (s.phase !== 'bidding') return err('Gerade wird nicht geboten.');
  if (s.turn !== p) return err('Du bist gerade nicht dran.');
  const ev = [...s.events, { type: 'pass', player: p } as AuctionEvent];
  const parts = participants(s);
  if (parts.length === 1) return { ok: true, state: unsold({ ...s, events: ev }) };
  if (s.highBy !== null && s.highBy !== p) return { ok: true, state: award({ ...s, events: ev }, s.highBy, s.highest) };
  const passes = s.passesWithoutBid + 1;
  if (passes >= 2) return { ok: true, state: unsold({ ...s, events: ev }) };
  return { ok: true, state: { ...s, passesWithoutBid: passes, turn: other(p), events: ev } };
}

export function chooseLeftover(s: AuctionState, p: PlayerIdx, candidateId: string): Result<AuctionState> {
  if (s.phase !== 'leftover') return err('Gerade gibt es nichts gratis.');
  if (s.leftoverQueue[0] !== p) return err('Du bist gerade nicht dran.');
  const c = leftovers(s).find((x) => x.id === candidateId);
  if (!c) return err('Diesen Kandidaten gibt es nicht mehr.');
  return { ok: true, state: processLeftovers(assignFree(s, p, c)) };
}

/** [ANNAHME] Mehr Punkte gewinnt, bei Gleichstand mehr Restbudget. Sicht von Spieler 0 */
export function pointsOutcome(points: [number, number], budget: [number, number]): Outcome {
  if (points[0] !== points[1]) return points[0] > points[1] ? 'win' : 'loss';
  if (budget[0] !== budget[1]) return budget[0] > budget[1] ? 'win' : 'loss';
  return 'draw';
}
