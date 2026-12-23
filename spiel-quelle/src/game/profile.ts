import { STREAK_GOAL } from './config';
import type { Category, Mode, Outcome } from './types';

export interface Record3 {
  wins: number;
  losses: number;
  draws: number;
}
export interface Friend {
  name: string;
  gamesTogether: number;
}
export interface Profile {
  name: string;
  avatar: string;
  stats: Record<Mode, Record<Category, Record3>>;
  /** [ANNAHME] Siege in Folge */
  streak: number;
  bestStreak: number;
  streakGoal: number;
  friends: Friend[];
}

const emptyCats = (): Record<Category, Record3> => ({
  boot: { wins: 0, losses: 0, draws: 0 },
  crest: { wins: 0, losses: 0, draws: 0 },
  jersey: { wins: 0, losses: 0, draws: 0 },
});

export const TEST_FRIENDS: Friend[] = [
  { name: 'Kicker30', gamesTogether: 5 },
  { name: 'Flanke1', gamesTogether: 2 },
  { name: 'Libero52', gamesTogether: 6 },
  { name: 'Dribbler98', gamesTogether: 8 },
  { name: 'Joker2', gamesTogether: 4 },
];

export const AVATARS = ['🧑', '👦', '👧', '🧔', '👩', '🧢', '🦁', '🐺', '🦅', '⚽'];

export function defaultProfile(): Profile {
  return {
    name: 'Henry',
    avatar: AVATARS[0],
    stats: { deal: emptyCats(), points: emptyCats() },
    streak: 0,
    bestStreak: 0,
    streakGoal: STREAK_GOAL,
    friends: TEST_FRIENDS.map((f) => ({ ...f })),
  };
}

/** Partie ins Profil eintragen. [ANNAHME] Unentschieden lässt die Streak stehen. */
export function applyMatchResult(p: Profile, mode: Mode, category: Category, outcome: Outcome): Profile {
  const rec = { ...p.stats[mode][category] };
  if (outcome === 'win') rec.wins++;
  else if (outcome === 'loss') rec.losses++;
  else rec.draws++;
  const streak = outcome === 'win' ? p.streak + 1 : outcome === 'loss' ? 0 : p.streak;
  return {
    ...p,
    stats: { ...p.stats, [mode]: { ...p.stats[mode], [category]: rec } },
    streak,
    bestStreak: Math.max(p.bestStreak, streak),
  };
}

/** Gespeicherte Daten robust einlesen (fehlende Felder mit Standardwerten füllen) */
export function parseProfile(json: string | null): Profile {
  const d = defaultProfile();
  if (!json) return d;
  try {
    const x = JSON.parse(json) as Partial<Profile>;
    const stats = { deal: { ...d.stats.deal }, points: { ...d.stats.points } };
    for (const m of ['deal', 'points'] as Mode[])
      for (const c of ['boot', 'crest', 'jersey'] as Category[])
        stats[m][c] = { ...d.stats[m][c], ...(x.stats?.[m]?.[c] ?? {}) };
    return {
      ...d,
      ...x,
      stats,
      streakGoal: STREAK_GOAL,
      friends: Array.isArray(x.friends) ? x.friends : d.friends,
    };
  } catch {
    return d;
  }
}
