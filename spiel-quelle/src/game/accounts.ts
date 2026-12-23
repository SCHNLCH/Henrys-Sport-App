// Bis zu fünf Spieler teilen sich ein Handy. Jeder hat einen festen Platz (slot) und eine PIN.
// Alles bleibt auf dem Gerät: Die PIN hält Geschwister ab, aber niemanden, der sich mit Browser-Speicher auskennt.
export const MAX_ACCOUNTS = 5;
export const PIN_LENGTH = 4;
/** [ANNAHME] Nach so vielen falschen PINs kommt eine Pause, die sich jedes Mal verdoppelt */
export const PIN_TRIES = 5;
const PAUSE_MS = 30_000;
const PAUSE_MAX_MS = 5 * 60_000;

export interface PinHash { salt: string; hash: string }
export interface Account {
  slot: number;
  /** null: noch keine PIN, der Spieler legt sie beim nächsten Anmelden fest */
  pin: PinHash | null;
  fails: number;
  /** gesperrt bis (Zeitstempel in ms) */
  until: number;
}
/** Platz 1 ist der Kapitän: Er darf PINs zurücksetzen und Spieler entfernen */
export const CAPTAIN = 1;

const fresh = (slot: number, pin: PinHash | null = null): Account => ({ slot, pin, fails: 0, until: 0 });
export const newAccounts = (): Account[] => [fresh(CAPTAIN)];

const patch = (list: Account[], slot: number, x: Partial<Account>) => list.map((a) => (a.slot === slot ? { ...a, ...x } : a));
export const accountOf = (list: Account[], slot: number) => list.find((a) => a.slot === slot);

export const freeSlot = (list: Account[]): number | null => {
  for (let s = 1; s <= MAX_ACCOUNTS; s++) if (!accountOf(list, s)) return s;
  return null;
};
/** Mitspieler gibt es erst, wenn der Kapitän eine PIN hat: sonst könnte jeder in seinem Namen alles löschen */
export const canAdd = (list: Account[]) => !!accountOf(list, CAPTAIN)?.pin && freeSlot(list) !== null;

export function addAccount(list: Account[], pin: PinHash): { list: Account[]; slot: number } | null {
  const slot = freeSlot(list);
  if (!canAdd(list) || slot === null) return null;
  return { list: [...list, fresh(slot, pin)].sort((a, b) => a.slot - b.slot), slot };
}
export const removeAccount = (list: Account[], slot: number) => (slot === CAPTAIN ? list : list.filter((a) => a.slot !== slot));
export const setPin = (list: Account[], slot: number, pin: PinHash) => patch(list, slot, { pin, fails: 0, until: 0 });
export const resetPin = (list: Account[], slot: number) => (slot === CAPTAIN ? list : patch(list, slot, { pin: null, fails: 0, until: 0 }));

export const lockedFor = (a: Account, now: number) => Math.max(0, Math.ceil((a.until - now) / 1000));
export const pinOk = (list: Account[], slot: number) => patch(list, slot, { fails: 0, until: 0 });
export function pinWrong(list: Account[], slot: number, now: number): Account[] {
  const fails = (accountOf(list, slot)?.fails ?? 0) + 1;
  const over = fails - PIN_TRIES;
  return patch(list, slot, { fails, until: over >= 0 ? now + Math.min(PAUSE_MAX_MS, PAUSE_MS * 2 ** Math.min(over, 10)) : 0 });
}

/** Allein ohne PIN geht es direkt ins Spiel */
export const autoSlot = (list: Account[]): number | null => (list.length === 1 && !list[0].pin ? list[0].slot : null);

export function parseAccounts(x: unknown, now: number): Account[] {
  if (!Array.isArray(x)) return newAccounts();
  const list: Account[] = [];
  for (const o of x as Partial<Account>[]) {
    if (!o || !Number.isInteger(o.slot) || o.slot! < 1 || o.slot! > MAX_ACCOUNTS || accountOf(list, o.slot!)) continue;
    const pin = o.pin && typeof o.pin.salt === 'string' && typeof o.pin.hash === 'string' ? { salt: o.pin.salt, hash: o.pin.hash } : null;
    const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 0);
    // Verstellte Uhr: nie länger sperren als die längste Pause
    list.push({ slot: o.slot!, pin, fails: num(o.fails), until: Math.min(num(o.until), now + PAUSE_MAX_MS) });
  }
  if (!accountOf(list, CAPTAIN)) list.push(fresh(CAPTAIN));
  return list.sort((a, b) => a.slot - b.slot);
}

// ---------- Duelle: gegen die Mannschaft eines anderen Profils, gesteuert vom Computer ----------
export interface Duel { wins: number; draws: number; losses: number }
export type Duels = Record<number, Duel>;
export const NO_DUEL: Duel = { wins: 0, draws: 0, losses: 0 };
/** Zählt nur beim Spieler, der selbst gespielt hat */
export function applyDuel(d: Duels, foe: number, result: 'win' | 'draw' | 'loss'): Duels {
  const key = { win: 'wins', draw: 'draws', loss: 'losses' }[result] as keyof Duel;
  const old = d[foe] ?? NO_DUEL;
  return { ...d, [foe]: { ...old, [key]: old[key] + 1 } };
}
export function parseDuels(x: unknown): Duels {
  const out: Duels = {};
  if (!x || typeof x !== 'object') return out;
  const n = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0);
  for (let s = 1; s <= MAX_ACCOUNTS; s++) {
    const o = (x as Record<number, Partial<Duel> | undefined>)[s];
    if (o && typeof o === 'object') out[s] = { wins: n(o.wins), draws: n(o.draws), losses: n(o.losses) };
  }
  return out;
}
