import { CANDIDATES_PER_SLOT, COMBO_POINTS } from './config';
import { pick, shuffle, type Rng } from './rng';
import type { Club } from './types';

export type SlotId = 'wappen' | 'trikotsponsor' | 'ausruester' | 'farben' | 'trikotart';
export type JerseyKind = 'heim' | 'auswaerts';

export const SLOT_ORDER: SlotId[] = ['wappen', 'trikotsponsor', 'ausruester', 'farben', 'trikotart'];
export const SLOT_LABEL: Record<SlotId, string> = {
  wappen: 'Wappen (Verein)',
  trikotsponsor: 'Trikotsponsor',
  ausruester: 'Ausrüster',
  farben: 'Farben',
  trikotart: 'Trikotart',
};

export interface Candidate {
  id: string;
  slot: SlotId;
  label: string;
  /** wappen: clubId, trikotsponsor/ausruester: Name, trikotart: heim|auswaerts, farben: Farben mit "/" */
  value: string;
  colors?: string[];
}

export interface SlotAuction {
  slot: SlotId;
  candidates: Candidate[];
}

export type Jersey = Partial<Record<SlotId, Candidate>>;

const colorKey = (colors: string[]) => [...colors].sort().join('/');

/**
 * Zieht die Kandidaten für alle Slots aus clubs.json.
 * Pro Slot ist mindestens ein Kandidat echt für einen der gezogenen Vereine.
 */
export function generateSlots(clubs: Club[], rng: Rng, perSlot = CANDIDATES_PER_SLOT): SlotAuction[] {
  const crestClubs = shuffle(clubs, rng).slice(0, perSlot);

  const withReal = (real: string, all: string[]): string[] => {
    const others = shuffle(
      [...new Set(all)].filter((v) => v !== real),
      rng,
    ).slice(0, perSlot - 1);
    return shuffle([real, ...others], rng);
  };

  const sponsors = withReal(
    pick(crestClubs, rng).trikotsponsor,
    clubs.map((c) => c.trikotsponsor),
  );
  const brands = withReal(
    pick(crestClubs, rng).ausruester,
    clubs.map((c) => c.ausruester),
  );

  // Farben: eine echte Heim-Kombi, eine echte Auswärts-Kombi, Rest zufällig
  const allColorSets = new Map<string, string[]>();
  for (const c of clubs) {
    allColorSets.set(colorKey(c.heimFarben), c.heimFarben);
    allColorSets.set(colorKey(c.auswaertsFarben), c.auswaertsFarben);
  }
  const colorPicks: string[][] = [];
  const addColors = (cs: string[]) => {
    if (colorPicks.length < perSlot && !colorPicks.some((x) => colorKey(x) === colorKey(cs))) colorPicks.push(cs);
  };
  addColors(pick(crestClubs, rng).heimFarben);
  addColors(pick(crestClubs, rng).auswaertsFarben);
  for (const cs of shuffle([...allColorSets.values()], rng)) addColors(cs);

  return [
    {
      slot: 'wappen',
      candidates: crestClubs.map((c) => ({ id: `wappen:${c.id}`, slot: 'wappen', label: c.name, value: c.id })),
    },
    {
      slot: 'trikotsponsor',
      candidates: sponsors.map((v) => ({ id: `trikotsponsor:${v}`, slot: 'trikotsponsor', label: v, value: v })),
    },
    {
      slot: 'ausruester',
      candidates: brands.map((v) => ({ id: `ausruester:${v}`, slot: 'ausruester', label: v, value: v })),
    },
    {
      slot: 'farben',
      candidates: shuffle(colorPicks, rng).map((cs) => ({
        id: `farben:${cs.join('/')}`,
        slot: 'farben',
        label: cs.join('/'),
        value: cs.join('/'),
        colors: cs,
      })),
    },
    {
      slot: 'trikotart',
      candidates: [
        { id: 'trikotart:heim', slot: 'trikotart', label: 'Heimtrikot', value: 'heim' },
        { id: 'trikotart:auswaerts', slot: 'trikotart', label: 'Auswärtstrikot', value: 'auswaerts' },
      ],
    },
  ];
}

export interface ScoreLine {
  slot: 'trikotsponsor' | 'ausruester' | 'farben';
  label: string;
  ok: boolean;
  points: number;
}
export interface JerseyScore {
  club?: Club;
  kind: JerseyKind;
  lines: ScoreLine[];
  total: number;
}

/** Farben sind echt, wenn alle gewählten Farben in der Farbliste des Vereins stehen (Reihenfolge egal) */
export const colorsMatch = (chosen: string[], clubColors: string[]): boolean =>
  chosen.length > 0 && chosen.every((c) => clubColors.includes(c));

/** Wertung (SPEC 7.3): jede echte Kombi mit dem Wappen-Verein bringt Heim 2 / Auswärts 1 Punkt */
export function scoreJersey(j: Jersey, clubs: Club[]): JerseyScore {
  const kind: JerseyKind = j.trikotart?.value === 'auswaerts' ? 'auswaerts' : 'heim';
  const club = j.wappen ? clubs.find((c) => c.id === j.wappen!.value) : undefined;
  const per = COMBO_POINTS[kind];
  const sponsorOk = !!club && !!j.trikotsponsor && club.trikotsponsor === j.trikotsponsor.value;
  const brandOk = !!club && !!j.ausruester && club.ausruester === j.ausruester.value;
  const colorsOk =
    !!club &&
    !!j.farben?.colors &&
    colorsMatch(j.farben.colors, kind === 'heim' ? club.heimFarben : club.auswaertsFarben);
  const lines: ScoreLine[] = [
    { slot: 'trikotsponsor', label: 'Wappen + Trikotsponsor', ok: sponsorOk, points: sponsorOk ? per : 0 },
    { slot: 'ausruester', label: 'Wappen + Ausrüster', ok: brandOk, points: brandOk ? per : 0 },
    {
      slot: 'farben',
      label: `Wappen + ${kind === 'heim' ? 'Heimfarben' : 'Auswärtsfarben'}`,
      ok: colorsOk,
      points: colorsOk ? per : 0,
    },
  ];
  return { club, kind, lines, total: lines.reduce((a, l) => a + l.points, 0) };
}

/** Passt ein Kandidat zum Verein? (für die KI) */
export function candidateMatchesClub(c: Candidate, club: Club, kind?: JerseyKind): boolean {
  switch (c.slot) {
    case 'trikotsponsor':
      return club.trikotsponsor === c.value;
    case 'ausruester':
      return club.ausruester === c.value;
    case 'farben':
      if (!c.colors) return false;
      if (kind === 'heim') return colorsMatch(c.colors, club.heimFarben);
      if (kind === 'auswaerts') return colorsMatch(c.colors, club.auswaertsFarben);
      return colorsMatch(c.colors, club.heimFarben) || colorsMatch(c.colors, club.auswaertsFarben);
    default:
      return false;
  }
}
