import { expect, it } from 'vitest';
import { addHandResult, HAND_TEAMS, NEW_RECORD, parseHandRecord } from './handTeams';

it('Bilanz zählt Siege, Unentschieden, Niederlagen und Tore', () => {
  const r = addHandResult(addHandResult(addHandResult(NEW_RECORD, [12, 9]), [8, 8]), [5, 11]);
  expect(r).toMatchObject({ wins: 1, draws: 1, losses: 1, goals: 25 });
});
it('kaputter Spielstand wird repariert, beide Teams bleiben verschieden', () => {
  expect(parseHandRecord(null)).toEqual(NEW_RECORD);
  const r = parseHandRecord({ mine: 'ank', foe: 'ank', wins: -3, goals: 'x' });
  expect(r.mine).toBe('ank');
  expect(r.foe).not.toBe('ank');
  expect(r).toMatchObject({ wins: 0, goals: 0 });
  expect(new Set(HAND_TEAMS.map((t) => t.id)).size).toBe(HAND_TEAMS.length);
});
