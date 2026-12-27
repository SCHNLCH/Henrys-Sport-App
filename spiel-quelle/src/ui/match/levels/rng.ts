// Fester Zufall für alles, was man sieht: derselbe Moment ergibt immer dasselbe Bild.
// Der Spielverlauf selbst bleibt zufällig (SoccerMatch), sonst liefe jede Partie gleich ab.
let a = 1;
export const seed = (n: number) => void (a = n >>> 0);
export function rand(): number {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const state = () => a;
