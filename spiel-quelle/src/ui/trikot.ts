// Zeichnung der Trikots als Liste einfacher Formen. Dieselbe Liste malt das kleine Bild (SVG) und den Stoff der Spielfiguren (Canvas).
// Wappen, Sponsoren und Ausrüster sind erfunden. Die Zeichen stammen aus Phosphor Icons (MIT), siehe src/data/ZEICHEN-LIZENZ.txt.
import ICONS from '../data/zeichen.json';
import { MAKERS, SPONSORS } from '../game/data';
import { colorDistance } from '../game/kitClash';
import type { Look } from '../game/types';
import { hex, isDark } from './colors';

/** Fläche: Pfad, verschoben nach x/y und um s vergrößert */
export interface Shape { d: string; fill: string; x?: number; y?: number; s?: number; o?: number }
/** Schrift: y ist die Mitte der Buchstaben */
export interface Word { text: string; x: number; y: number; size: number; fill: string; italic?: boolean; left?: boolean }
export type Part = Shape | Word;

const icon = (name: string, x: number, y: number, size: number, fill: string): Shape => ({ d: (ICONS as Record<string, string>)[name], fill, x: x - size / 2, y: y - size / 2, s: size / 256 });
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`;
const pill = (w: number, h: number) => `M${-w / 2 + h / 2} ${-h / 2}H${w / 2 - h / 2}a${h / 2} ${h / 2} 0 0 1 0 ${h}H${-w / 2 + h / 2}a${h / 2} ${h / 2} 0 0 1 0 ${-h}Z`;
/** Breite eines Worts in Saira Condensed 900, großzügig geschätzt */
export const wide = (s: string, size: number) => s.length * size * 0.5;

/** Muster des Trikots in einem Feld von 100 × 100, Mitte bei x = 50 */
export function pattern(name: string, a: string, b: string, c = b): Shape[] {
  const out: Shape[] = [];
  const add = (d: string, fill = b, o?: number) => out.push({ d, fill, o });
  if (name === 'streifen') for (const x of [-4, 14, 32, 50, 68, 86, 104]) add(box(x - 3.4, 0, 6.8, 100));
  if (name === 'nadel') for (let x = 2; x < 100; x += 8) add(box(x - 0.55, 0, 1.1, 100));
  if (name === 'ringe') for (const [y, h] of [[39.5, 2.5], [61, 8], [76, 8], [91, 9]]) add(box(0, y, 100, h));
  if (name === 'haelften') add(box(50, 0, 50, 100));
  if (name === 'schaerpe') { add('M12 0H36L92 100H68Z'); add('M39 0H42L98 100H95Z', c); }
  if (name === 'winkel') { add('M0 26L50 52L100 26V40L50 66L0 40Z'); add('M0 44L50 70L100 44V48L50 74L0 48Z', c); }
  if (name === 'zacken') for (const [y, o] of [[58, 0.35], [68, 0.6], [78, 1]] as const) add(`M0 ${y + 10}${Array.from({ length: 10 }, (_, i) => `L${i * 10 + 5} ${y}L${i * 10 + 10} ${y + 10}`).join('')}V100H0Z`, b, o);
  if (name === 'verlauf') for (let i = 0; i < 14; i++) add(box(0, 44 + i * 4, 100, 60 - i * 4), b, 0.16);
  if (name === 'punkte') for (let r = 0; r < 9; r++) for (let i = 0; i < 9; i++) { const s = 0.9 + r * 0.34; add(`M${i * 12.5 + (r % 2 ? 6.2 : 0) - s} ${14 + r * 10.5}a${s} ${s} 0 1 0 ${2 * s} 0a${s} ${s} 0 1 0 ${-2 * s} 0Z`); }
  if (name === 'karo') for (let r = 0; r < 8; r++) for (let i = 0; i < 8; i++) if ((r + i) % 2) add(box(i * 12.5, r * 12.5, 12.5, 12.5), b, 0.75);
  return out;
}

const SHIELD: Record<string, string> = {
  rund: 'M50 2a48 48 0 1 0 .01 0Z',
  spitz: 'M50 2C64 8 78 11 92 11C93 56 82 82 50 99C18 82 7 56 8 11C22 11 36 8 50 2Z',
  breit: 'M8 6H92V62C92 82 70 88 50 99C30 88 8 82 8 62Z',
};
const inner = (d: string, fill: string, s: number): Shape => ({ d, fill, x: 50 - 50 * s, y: 50 - 50 * s, s });

/** Wappen in einem Feld von 100 × 100 */
export function crest(l: Look): Part[] {
  const [a, b, c = '#ffffff'] = l.heimFarben.map(hex);
  const on = colorDistance(a, b) > 260 ? b : isDark(a) ? '#ffffff' : '#15171c';
  const d = SHIELD[l.schild] ?? SHIELD.rund;
  const band = l.schild === 'rund';
  return [
    { d, fill: '#ffffff' }, inner(d, on, 0.95), inner(d, a, 0.85),
    icon(l.zeichen, 50, band ? 41 : 43, 50, on),
    ...(band ? [{ d: 'M8.5 63H91.5A48 48 0 0 1 77 85H23A48 48 0 0 1 8.5 63Z', fill: on }] : [{ d: 'M22 15H78V19H22Z', fill: c }]),
    { text: l.kurz, x: 50, y: band ? 74 : 77, size: band ? 23 : 21, fill: band ? (isDark(on) ? '#ffffff' : '#15171c') : on },
  ];
}

const BUSY = ['haelften', 'streifen', 'karo', 'winkel', 'schaerpe'];
/** Sponsor um den Nullpunkt, höchstens w breit. Drei Arten: Zeichen darüber, Schild, Zeichen daneben */
export function sponsor(name: string, w: number, ink: string, paper: string, muster = ''): Part[] {
  const { zeichen, stil: own } = SPONSORS[name] ?? { zeichen: '', stil: 0 };
  // auf unruhigen Mustern steht der Name immer auf einem Schild
  const stil = BUSY.includes(muster) ? 1 : own;
  if (!zeichen) return [{ text: name, x: 0, y: 0, size: Math.min(w * 0.2, w / name.length / 0.5), fill: ink, italic: true }];
  if (stil === 1) {
    const size = Math.min(w * 0.17, (w * 0.7) / name.length / 0.5);
    const h = size * 1.75;
    return [{ d: pill(w, h), fill: ink }, icon(zeichen, -w / 2 + h * 0.62, 0, size * 1.3, paper), { text: name, x: h * 0.38, y: size * 0.04, size, fill: paper }];
  }
  if (stil === 2) {
    const size = Math.min(w * 0.19, (w * 0.78) / name.length / 0.5);
    const all = wide(name, size) + size * 1.5;
    return [icon(zeichen, -all / 2 + size * 0.65, 0, size * 1.5, ink), { text: name, x: -all / 2 + size * 1.5, y: size * 0.04, size, fill: ink, left: true }];
  }
  const size = Math.min(w * 0.19, w / name.length / 0.5);
  return [icon(zeichen, 0, -size * 0.85, size * 1.5, ink), { text: name, x: 0, y: size * 0.45, size, fill: ink, italic: true }];
}

/** Zeichen des Ausrüsters mit Schriftzug, um den Nullpunkt */
export const maker = (name: string, w: number, ink: string): Part[] => {
  const m = MAKERS[name];
  const size = w / Math.max(6, name.length) / 0.46;
  return [...(m ? [icon(m.zeichen, 0, -w * 0.3, w * 0.62, ink)] : []), { text: name, x: 0, y: m ? w * 0.17 : 0, size, fill: ink }];
};

const paths = new Map<string, Path2D>();
/** Formen auf eine Zeichenfläche malen, Nullpunkt bei x/y */
export function paintParts(g: CanvasRenderingContext2D, list: Part[], x: number, y: number, s = 1) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  for (const p of list) {
    g.fillStyle = p.fill;
    if ('text' in p) {
      g.font = `${p.italic ? 'italic ' : ''}900 ${p.size}px 'Saira Condensed', 'Arial Narrow', sans-serif`;
      g.textAlign = p.left ? 'left' : 'center';
      g.textBaseline = 'middle';
      g.fillText(p.text, p.x, p.y);
      continue;
    }
    let path = paths.get(p.d);
    if (!path) paths.set(p.d, (path = new Path2D(p.d)));
    g.save();
    g.globalAlpha = p.o ?? 1;
    g.translate(p.x ?? 0, p.y ?? 0);
    if (p.s) g.scale(p.s, p.s);
    g.fill(path);
    g.restore();
  }
  g.restore();
}
