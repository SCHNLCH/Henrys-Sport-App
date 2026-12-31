// Vereinswelt des Spiels: komplett erfunden (siehe tools/build-vereine.py). Echte Vereine, Sponsoren und Ausrüster kommen nicht vor.
import raw from '../data/clubs.json';
import type { Jersey } from './points';
import type { Club, Look } from './types';

export const CLUBS = raw.clubs as Club[];
export const SPONSORS = raw.sponsoren as Record<string, { zeichen: string; stil: number }>;
export const MAKERS = raw.ausruester as Record<string, { zeichen: string }>;
/** Gegend je Ausrüster, für die Merkhilfe im Vereinsbuch */
export const REGIONS = [...new Map(CLUBS.map((c) => [c.gegend, c.ausruester]))].map(([gegend, ausruester]) => ({ gegend, ausruester }));

const LOOKS = new Map<string, Look>(CLUBS.map((c) => [c.id, c]));
/** Gegner der Pokal-Tour tragen auch Wappen und Sponsor; ihre Kennung ist "pokal:Name" */
export function addLook(id: string, name: string, colors: string[]) {
  const p = (raw.pokal as Record<string, Pick<Look, 'muster' | 'schild' | 'zeichen' | 'trikotsponsor' | 'ausruester'>>)[name];
  LOOKS.set(id, { ...p, id, name, kurz: name.slice(0, 3).toUpperCase(), heimFarben: colors });
}
export const lookOf = (id?: string): Look | undefined => (id ? LOOKS.get(id) : undefined);

/** Fertiges Heimtrikot eines Vereins in der Form, die auch Deal und Points bauen */
export function jerseyOf(id: string): Jersey {
  const l = LOOKS.get(id)!;
  const part = <S extends keyof Jersey>(slot: S, value: string, colors?: string[]) => ({ id: `${slot}:${value}`, slot, label: value, value, colors });
  return {
    wappen: part('wappen', id),
    trikotsponsor: part('trikotsponsor', l.trikotsponsor),
    ausruester: part('ausruester', l.ausruester),
    farben: part('farben', l.heimFarben.join('/'), l.heimFarben),
  };
}

/** Kennungen aus Spielständen vor dem Umbau, in der alten Reihenfolge: Jeder alte Verein wird zu genau einem neuen */
const OLD = 'psg fcb rma liv int mci ars bar atm bvb rom scp avl por mun bru bet psv fey lil bod nap rbl vil sha gal fen sla slo vfb las com len sab vik aek'.split(' ');
const MOVED = new Map(OLD.map((id, i) => [id, CLUBS[i].id]));
/** "alt:7" oder "alt" -> neue Kennung; Neues bleibt, wie es ist */
export function newId(id: string): string {
  const [club, no] = id.split(':');
  const to = MOVED.get(club);
  return !to ? id : no === undefined ? to : `${to}:${no}`;
}
