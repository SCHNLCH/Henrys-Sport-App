import { AI_DIFFICULTY, type Difficulty } from './game/config';
import { parseTeam, type Team } from './game/team';
import { parseTour, type Tour } from './game/tour';
import { LIGHTS, WEATHERS, type Light, type Weather } from './game/weather';
import { defaultProfile, parseProfile, type Profile } from './game/profile';

const KEY = 'fussball-deal.profile.v1';
const SETTINGS = 'fussball-deal.settings.v1';
const gameKey = (mode: string) => `fussball-deal.partie.${mode}.v1`;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Speicher nicht verfügbar: gilt nur für diese Sitzung */
  }
};
const parse = <T,>(raw: string | null): T | null => {
  try {
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

export const loadProfile = (): Profile => {
  try {
    return parseProfile(read(KEY));
  } catch {
    return defaultProfile();
  }
};
export const saveProfile = (p: Profile) => write(KEY, p);

const TEAM = 'fussball-deal.team.v1';
export const loadTeam = (): Team => parseTeam(parse(read(TEAM)));
export const saveTeam = (t: Team) => write(TEAM, t);

const TOUR = 'fussball-deal.tour.v1';
export const loadTour = (): Tour => parseTour(parse(read(TOUR)));
export const saveTour = (t: Tour) => write(TOUR, t);

/** Grafik: automatisch anpassen, immer volle Qualität oder sparsam */
export type Quality = 'auto' | 'hoch' | 'sparsam';
export const QUALITIES: { id: Quality; label: string }[] = [
  { id: 'auto', label: 'Automatisch' },
  { id: 'hoch', label: 'Hoch' },
  { id: 'sparsam', label: 'Sparsam' },
];

export interface Settings {
  quality: Quality;
  weather: Weather;
  light: Light;
  sound: boolean;
  difficulty: Difficulty;
}
export function loadSettings(): Settings {
  const s = parse<Partial<Settings>>(read(SETTINGS));
  return {
    quality: QUALITIES.some((q) => q.id === s?.quality) ? s!.quality! : 'auto',
    weather: WEATHERS.some((w) => w.id === s?.weather) ? s!.weather! : 'auto',
    light: LIGHTS.some((l) => l.id === s?.light) ? s!.light! : 'auto',
    sound: s?.sound !== false,
    difficulty: s?.difficulty && ['leicht', 'normal', 'schwer'].includes(s.difficulty) ? s.difficulty : AI_DIFFICULTY,
  };
}
export const saveSettings = (s: Settings) => write(SETTINGS, s);

/** Laufende Partie, damit sie ein Neuladen der Seite übersteht */
export const loadGame = <T,>(mode: string): T | null => parse<T>(read(gameKey(mode)));
export const saveGame = (mode: string, data: unknown) => write(gameKey(mode), data);
