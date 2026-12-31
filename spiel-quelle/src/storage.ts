import { AI_DIFFICULTY, type Difficulty } from './game/config';
import { parseTeam, type Team } from './game/team';
import { parseTour, type Tour } from './game/tour';
import { LIGHTS, WEATHERS, type Light, type Weather } from './game/weather';
import { parseAccounts, parseDuels, type Account, type Duels } from './game/accounts';
import { parseHandRecord, type HandRecord } from './game/handTeams';
import { defaultProfile, parseProfile, type Profile } from './game/profile';

const SETTINGS = 'fussball-deal.settings.v1';

/** Angemeldeter Spieler. Platz 1 nutzt die Schlüssel von früher, so bleibt der alte Spielstand erhalten. */
let active = 1;
export const activate = (slot: number) => void (active = slot);
const own = (name: string, slot = active) => `fussball-deal.${slot === 1 ? '' : `spieler${slot}.`}${name}.v1`;
const OWN = ['profile', 'team', 'tour', 'duelle', 'partie.deal', 'partie.points', 'partie2.deal', 'partie2.points', 'handball'];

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

export const loadProfile = (slot?: number): Profile => {
  try {
    return parseProfile(read(own('profile', slot)));
  } catch {
    return defaultProfile();
  }
};
export const saveProfile = (p: Profile, slot?: number) => write(own('profile', slot), p);

export const loadTeam = (slot?: number): Team => parseTeam(parse(read(own('team', slot))));
export const saveTeam = (t: Team, slot?: number) => write(own('team', slot), t);

export const loadTour = (): Tour => parseTour(parse(read(own('tour'))));
export const saveTour = (t: Tour) => write(own('tour'), t);

export const loadDuels = (slot?: number): Duels => parseDuels(parse(read(own('duelle', slot))));
export const saveDuels = (d: Duels, slot?: number) => write(own('duelle', slot), d);

export const loadHandball = (): HandRecord => parseHandRecord(parse(read(own('handball'))));
export const saveHandball = (r: HandRecord) => write(own('handball'), r);

const ACCOUNTS = 'fussball-deal.accounts.v1';
export const loadAccounts = (): Account[] => parseAccounts(parse(read(ACCOUNTS)), Date.now());
export const saveAccounts = (list: Account[]) => write(ACCOUNTS, list);

/** Spielstand eines Platzes löschen, auch die Duelle der anderen gegen ihn */
export function wipe(slot: number, others: Account[]) {
  for (const name of OWN) write(own(name, slot), null);
  for (const a of others) {
    const d = loadDuels(a.slot);
    if (!d[slot]) continue;
    delete d[slot];
    saveDuels(d, a.slot);
  }
}

/** Angemeldet bleibt man, bis die App geschlossen wird: Ein Neuladen wirft niemanden raus. */
const SESSION = 'fussball-deal.angemeldet';
export const loadSession = (): number => {
  try {
    return Number(sessionStorage.getItem(SESSION));
  } catch {
    return 0;
  }
};
export const saveSession = (slot: number | null) => {
  try {
    if (slot === null) sessionStorage.removeItem(SESSION);
    else sessionStorage.setItem(SESSION, String(slot));
  } catch {
    /* dann gilt die Anmeldung nur bis zum Neuladen */
  }
};

/** Grafik: automatisch anpassen, immer volle Qualität oder sparsam */
export type Quality = 'auto' | 'hoch' | 'sparsam';
export const QUALITIES: { id: Quality; label: string }[] = [
  { id: 'auto', label: 'Automatisch' },
  { id: 'hoch', label: 'Hoch' },
  { id: 'sparsam', label: 'Sparsam' },
];

/** Grafikstufe 0 bis 7. ?level=5 in der Adresse geht vor, dann die selbst gewählte, sonst die beste, die dieses Gerät flüssig schafft. */
const LEVEL = 'fussball-deal.level.v1';
const AUTO = 'fussball-deal.level.auto.v1';
export const TOP_LEVEL = 7;
export const MAX_LEVEL = 7;
export const loadLevel = (low = false): number => {
  const v = new URLSearchParams(location.search).get('level') ?? read(LEVEL) ?? (low ? '0' : (read(AUTO) ?? String(TOP_LEVEL)));
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, MAX_LEVEL) : 0;
};
/** true, wenn jemand die Stufe selbst festgelegt hat: Dann ändert das Spiel sie nicht */
export const levelChosen = () => new URLSearchParams(location.search).has('level') || read(LEVEL) !== null;
/** Vom Spiel gefunden: So weit musste es auf diesem Gerät herunter */
export const saveAutoLevel = (n: number) => {
  write(AUTO, n);
  window.dispatchEvent(new Event('grafikstufe'));
};
export const saveLevel = (n: number) => {
  write(LEVEL, n);
  window.dispatchEvent(new Event('grafikstufe'));
};

/** Messanzeige in der Partie: zeigt Bilder je Sekunde zum Abfotografieren */
const METER = 'fussball-deal.messen.v1';
/** Kleine Karte in der Partie: an, solange sie niemand ausschaltet */
const MAP = 'fussball-deal.karte.v1';
export const loadMap = (): boolean => read(MAP) !== 'false';
export const saveMap = (on: boolean) => {
  write(MAP, on);
  window.dispatchEvent(new Event('grafikstufe'));
};
export const loadMeter = (): boolean => read(METER) === 'true';
export const saveMeter = (on: boolean) => {
  write(METER, on);
  window.dispatchEvent(new Event('grafikstufe'));
};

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
export const loadGame = <T,>(mode: string): T | null => parse<T>(read(own(`partie2.${mode}`)));
export const saveGame = (mode: string, data: unknown) => write(own(`partie2.${mode}`), data);
