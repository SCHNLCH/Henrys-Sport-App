// Pokal-Tour: acht erfundene Gegner nacheinander.
import { addLook } from './data';

export type Theme = 'tag' | 'abend' | 'nacht';
export interface Opponent {
  name: string;
  colors: string[];
  /** KI-Stärke, siehe SOCCER_AI_SKILL */
  skill: number;
  theme: Theme;
}

/** [ANNAHME] Gegner und Stärken */
export const OPPONENTS: Opponent[] = [
  { name: 'Bolzplatzbande', colors: ['Grau', 'Orange'], skill: 0.5, theme: 'tag' },
  { name: 'Hafenkicker', colors: ['Hellblau', 'Koralle'], skill: 0.55, theme: 'tag' },
  { name: 'Waldgeister', colors: ['Braun', 'Gelb'], skill: 0.6, theme: 'abend' },
  { name: 'Dünenflitzer', colors: ['Creme', 'Petrol'], skill: 0.64, theme: 'tag' },
  { name: 'Frostfüchse', colors: ['Weiß', 'Türkis'], skill: 0.68, theme: 'nacht' },
  { name: 'Nebelkrähen', colors: ['Schwarz', 'Grau'], skill: 0.73, theme: 'nacht' },
  { name: 'Vulkanelf', colors: ['Rot', 'Orange'], skill: 0.78, theme: 'abend' },
  { name: 'Sternenjäger', colors: ['Lila', 'Pink'], skill: 0.82, theme: 'nacht' },
];

/** Kennung für Wappen und Trikot */
export const opponentId = (o: Opponent) => `pokal:${o.name}`;
for (const o of OPPONENTS) addLook(opponentId(o), o.name, o.colors);

export interface Tour {
  /** so viele Gegner sind besiegt; der nächste ist OPPONENTS[beaten] */
  beaten: number;
  colors: [string, string];
  wins: number;
  draws: number;
  losses: number;
  goals: number;
}
export const newTour = (): Tour => ({ beaten: 0, colors: ['Blau', 'Weiß'], wins: 0, draws: 0, losses: 0, goals: 0 });

export const isUnlocked = (t: Tour, i: number) => i <= t.beaten && i < OPPONENTS.length;

/** Ergebnis eintragen. Nur ein Sieg gegen den aktuellen Gegner schaltet den nächsten frei. */
export function applyTourResult(t: Tour, opponent: number, result: 'win' | 'draw' | 'loss', goals: number): Tour {
  return {
    ...t,
    beaten: result === 'win' && opponent === t.beaten ? t.beaten + 1 : t.beaten,
    wins: t.wins + (result === 'win' ? 1 : 0),
    draws: t.draws + (result === 'draw' ? 1 : 0),
    losses: t.losses + (result === 'loss' ? 1 : 0),
    goals: t.goals + goals,
  };
}

/** Gespeicherten Stand prüfen, Unbrauchbares durch Startwerte ersetzen */
export function parseTour(x: unknown): Tour {
  const d = newTour();
  if (!x || typeof x !== 'object') return d;
  const o = x as Partial<Tour>;
  const n = (v: unknown, max = 1e6) => (typeof v === 'number' && v >= 0 ? Math.min(max, Math.floor(v)) : 0);
  const okColors = Array.isArray(o.colors) && o.colors.length === 2 && o.colors.every((c) => typeof c === 'string');
  return { beaten: n(o.beaten, OPPONENTS.length), colors: okColors ? o.colors! : d.colors, wins: n(o.wins), draws: n(o.draws), losses: n(o.losses), goals: n(o.goals) };
}
