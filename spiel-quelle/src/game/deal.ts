// Modus "Trikot-Koffer" (bestätigt vom Erfinder):
// 5 Spiele, je ein Trikot-Bauteil. Gemeinsame Koffer. Wer dran ist, öffnet einen Koffer und sieht den Inhalt.
// Deal = Bauteil kommt aufs eigene Trikot. No Deal = Koffer verwerfen und einen neuen öffnen.
// Pro Spiel nur NO_DEALS_PER_ROUND No Deal(s), danach muss man jedes Angebot annehmen.
// Gewertet wird wie bei Points (echte Kombinationen mit dem Wappen-Verein).
import { DEAL_CASES_PER_ROUND, DEAL_SLOT_ORDER, NO_DEALS_PER_ROUND } from './config';
import { generateSlots, type Candidate, type Jersey, type SlotAuction, type SlotId } from './points';
import { shuffle, type Rng } from './rng';
import type { Club, Outcome, PlayerIdx, Result } from './types';

export interface DealCase {
  candidate: Candidate;
  openedBy: PlayerIdx | null;
  status: 'closed' | 'open' | 'deal' | 'nodeal';
}

export type DealEvent =
  | { type: 'open'; player: PlayerIdx; caseNo: number; candidate: Candidate }
  | { type: 'deal'; player: PlayerIdx; caseNo: number; candidate: Candidate; forced: boolean }
  | { type: 'nodeal'; player: PlayerIdx; caseNo: number; candidate: Candidate };

export interface DealState {
  rounds: SlotAuction[];
  roundIndex: number;
  cases: DealCase[];
  jerseys: [Jersey, Jersey];
  turn: PlayerIdx;
  /** pick = Koffer öffnen, decide = Nehmen oder Tauschen?, roundover = Spiel fertig, over = Partie fertig */
  phase: 'pick' | 'decide' | 'roundover' | 'over';
  openCase: number | null;
  noDealsLeft: [number, number];
  noDealsUsedTotal: [number, number];
  events: DealEvent[];
}

const other = (p: PlayerIdx): PlayerIdx => (p === 0 ? 1 : 0);
const err = (error: string): { ok: false; error: string } => ({ ok: false, error });
const starterFor = (roundIndex: number): PlayerIdx => (roundIndex % 2 === 0 ? 0 : 1);

if (DEAL_CASES_PER_ROUND < 2 * (1 + NO_DEALS_PER_ROUND)) throw new Error('Zu wenige Koffer pro Spiel');

/** Kofferinhalte für alle 5 Spiele aus clubs.json. Mindestens eine echte Kombi ist pro Bauteil möglich. */
export function generateDealRounds(clubs: Club[], rng: Rng, cases = DEAL_CASES_PER_ROUND): SlotAuction[] {
  const bySlot = new Map(generateSlots(clubs, rng, cases).map((s) => [s.slot, s]));
  const trikotart: Candidate[] = shuffle(
    Array.from({ length: cases }, (_, i) =>
      i % 2 === 0
        ? { id: `trikotart:heim:${i}`, slot: 'trikotart' as SlotId, label: 'Heimtrikot', value: 'heim' }
        : { id: `trikotart:auswaerts:${i}`, slot: 'trikotart' as SlotId, label: 'Auswärtstrikot', value: 'auswaerts' },
    ),
    rng,
  );
  bySlot.set('trikotart', { slot: 'trikotart', candidates: trikotart });
  return DEAL_SLOT_ORDER.map((slot) => bySlot.get(slot)!);
}

function roundState(rounds: SlotAuction[], roundIndex: number) {
  return {
    roundIndex,
    cases: rounds[roundIndex].candidates.map((candidate) => ({ candidate, openedBy: null, status: 'closed' as const })),
    turn: starterFor(roundIndex),
    phase: 'pick' as const,
    openCase: null,
    noDealsLeft: [NO_DEALS_PER_ROUND, NO_DEALS_PER_ROUND] as [number, number],
  };
}

export function createDeal(rounds: SlotAuction[]): DealState {
  return {
    rounds,
    jerseys: [{}, {}],
    noDealsUsedTotal: [0, 0],
    events: [],
    ...roundState(rounds, 0),
  };
}

export const currentRoundSlot = (s: DealState): SlotId => s.rounds[Math.min(s.roundIndex, s.rounds.length - 1)].slot;
export const closedCases = (s: DealState): number[] =>
  s.cases.map((c, i) => (c.status === 'closed' ? i + 1 : 0)).filter((n) => n > 0);

