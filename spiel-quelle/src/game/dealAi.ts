import { AI_DEAL_BLIND_CHANCE, AI_DIFFICULTY, type Difficulty } from './config';
import { closedCases, type DealState } from './deal';
import { candidateMatchesClub, type Candidate, type Jersey, type JerseyKind } from './points';
import { pick, type Rng } from './rng';
import type { Club, PlayerIdx } from './types';

export const aiPickCase = (s: DealState, rng: Rng): number => pick(closedCases(s), rng);

/** Wie viele schon vorhandene Teile passen zu diesem Verein? */
function fitCount(j: Jersey, club: Club): number {
  const kind = j.trikotart?.value as JerseyKind | undefined;
  return (['trikotsponsor', 'ausruester', 'farben'] as const).filter((slot) => {
    const c = j[slot];
    return !!c && candidateMatchesClub(c, club, kind);
  }).length;
}

/** true = Deal, false = No Deal */
export function aiWantsDeal(
  s: DealState,
  p: PlayerIdx,
  clubs: Club[],
  rng: Rng,
  difficulty: Difficulty = AI_DIFFICULTY,
): boolean {
  if (s.openCase === null) return true;
  if (s.noDealsLeft[p] <= 0) return true;
  const c: Candidate = s.cases[s.openCase].candidate;
  const j = s.jerseys[p];
  const blind = () => rng() < AI_DEAL_BLIND_CHANCE[difficulty];

  if (c.slot === 'trikotart') return c.value === 'heim';
  if (c.slot === 'wappen') {
    const club = clubs.find((x) => x.id === c.value);
    if (!club) return blind();
    return fitCount(j, club) > 0 || blind();
  }
  const ownClub = j.wappen ? clubs.find((x) => x.id === j.wappen!.value) : undefined;
  if (!ownClub) return blind();
  return candidateMatchesClub(c, ownClub, j.trikotart?.value as JerseyKind | undefined);
}
