export type Category = 'boot' | 'crest' | 'jersey';
export type Mode = 'deal' | 'points';
export type PlayerIdx = 0 | 1;
export type Outcome = 'win' | 'loss' | 'draw';

/** Aussehen eines Vereins: Muster des Trikots, Wappen, Sponsor, Ausrüster */
export interface Look {
  id: string;
  /** drei Buchstaben für Anzeigetafel und Wappen */
  kurz: string;
  name: string;
  muster: string;
  schild: string;
  /** Name eines Zeichens aus zeichen.json */
  zeichen: string;
  trikotsponsor: string;
  ausruester: string;
  heimFarben: string[];
}
export interface Club extends Look {
  gegend: string;
  auswaertsFarben: string[];
}

export type Result<T> = { ok: true; state: T } | { ok: false; error: string };

export const CATEGORY_LABEL: Record<Category, string> = {
  boot: 'Fußballschuh',
  crest: 'Wappen',
  jersey: 'Trikot',
};
export const MODE_LABEL: Record<Mode, string> = { deal: 'Deal or No Deal', points: 'Points' };
