// Eigene Mannschaft: Verein wählen, elf Spieler aufstellen. Besser wird man nur durch die Übungen in training.ts.
import { CLUBS, newId } from './data';

export type Pos = 'TW' | 'AB' | 'MF' | 'ST';
export interface ClPlayer { id: string; name: string; pos: Pos; no: number | null; club: string }
export interface ClClub { id: string; kurz: string; name: string; colors: string[]; players: ClPlayer[] }

// Erfundene Figuren. Echte Kader sind nicht hinterlegt; Namen kann man im Spiel ändern (renamePlayer).
const FIRST = 'Taro Milo Kian Juno Levi Nuri Oskar Rafi Sami Timo Enzo Bela Niko Yaro Ilja Matti Koa Jaro Lio Davin'.split(' ');
const LAST = 'Funkenflug Donnerhall Wirbelwind Pfostenknaller Ballermann Flankengott Tunnelbach Sturmvogel Grasfleck Zackig Kurvinsky Volleybrand Lattenberg Dribbelini Haltefest Abstaubo Querpassow Hackentrick Konterlund'.split(' ');
const SQUAD: Pos[] = ['TW', 'TW', 'AB', 'AB', 'AB', 'AB', 'MF', 'MF', 'MF', 'MF', 'ST', 'ST'];
// Nachgerückte Spieler mit eigenen Nachnamen: die ersten zwölf behalten Name, Training und id
const EXTRA: Pos[] = ['AB', 'MF', 'ST', 'AB', 'MF', 'ST'];
const LAST2 = 'Seitfall Kopfballa Raumdeuter Doppelpassek Eckstoss Torjubel Rasenmeier Freistossi Blitzstart Grätschke Traumtor'.split(' ');

export const CL_CLUBS: ClClub[] = CLUBS.map((c, k) => ({
  id: c.id,
  kurz: c.kurz,
  name: c.name,
  colors: c.heimFarben,
  players: [...SQUAD, ...EXTRA].map((pos, i) => {
    if (i >= SQUAD.length) {
      const m = k * EXTRA.length + i - SQUAD.length;
      return { id: `${c.id}:${i}`, name: `${FIRST[m % FIRST.length]} ${LAST2[m % LAST2.length]}`, pos, no: i + 1, club: c.id };
    }
    const n = k * SQUAD.length + i; // 20 und 19 sind teilerfremd: 380 verschiedene Paare, danach folgt „jr.“
    const name = `${FIRST[n % FIRST.length]} ${LAST[n % LAST.length]}${n >= FIRST.length * LAST.length ? ' jr.' : ''}`;
    return { id: `${c.id}:${i}`, name, pos, no: i + 1, club: c.id };
  }),
}));
const byId = new Map(CL_CLUBS.flatMap((c) => c.players).map((p) => [p.id, p]));
export const playerById = (id: string) => byId.get(id);
export const clubById = (id: string) => CL_CLUBS.find((c) => c.id === id) ?? CL_CLUBS[0];

/** Reihenfolge wie die Aufstellung in soccer.ts */
export const LINEUP: Pos[] = ['TW', 'AB', 'AB', 'AB', 'AB', 'MF', 'MF', 'MF', 'ST', 'ST', 'ST'];
export const POS_LABEL: Record<Pos, string> = { TW: 'Tor', AB: 'Abwehr', MF: 'Mittelfeld', ST: 'Sturm' };

export const SKILLS = ['tempo', 'kondition', 'schuss', 'pass', 'abwehr'] as const;
export type Skill = (typeof SKILLS)[number];
export type Attr = Record<Skill, number>;
/** Im Tor heißt "abwehr" Paraden */
export const skillLabel = (s: Skill, pos: Pos) => (s === 'abwehr' && pos === 'TW' ? 'Paraden' : { tempo: 'Tempo', kondition: 'Kondition', schuss: 'Schuss', pass: 'Geschick', abwehr: 'Abwehr' }[s]);

/** [ANNAHME] Alle Spieler starten gleich: keine erfundenen Noten für echte Menschen */
export const START_VALUE = 50;
export const MAX_VALUE = 99;