function accept(s: DealState, p: PlayerIdx, forced: boolean): DealState {
  const i = s.openCase!;
  const c = s.cases[i];
  const jerseys: [Jersey, Jersey] = [{ ...s.jerseys[0] }, { ...s.jerseys[1] }];
  jerseys[p][c.candidate.slot] = c.candidate;
  const cases = s.cases.map((x, j) => (j === i ? { ...x, status: 'deal' as const } : x));
  const events: DealEvent[] = [...s.events, { type: 'deal', player: p, caseNo: i + 1, candidate: c.candidate, forced }];
  const slot = currentRoundSlot(s);
  const bothDone = !!jerseys[0][slot] && !!jerseys[1][slot];
  return {
    ...s,
    cases,
    jerseys,
    events,
    openCase: null,
    phase: bothDone ? 'roundover' : 'pick',
    turn: bothDone ? s.turn : other(p),
  };
}

/** Koffer öffnen. Ist das No Deal schon verbraucht, wird der Inhalt automatisch angenommen. */
export function openCase(s: DealState, p: PlayerIdx, caseNo: number): Result<DealState> {
  if (s.phase === 'over' || s.phase === 'roundover') return err('Dieses Spiel ist schon fertig.');
  if (s.turn !== p) return err('Du bist gerade nicht dran.');
  if (s.phase !== 'pick') return err('Erst „Nehmen“ oder „Tauschen“ sagen.');
  if (!Number.isInteger(caseNo) || caseNo < 1 || caseNo > s.cases.length)
    return err(`Es gibt nur die Koffer 1 bis ${s.cases.length}.`);
  const c = s.cases[caseNo - 1];
  if (c.status !== 'closed') return err(`Koffer ${caseNo} ist schon offen.`);
  const cases = s.cases.map((x, i) => (i === caseNo - 1 ? { ...x, openedBy: p, status: 'open' as const } : x));
  const opened: DealState = {
    ...s,
    cases,
    openCase: caseNo - 1,
    phase: 'decide',
    events: [...s.events, { type: 'open', player: p, caseNo, candidate: c.candidate }],
  };
  return { ok: true, state: s.noDealsLeft[p] <= 0 ? accept(opened, p, true) : opened };
}

export function decideDeal(s: DealState, p: PlayerIdx): Result<DealState> {
  if (s.phase !== 'decide') return err('Öffne zuerst einen Koffer.');
  if (s.turn !== p) return err('Du bist gerade nicht dran.');
  return { ok: true, state: accept(s, p, false) };
}

export function decideNoDeal(s: DealState, p: PlayerIdx): Result<DealState> {
  if (s.phase !== 'decide') return err('Öffne zuerst einen Koffer.');
  if (s.turn !== p) return err('Du bist gerade nicht dran.');
  if (s.noDealsLeft[p] <= 0) return err('Du hast in diesem Spiel schon getauscht. Diesen Koffer musst du nehmen.');
  const i = s.openCase!;
  const noDealsLeft: [number, number] = [...s.noDealsLeft];
  noDealsLeft[p]--;
  const noDealsUsedTotal: [number, number] = [...s.noDealsUsedTotal];
  noDealsUsedTotal[p]++;
  return {
    ok: true,
    state: {
      ...s,
      cases: s.cases.map((x, j) => (j === i ? { ...x, status: 'nodeal' as const } : x)),
      noDealsLeft,
      noDealsUsedTotal,
      openCase: null,
      phase: 'pick',
      events: [...s.events, { type: 'nodeal', player: p, caseNo: i + 1, candidate: s.cases[i].candidate }],
    },
  };
}

/** Nächstes Spiel starten oder Partie beenden */
export function nextDealRound(s: DealState): DealState {
  if (s.phase !== 'roundover') return s;
  const next = s.roundIndex + 1;
  if (next >= s.rounds.length) return { ...s, phase: 'over' };
  return { ...s, ...roundState(s.rounds, next) };
}

/** [ANNAHME] Mehr Punkte gewinnt; bei Gleichstand, wer weniger No Deals gebraucht hat. Sicht von Spieler 0 */
export function dealOutcome(points: [number, number], noDealsUsed: [number, number]): Outcome {
  if (points[0] !== points[1]) return points[0] > points[1] ? 'win' : 'loss';
  if (noDealsUsed[0] !== noDealsUsed[1]) return noDealsUsed[0] < noDealsUsed[1] ? 'win' : 'loss';
  return 'draw';
}
