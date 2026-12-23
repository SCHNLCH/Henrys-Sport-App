export type Category = 'boot' | 'crest' | 'jersey';
export type Mode = 'deal' | 'points';
export type PlayerIdx = 0 | 1;
export type Outcome = 'win' | 'loss' | 'draw';

export interface Club {
  id: string;
  name: string;
  liga: number;
  ausruester: string;
  trikotsponsor: string;
  aermelsponsor: string;
  heimFarben: string[];
  auswaertsFarben: string[];
  auswaertsFarbenHinweis?: string;
}

export type Result<T> = { ok: true; state: T } | { ok: false; error: string };

export const CATEGORY_LABEL: Record<Category, string> = {
  boot: 'Fußballschuh',
  crest: 'Wappen',
  jersey: 'Trikot',
};
export const MODE_LABEL: Record<Mode, string> = { deal: 'Deal or No Deal', points: 'Points' };