export interface Team {
  club: string;
  lineup: string[];
  training: Record<string, Partial<Attr>>;
  /** selbst vergebene Namen */
  names: Record<string, string>;
}

export const defaultLineup = (clubId: string): string[] => {
  const free = [...clubById(clubId).players];
  return LINEUP.map((pos) => {
    const i = Math.max(0, free.findIndex((p) => p.pos === pos));
    return free.splice(i, 1)[0].id;
  });
};
export const newTeam = (club = CL_CLUBS[0].id): Team => ({ club, lineup: defaultLineup(club), training: {}, names: {} });
/** Vereinswechsel stellt neu auf, Training bleibt erhalten */
export const changeClub = (t: Team, club: string): Team => ({ ...t, club, lineup: defaultLineup(club) });

export const valueOf = (t: Team, id: string, s: Skill) => t.training[id]?.[s] ?? START_VALUE;
export const attrOf = (t: Team, id: string): Attr => Object.fromEntries(SKILLS.map((s) => [s, valueOf(t, id, s)])) as Attr;
export const overall = (t: Team, id: string) => Math.round(SKILLS.reduce((a, s) => a + valueOf(t, id, s), 0) / SKILLS.length);

export const MAX_NAME = 24;
export const nameOf = (t: Team, id: string) => t.names[id] ?? byId.get(id)!.name;
/** Leerer Name stellt den ursprünglichen wieder her */
export function renamePlayer(t: Team, id: string, name: string): Team {
  const names = { ...t.names };
  const n = name.trim().slice(0, MAX_NAME);
  if (n) names[id] = n;
  else delete names[id];
  return { ...t, names };
}

export function improve(t: Team, id: string, s: Skill, points: number): Team {
  const v = Math.min(MAX_VALUE, valueOf(t, id, s) + points);
  return { ...t, training: { ...t.training, [id]: { ...t.training[id], [s]: v } } };
}

/** Spieler auf einen Platz stellen. Steht er schon woanders, tauschen beide. */
export function setPlayer(t: Team, slot: number, id: string): Team {
  const lineup = [...t.lineup];
  const old = lineup.indexOf(id);
  if (old >= 0) lineup[old] = lineup[slot];
  lineup[slot] = id;
  return { ...t, lineup };
}

/** Spielstände mit den früheren Vereinskennungen umschreiben: Training, Namen und Aufstellung bleiben erhalten */
function moved(o: Partial<Team>): Partial<Team> {
  const keys = <T>(r?: Record<string, T>) => Object.fromEntries(Object.entries(r ?? {}).map(([id, v]) => [newId(id), v]));
  return {
    club: typeof o.club === 'string' ? newId(o.club) : undefined,
    lineup: Array.isArray(o.lineup) ? o.lineup.map((id) => newId(String(id))) : undefined,
    training: keys(o.training),
    names: keys(o.names),
  };
}

export function parseTeam(x: unknown): Team {
  const o = moved((x ?? {}) as Partial<Team>);
  const club = CL_CLUBS.some((c) => c.id === o.club) ? o.club! : CL_CLUBS[0].id;
  const ok = Array.isArray(o.lineup) && o.lineup.length === LINEUP.length && new Set(o.lineup).size === LINEUP.length
    && o.lineup.every((id, i) => byId.has(id) && (byId.get(id)!.pos === 'TW') === (i === 0));
  const names = Object.fromEntries(Object.entries(o.names ?? {}).filter(([id, n]) => byId.has(id) && typeof n === 'string' && n).map(([id, n]) => [id, n.slice(0, MAX_NAME)]));
  const training: Team['training'] = {};
  for (const [id, a] of Object.entries(o.training ?? {}))
    for (const s of SKILLS) {
      const v = a?.[s];
      if (byId.has(id) && typeof v === 'number' && v >= START_VALUE) training[id] = { ...training[id], [s]: Math.min(MAX_VALUE, v) };
    }
  return { club, lineup: ok ? o.lineup! : defaultLineup(club), training, names };
}

export interface SquadMember { name: string; no: number | null; attr: Attr }
export const squadOf = (t: Team): SquadMember[] => t.lineup.map((id) => ({ name: nameOf(t, id), no: byId.get(id)!.no, attr: attrOf(t, id) }));
