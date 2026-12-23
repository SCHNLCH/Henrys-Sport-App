// Wetter und Tageslicht: reine Funktionen der Spielzeit, damit Wiederholungen und Tests immer gleich aussehen.
import { SOCCER_TIME_LIMIT_S } from './config';
import type { Theme } from './tour';

export type Weather = 'auto' | 'sonne' | 'regen' | 'schnee';
export type Light = 'auto' | Theme;

export const WEATHERS: { id: Weather; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'sonne', label: 'Sonne' },
  { id: 'regen', label: 'Regen' },
  { id: 'schnee', label: 'Schnee' },
];
export const LIGHTS: { id: Light; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'tag', label: 'Tag' },
  { id: 'abend', label: 'Abend' },
  { id: 'nacht', label: 'Nacht' },
];

/** Alles 0..1: was gerade fällt (rain, snow) und wie der Platz ist (wet, cover) */
export interface Conditions {
  rain: number;
  snow: number;
  wet: number;
  cover: number;
}
export const DRY: Conditions = { rain: 0, snow: 0, wet: 0, cover: 0 };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
/** Zufallszahl 0..1 aus dem Startwert der Partie */
const pick = (seed: number, i: number) => Math.abs(Math.sin(seed * 127.1 + i * 311.7) * 43758.5453) % 1;

/** [ANNAHME] So lange dauert ein Wechsel, und so träge folgt der Platz dem Himmel (Sekunden) */
const FADE = 40;
const LAG = 30;

/** Wechselhaft: ein Schauer pro Partie, im Winter als Schnee. Beginn und Dauer hängen vom Startwert ab. */
function shower(seed: number, time: number): number {
  const from = 20 + pick(seed, 1) * 90;
  const until = from + 90 + pick(seed, 2) * 80;
  return smooth((time - from) / FADE) * (1 - smooth((time - until) / FADE));
}

export function conditionsAt(weather: Weather, seed: number, time: number): Conditions {
  if (weather === 'sonne') return DRY;
  if (weather === 'regen') return { rain: 1, snow: 0, wet: 1, cover: 0 };
  if (weather === 'schnee') return { rain: 0, snow: 1, wet: 0.2, cover: smooth(0.55 + time / 240) };
  const winter = pick(seed, 0) < 0.4;
  const now = shower(seed, time);
  // Der Platz wird langsam nass und trocknet langsam: Mittel über die letzten Sekunden
  let ground = 0;
  for (let i = 0; i < 4; i++) ground += shower(seed, time - (i * LAG) / 3) / 4;
  return winter ? { rain: 0, snow: now, wet: ground * 0.2, cover: ground } : { rain: now, snow: 0, wet: ground, cover: 0 };
}

const LEVEL: Record<Theme, number> = { tag: 0, abend: 1, nacht: 2 };
/** Tageslicht: 0 = Tag, 1 = Abend, 2 = Nacht. „Wandert" dunkelt über die Partie langsam ab. */
export function lightAt(light: Light, seed: number, time: number, start?: Theme): number {
  if (light !== 'auto') return LEVEL[light];
  const from = start ? LEVEL[start] : 0.1 + pick(seed, 3) * 0.8;
  return Math.min(2, from + (time / SOCCER_TIME_LIMIT_S) * 1.1);
}

/** Wirkung auf Ball und Spieler. Auf trockenem Platz ist alles 1. */
export function effects(c: Conditions) {
  return {
    /** Rollwiderstand: nass rutscht der Ball weiter, im Schnee bleibt er liegen */
    friction: 1 - 0.38 * c.wet + 0.38 * c.cover,
    bounce: 1 - 0.65 * c.cover,
    /** Halt: wie schnell Spieler beschleunigen, bremsen und drehen */
    grip: 1 - 0.45 * c.wet - 0.4 * c.cover,
    speed: 1 - 0.02 * c.wet - 0.08 * c.cover,
    /** Streuung bei Schüssen */
    spread: 1 + 0.35 * c.wet + 0.2 * c.cover,
    /** Der nasse Ball rutscht dem Torwart eher durch */
    save: 1 - 0.18 * c.wet,
    /** Flache Pässe: Spieler spielen im Schnee fester, aber nicht ganz genug */
    pass: 1 - 0.06 * c.wet + 0.14 * c.cover,
    /** Reichweite der Grätsche */
    slide: 1 + 0.3 * c.wet,
  };
}

export const WEATHER_TIP: Record<Weather, string> = {
  auto: 'Das Wetter ändert sich langsam während der Partie.',
  sonne: 'Trockener Platz: alles normal.',
  regen: 'Nasser Platz: Der Ball wird schnell, Spieler rutschen, Grätschen gehen weiter.',
  schnee: 'Schnee: Der Ball bleibt schneller liegen. Spiel fester und sprinte früher.',
};
