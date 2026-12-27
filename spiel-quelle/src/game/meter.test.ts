import { describe, expect, it } from 'vitest';
import { Meter } from './meter';

const feed = (m: Meter, n: number, ms: number) => {
  for (let i = 0; i < n; i++) m.add(ms);
};

describe('Messanzeige', () => {
  it('zeigt ohne Bilder nichts an und übergeht ungültige Zeiten', () => {
    const m = new Meter();
    m.add(0);
    m.add(NaN);
    expect(m.read()).toBeNull();
  });
  it('rechnet Bilder je Sekunde', () => {
    const m = new Meter();
    feed(m, 300, 20);
    expect(m.read()!.now).toBeCloseTo(50);
    expect(m.read()!.first).toBeCloseTo(50);
    expect(m.read()!.seconds).toBeCloseTo(6);
  });
  it('trennt erste und letzte Minute, damit man Drosseln durch Wärme sieht', () => {
    const m = new Meter();
    feed(m, 6000, 10); // 60 s mit 100 Bildern
    feed(m, 1000, 25); // 25 s: noch keine zweite volle Minute
    expect(m.read()!.last).toBeNull();
    feed(m, 2400, 25);
    expect(m.read()!.first).toBeCloseTo(100, 0);
    expect(m.read()!.last).toBeCloseTo(40, 0);
  });
  it('zählt Hänger und findet das langsamste Prozent', () => {
    const m = new Meter();
    feed(m, 190, 16);
    feed(m, 9, 30);
    m.add(120);
    const r = m.read()!;
    expect(r.hitches).toBe(1);
    expect(r.longest).toBe(120);
    expect(r.slow).toBe(30);
  });
});
