import { describe, expect, it } from 'vitest';
import { CLUBS } from './data';
import { candidateMatchesClub, generateSlots, scoreJersey, type Candidate, type Jersey } from './points';
import { seededRng } from './rng';

const c = (slot: Candidate['slot'], value: string, colors?: string[]): Candidate => ({
  id: `${slot}:${value}`,
  slot,
  label: value,
  value,
  colors,
});
const jersey = (club: string, sponsor: string, brand: string, colors: string[], kind: 'heim' | 'auswaerts'): Jersey => ({
  wappen: c('wappen', club),
  trikotsponsor: c('trikotsponsor', sponsor),
  ausruester: c('ausruester', brand),
  farben: c('farben', colors.join('/'), colors),
  trikotart: c('trikotart', kind),
});

describe('Points-Wertung', () => {
  it('Krabbenhafen + Schlickburger + Plitschonk + Koralle/Marine + Heim = 6', () => {
    expect(scoreJersey(jersey('krb', 'Schlickburger', 'Plitschonk', ['Koralle', 'Marine'], 'heim'), CLUBS).total).toBe(6);
  });
  it('Farben: Reihenfolge egal', () => {
    expect(scoreJersey(jersey('krb', 'Schlickburger', 'Plitschonk', ['Marine', 'Koralle'], 'heim'), CLUBS).total).toBe(6);
  });
  it('gleiche Kombi als Auswärtstrikot mit Auswärtsfarben = 3', () => {
    expect(scoreJersey(jersey('krb', 'Schlickburger', 'Plitschonk', ['Creme', 'Koralle'], 'auswaerts'), CLUBS).total).toBe(3);
  });
  it('Heimfarben auf Auswärtstrikot zählen nicht', () => {
    const s = scoreJersey(jersey('krb', 'Schlickburger', 'Plitschonk', ['Koralle', 'Marine'], 'auswaerts'), CLUBS);
    expect(s.total).toBe(2);
    expect(s.lines.find((l) => l.slot === 'farben')!.ok).toBe(false);
  });
  it('Teilmenge der Farben zählt (Nordlichter Marine/Lila/Limette -> Lila/Limette)', () => {
    expect(scoreJersey(jersey('nor', 'Schnarchsocko', 'Plitschonk', ['Lila', 'Limette'], 'heim'), CLUBS).total).toBe(4);
  });
  it('falsche Kombis = 0', () => {
    expect(scoreJersey(jersey('ank', 'Schlickburger', 'Wurzopp', ['Rot', 'Weiß'], 'heim'), CLUBS).total).toBe(0);
  });
  it('Ankerbucht Heim: Knotenknurps + Plitschonk + Marine/Türkis = 6, mit fremder Farbe 4', () => {
    expect(scoreJersey(jersey('ank', 'Knotenknurps', 'Plitschonk', ['Marine', 'Türkis'], 'heim'), CLUBS).total).toBe(6);
    expect(scoreJersey(jersey('ank', 'Knotenknurps', 'Plitschonk', ['Marine', 'Blau'], 'heim'), CLUBS).total).toBe(4);
  });
  it('Glutnest auswärts: Türkis/Schwarz zählt', () => {
    expect(candidateMatchesClub(c('farben', 'x', ['Türkis', 'Schwarz']), CLUBS.find((x) => x.id === 'glu')!, 'auswaerts')).toBe(true);
  });
});

describe('Kandidaten', () => {
  it('jeder Slot hat mindestens einen echten Kandidaten zu einem der Wappen', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const slots = generateSlots(CLUBS, seededRng(seed));
      const clubs = slots[0].candidates.map((x) => CLUBS.find((cl) => cl.id === x.value)!);
      expect(slots.map((s) => s.slot)).toEqual(['wappen', 'trikotsponsor', 'ausruester', 'farben', 'trikotart']);
      for (const s of slots.slice(1, 4)) {
        expect(s.candidates).toHaveLength(3);
        expect(new Set(s.candidates.map((x) => x.value)).size).toBe(3);
        expect(s.candidates.some((cand) => clubs.some((cl) => candidateMatchesClub(cand, cl)))).toBe(true);
      }
    }
  });
});
