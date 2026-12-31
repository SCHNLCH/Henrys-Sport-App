import { normalize } from './normalize';
import type { Mode } from './types';

export type Command =
  | { type: 'case'; number: number }
  | { type: 'bid'; amount: number }
  | { type: 'pass' }
  | { type: 'deal' }
  | { type: 'nodeal' }
  | { type: 'unknown'; raw: string };

const NUM_WORDS: Record<string, number> = {
  eins: 1, ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4, funf: 5, sechs: 6,
  sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwolf: 12,
};
const NUM = `(\\d+|${Object.keys(NUM_WORDS).join('|')})`;
const toNum = (s: string): number => (/^\d+$/.test(s) ? parseInt(s, 10) : NUM_WORDS[s]);

/** Wandelt Chat-Eingaben in Spielbefehle um. Im Modus Deal ist eine Zahl ein Koffer, in Points ein Gebot. */
export function parseCommand(input: string, mode: Mode): Command {
  const raw = input.trim();
  const n = normalize(raw);
  if (!n) return { type: 'unknown', raw };

  if (/^(no deal|nodeal|kein deal|nein|no|tauschen|tausch|ich tausche)$/.test(n)) return { type: 'nodeal' };
  if (/^(deal|ja|ja deal|nehme ich|nehmen|ich nehme|annehmen)$/.test(n)) return { type: 'deal' };

  if (/\b(kannst du( gerne| gern)? haben|ich passe|passe|pass|nimm du|nimm es|kein gebot)\b/.test(n)) {
    return { type: 'pass' };
  }

  const c = n.match(new RegExp(`\\bkoffer\\s*(?:nr\\s*|nummer\\s*)?${NUM}\\b`));
  if (c) return { type: 'case', number: toNum(c[1]) };

  const numOnly = n.match(
    new RegExp(`^(?:ich\\s+)?(?:biete|nehme|mochte|will|gebot)?\\s*${NUM}\\s*(?:euro|eur|e|punkte)?$`),
  );
  if (numOnly) {
    const value = toNum(numOnly[1]);
    return mode === 'deal' ? { type: 'case', number: value } : { type: 'bid', amount: value };
  }

  return { type: 'unknown', raw };
}
