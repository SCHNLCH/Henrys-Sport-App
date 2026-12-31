import type { Jersey } from '../../game/points';
import type { Team } from '../../game/soccer';
import { lookOf } from '../../game/data';
import type { Look } from '../../game/types';
import { colorDistance, MIN_KIT_DISTANCE, pickAwayShirt } from '../../game/kitClash';
import { hex, isDark } from '../colors';

export interface Kit {
  shirt: string;
  sleeve: string;
  shorts: string;
  text: string;
  keeper: string;
  sponsor: string;
  /** Zubehör fürs genaue Bild: Wappen und Muster, Ausrüster; fehlt beim Schiedsrichter */
  look?: Look;
  muster?: string;
  maker?: string;
}

export const SKIN = ['#d49a70', '#c48a5c', '#9c6340', '#69412a', '#dda982'];
/** Die eine Farbe im Spiel: deine Figur und der Passempfänger. Alles andere bleibt neutral. */
export const FOCUS = '#ffbf02';
const KEEPER = ['#c6ff3d', '#ff9d2e'];

function build(colors: string[], shirt: string, j: Jersey, team: Team, other?: string): Kit {
  const look = lookOf(j.wappen?.value);
  const rest = colors.filter((c) => c !== shirt);
  const text = isDark(shirt) ? '#ffffff' : '#111111';
  const sleeve = rest[0] ?? shirt;
  // Das Muster darf nicht aussehen wie das Trikot der anderen
  const muster = look && (!other || colorDistance(sleeve, other) >= MIN_KIT_DISTANCE) ? look.muster : '';
  return { shirt, sleeve, shorts: rest[1] ?? rest[0] ?? shirt, text, keeper: KEEPER[team], sponsor: j.trikotsponsor?.value ?? '', look, muster, maker: j.ausruester?.value };
}

/** Spielkleidung beider Teams aus den gebauten Trikots */
export function kitsFor(mine: Jersey, theirs: Jersey): { kits: [Kit, Kit]; changed: boolean } {
  const a = (mine.farben?.colors ?? ['Weiß', 'Blau']).map(hex);
  const b = (theirs.farben?.colors ?? ['Schwarz', 'Rot']).map(hex);
  const away = pickAwayShirt(a[0], b);
  return {
    kits: [
      build(a, a[0], mine, 0),
      build(b, away.shirt, theirs, 1, a[0]),
    ],
    changed: away.changed,
  };
}
