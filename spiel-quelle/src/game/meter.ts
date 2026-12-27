// Messanzeige: sammelt Bildzeiten einer Partie. Reine Rechnung, ohne Browser.
/** Ab dieser Dauer sieht man ein einzelnes Bild als Hänger [ANNAHME] */
export const HITCH_MS = 50;
const KEEP = 3600; // Bilder der letzten Minute bei 60 je Sekunde

export interface Reading {
  /** Bilder je Sekunde, letzte zwei Sekunden */
  now: number;
  /** Bilder je Sekunde in der ersten Minute */
  first: number;
  /** Bilder je Sekunde in der letzten Minute; null, solange sie sich mit der ersten überschneidet */
  last: number | null;
  /** 99 von 100 Bildern sind höchstens so lang, in ms */
  slow: number;
  hitches: number;
  longest: number;
  seconds: number;
}

export class Meter {
  private times: number[] = [];
  private at = 0;
  private total = 0;
  private count = 0;
  private firstMs = 0;
  private firstCount = 0;
  private hitches = 0;
  private longest = 0;

  add(ms: number) {
    if (!(ms > 0)) return;
    this.times[this.at] = ms;
    this.at = (this.at + 1) % KEEP;
    this.count++;
    if (this.total < 60000) {
      this.firstMs += ms;
      this.firstCount++;
    }
    this.total += ms;
    if (ms > HITCH_MS) this.hitches++;
    this.longest = Math.max(this.longest, ms);
  }

  /** Bilder je Sekunde über die letzten ms Millisekunden */
  private recent(ms: number): number {
    let sum = 0;
    let n = 0;
    while (n < this.times.length && sum < ms) sum += this.times[(this.at - ++n + KEEP) % KEEP];
    return sum ? (n * 1000) / sum : 0;
  }

  read(): Reading | null {
    if (!this.count) return null;
    const sorted = [...this.times].sort((a, b) => a - b);
    return {
      now: this.recent(2000),
      first: (this.firstCount * 1000) / this.firstMs,
      last: this.total >= 120000 ? this.recent(60000) : null,
      slow: sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.99) - 1)],
      hitches: this.hitches,
      longest: this.longest,
      seconds: this.total / 1000,
    };
  }
}
