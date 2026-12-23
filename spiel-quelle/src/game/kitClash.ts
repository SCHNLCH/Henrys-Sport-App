// Trikotfarben für das Finale: Spielen beide Teams in ähnlichen Farben, zieht die KI ein Ausweichtrikot an.
type Rgb = [number, number, number];
const rgb = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Farbabstand, ans Auge angepasst ("redmean"): 0 = gleich, ca. 765 = Schwarz gegen Weiß */
export function colorDistance(a: string, b: string): number {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const m = (r1 + r2) / 2;
  return Math.sqrt((2 + m / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - m) / 256) * (b1 - b2) ** 2);
}

/** [ANNAHME] Ab diesem Abstand sind zwei Trikots auf dem Handy gut zu unterscheiden */
export const MIN_KIT_DISTANCE = 230;

/** Hemdfarbe des Gegners: erst seine eigenen Farben, sonst Weiß oder Schwarz */
export function pickAwayShirt(mine: string, theirColors: string[]): { shirt: string; changed: boolean } {
  const options = [...theirColors, '#ffffff', '#1c1c1c'];
  const i = options.findIndex((c) => colorDistance(mine, c) >= MIN_KIT_DISTANCE);
  return { shirt: options[i], changed: i > 0 };
}
