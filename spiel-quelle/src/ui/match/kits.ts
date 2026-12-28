import type { Jersey } from '../../game/points';
import type { Team } from '../../game/soccer';
import { pickAwayShirt } from '../../game/kitClash';
import { hex, isDark } from '../colors';

export interface Kit {
  shirt: string;
  sleeve: string;
  shorts: string;
  text: string;
  keeper: string;
  sponsor: string;
}

export const SKIN = ['#d49a70', '#c48a5c', '#9c6340', '#69412a', '#dda982'];
/** Die eine Farbe im Spiel: deine Figur und der Passempfänger. Alles andere bleibt neutral. */
export const FOCUS = '#ffbf02';
const KEEPER = ['#c6ff3d', '#ff9d2e'];

function build(colors: string[], shirt: string, sponsor: string, team: Team): Kit {
  const rest = colors.filter((c) => c !== shirt);
  const text = isDark(shirt) ? '#ffffff' : '#111111';
  return { shirt, sleeve: rest[0] ?? shirt, shorts: rest[1] ?? rest[0] ?? shirt, text, keeper: KEEPER[team], sponsor };
}

/** Spielkleidung beider Teams aus den gebauten Trikots */
export function kitsFor(mine: Jersey, theirs: Jersey): { kits: [Kit, Kit]; changed: boolean } {
  const a = (mine.farben?.colors ?? ['Weiß', 'Blau']).map(hex);
  const b = (theirs.farben?.colors ?? ['Schwarz', 'Rot']).map(hex);
  const away = pickAwayShirt(a[0], b);
  return {
    kits: [
      build(a, a[0], mine.trikotsponsor?.value ?? '', 0),
      build(b, away.shirt, theirs.trikotsponsor?.value ?? '', 1),
    ],
    changed: away.changed,
  };
}
