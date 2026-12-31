import { describe, expect, it } from 'vitest';
import ICONS from '../data/zeichen.json';
import { CLUBS, jerseyOf, lookOf, MAKERS, newId, SPONSORS } from './data';
import { HAND_TEAMS, parseHandRecord } from './handTeams';
import { newTeam, parseTeam } from './team';
import { opponentId, OPPONENTS } from './tour';

/** Bekannte echte Namen. Die Liste ist eine Stichprobe, kein Beweis */
const REAL = 'Bayern München|Borussia|Schalke|Leverkusen|Hoffenheim|Mönchengladbach|Eintracht|Werder|Hertha|St\\. ?Pauli|Bundesliga|Champions League|Real Madrid|Barcelona|Liverpool|Arsenal|Manchester|Juventus|Saint-Germain|Galatasaray|Feyenoord|Adidas|Nike|Puma|Jako|Hummel|Umbro|Mizuno|Castore|Macron|New Balance|Vodafone|Telekom|Red Bull|Volkswagen|Rewe|Edeka|Allianz|Audi|Lexware|Emirates';
const FILES = import.meta.glob(['../**/*.ts', '../**/*.tsx', '../data/*.json'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('Erfundene Vereinswelt', () => {
  it('nirgends im Spiel stehen echte Vereine oder Marken', () => {
    const re = new RegExp(`\\b(${REAL})\\b`, 'i');
    expect(Object.keys(FILES).length).toBeGreaterThan(40);
    for (const [f, text] of Object.entries(FILES)) {
      if (/test\.ts|zeichen/.test(f)) continue;
      expect(`${f}: ${text.match(re)?.[0] ?? ''}`).toBe(`${f}: `);
    }
  });
  it('jeder Verein ist eindeutig: Name, Kürzel, Heimfarben und Sponsor', () => {
    for (const key of [(c: (typeof CLUBS)[0]) => c.name, (c: (typeof CLUBS)[0]) => c.kurz, (c: (typeof CLUBS)[0]) => c.trikotsponsor, (c: (typeof CLUBS)[0]) => [...c.heimFarben].sort().join()])
      expect(new Set(CLUBS.map(key)).size).toBe(36);
  });
  it('keine Farbpaare, an denen man bekannte Klubs erkennt', () => {
    const known = ['Gelb/Schwarz', 'Rot/Weiß', 'Blau/Weiß', 'Hellblau/Weiß', 'Schwarz/Weiß', 'Blau/Rot', 'Grün/Weiß', 'Rot/Schwarz', 'Blau/Schwarz', 'Blau/Gelb', 'Gelb/Rot'];
    for (const c of [...CLUBS.flatMap((x) => [x.heimFarben, x.auswaertsFarben]), ...OPPONENTS.map((o) => o.colors)]) expect(known).not.toContain([...c].sort().join('/'));
  });
  it('alle Zeichen, Sponsoren und Ausrüster sind da, auch bei Pokal und Handball', () => {
    for (const id of [...CLUBS.map((c) => c.id), ...OPPONENTS.map(opponentId), ...HAND_TEAMS.map((t) => t.id)]) {
      const l = lookOf(id)!;
      expect(ICONS).toHaveProperty(l.zeichen);
      expect(ICONS).toHaveProperty(SPONSORS[l.trikotsponsor].zeichen);
      expect(ICONS).toHaveProperty(MAKERS[l.ausruester].zeichen);
      expect(jerseyOf(id).farben!.colors!.length).toBeGreaterThan(1);
    }
  });
  it('alte Spielstände ziehen um: Verein, Aufstellung, Training und Namen bleiben', () => {
    const now = newTeam('ank');
    const back = (id: string) => id.replace('ank', 'fcb');
    const old = { club: 'fcb', lineup: now.lineup.map(back), training: { 'fcb:0': { tempo: 77 } }, names: { 'fcb:3': 'Mats' } };
    const t = parseTeam(old);
    expect(t.club).toBe('ank');
    expect(t.lineup).toEqual(now.lineup);
    expect(t.training).toEqual({ 'ank:0': { tempo: 77 } });
    expect(t.names).toEqual({ 'ank:3': 'Mats' });
    expect(parseTeam(t)).toEqual(t);
    expect(newId('ank:3')).toBe('ank:3');
    expect(parseHandRecord({ mine: 'gwe', foe: 'rwe', wins: 2 })).toMatchObject({ mine: 'kak', foe: 'glu', wins: 2 });
  });
});
