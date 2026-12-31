// Mannschaften fürs Handball: nur Farben, keine echten Vereine (dafür fehlen uns geprüfte Daten).
export interface HandTeam { id: string; name: string; short: string; colors: [string, string] }
const team = (short: string, a: string, b: string): HandTeam => ({ id: short.toLowerCase(), name: `${a}-${b}`, short, colors: [a, b] });
export const HAND_TEAMS: HandTeam[] = [
  team('RWE', 'Rot', 'Weiß'), team('BGE', 'Blau', 'Gelb'), team('GWE', 'Grün', 'Weiß'), team('SGE', 'Schwarz', 'Gelb'),
  team('HWE', 'Hellblau', 'Weiß'), team('OSC', 'Orange', 'Schwarz'), team('LWE', 'Lila', 'Weiß'), team('WRO', 'Weiß', 'Rot'),
];
export const handTeam = (id: string) => HAND_TEAMS.find((t) => t.id === id) ?? HAND_TEAMS[0];

/** Name des Mitspielers im Siebenmeter-Duell */
export const GUEST_MAX = 12;

/** Gewählte Farben und Bilanz eines Spielers */
export interface HandRecord { mine: string; foe: string; wins: number; draws: number; losses: number; goals: number; guest: string }
export const NEW_RECORD: HandRecord = { mine: HAND_TEAMS[0].id, foe: HAND_TEAMS[1].id, wins: 0, draws: 0, losses: 0, goals: 0, guest: '' };
export const addHandResult = (r: HandRecord, score: [number, number]): HandRecord => ({
  ...r, goals: r.goals + score[0],
  wins: r.wins + (score[0] > score[1] ? 1 : 0), draws: r.draws + (score[0] === score[1] ? 1 : 0), losses: r.losses + (score[0] < score[1] ? 1 : 0),
});
export function parseHandRecord(x: unknown): HandRecord {
  const r = (x && typeof x === 'object' ? x : {}) as Partial<Record<keyof HandRecord, unknown>>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  const id = (v: unknown, or: string) => (HAND_TEAMS.some((t) => t.id === v) ? (v as string) : or);
  const mine = id(r.mine, NEW_RECORD.mine);
  const foe = id(r.foe, NEW_RECORD.foe);
  return { mine, foe: foe === mine ? HAND_TEAMS.find((t) => t.id !== mine)!.id : foe, wins: num(r.wins), draws: num(r.draws), losses: num(r.losses), goals: num(r.goals), guest: typeof r.guest === 'string' ? r.guest.slice(0, GUEST_MAX) : '' };
}
