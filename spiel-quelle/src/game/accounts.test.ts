import { describe, expect, it } from 'vitest';
import { accountOf, addAccount, applyDuel, autoSlot, canAdd, lockedFor, MAX_ACCOUNTS, newAccounts, parseAccounts, parseDuels, pinOk, PIN_TRIES, pinWrong, removeAccount, resetPin, setPin } from './accounts';
import { checkPin, hashPin } from '../pin';

const P = { salt: 's', hash: 'h' };
const full = () => {
  let l = setPin(newAccounts(), 1, P);
  while (canAdd(l)) l = addAccount(l, P)!.list;
  return l;
};

describe('Profile auf einem Handy', () => {
  it('allein ohne PIN direkt ins Spiel, Mitspieler erst mit Kapitäns-PIN', () => {
    expect(autoSlot(newAccounts())).toBe(1);
    expect(addAccount(newAccounts(), P)).toBeNull();
    expect(autoSlot(setPin(newAccounts(), 1, P))).toBeNull();
  });
  it('höchstens fünf, freier Platz wird wieder vergeben', () => {
    const l = full();
    expect(l).toHaveLength(MAX_ACCOUNTS);
    expect(addAccount(l, P)).toBeNull();
    expect(addAccount(removeAccount(l, 3), P)!.slot).toBe(3);
  });
  it('Kapitän bleibt, seine PIN lässt sich nicht zurücksetzen', () => {
    const l = full();
    expect(removeAccount(l, 1)).toHaveLength(5);
    expect(accountOf(resetPin(l, 1), 1)!.pin).toEqual(P);
    expect(accountOf(resetPin(l, 2), 2)!.pin).toBeNull();
  });
  it('Pause nach fünf falschen PINs, verdoppelt sich, richtige PIN löscht sie', () => {
    let l = full();
    for (let i = 1; i < PIN_TRIES; i++) l = pinWrong(l, 2, 0);
    expect(lockedFor(accountOf(l, 2)!, 0)).toBe(0);
    l = pinWrong(l, 2, 0);
    expect(lockedFor(accountOf(l, 2)!, 0)).toBe(30);
    l = pinWrong(l, 2, 0);
    expect(lockedFor(accountOf(l, 2)!, 0)).toBe(60);
    for (let i = 0; i < 50; i++) l = pinWrong(l, 2, 0);
    expect(lockedFor(accountOf(l, 2)!, 0)).toBe(300);
    expect(accountOf(l, 3)!.until).toBe(0);
    expect(accountOf(pinOk(l, 2), 2)!.fails).toBe(0);
  });
  it('gespeicherte Liste robust lesen', () => {
    expect(parseAccounts(null, 0)).toEqual(newAccounts());
    expect(parseAccounts([{ slot: 9 }, { slot: 2, pin: P }, { slot: 2 }, null], 0).map((a) => a.slot)).toEqual([1, 2]);
    expect(lockedFor(parseAccounts([{ slot: 1, until: 1e15 }], 0)[0], 0)).toBe(300);
    expect(parseAccounts(JSON.parse(JSON.stringify(full())), 0)).toEqual(full());
  });
  it('PIN wird nur als Prüfwert gespeichert', async () => {
    const h = await hashPin('4711');
    expect(JSON.stringify(h)).not.toContain('4711');
    expect(await checkPin('4711', h)).toBe(true);
    expect(await checkPin('4712', h)).toBe(false);
    expect((await hashPin('4711')).hash).not.toBe(h.hash);
  });
});

describe('Duelle', () => {
  it('zählt pro Gegner', () => {
    const d = applyDuel(applyDuel(applyDuel({}, 2, 'win'), 2, 'loss'), 3, 'draw');
    expect(d).toEqual({ 2: { wins: 1, draws: 0, losses: 1 }, 3: { wins: 0, draws: 1, losses: 0 } });
    expect(parseDuels(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(parseDuels({ 7: { wins: 1 }, 2: 'x' })).toEqual({});
  });
});
