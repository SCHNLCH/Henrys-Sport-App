import { describe, expect, it } from 'vitest';
import { createSoccer, stepSoccer, NO_INPUT, type SoccerState } from './soccer';
import { changeClub, CL_CLUBS, LINEUP, MAX_VALUE, nameOf, newTeam, parseTeam, playerById, renamePlayer, setPlayer, squadOf, START_VALUE, improve, valueOf } from './team';

describe('Mannschaft', () => {
  it('36 Vereine, jede Startaufstellung passt zu den Positionen, Namen eindeutig', () => {
    expect(CL_CLUBS).toHaveLength(36);
    for (const c of CL_CLUBS) expect(newTeam(c.id).lineup.map((id) => playerById(id)!.pos)).toEqual(LINEUP);
    const names = CL_CLUBS.flatMap((c) => c.players.map((p) => p.name));
    expect(new Set(names).size).toBe(names.length);
  });
  it('Training verbessert bis zum Höchstwert, und bleibt beim Vereinswechsel', () => {
    let t = newTeam();
    const id = t.lineup[9];
    t = improve(t, id, 'schuss', 3);
    expect(valueOf(t, id, 'schuss')).toBeGreaterThan(START_VALUE);
    for (let i = 0; i < 50; i++) t = improve(t, id, 'schuss', 3);
    expect(valueOf(changeClub(t, 'bvb'), id, 'schuss')).toBe(MAX_VALUE);
  });
  it('Spieler anderer Vereine einsetzen, doppelte tauschen den Platz', () => {
    let t = newTeam('fcb');
    t = setPlayer(t, 9, 'bvb:10');
    expect(t.lineup[9]).toBe('bvb:10');
    const [a, b] = [t.lineup[1], t.lineup[2]];
    expect(setPlayer(t, 1, b).lineup.slice(1, 3)).toEqual([b, a]);
  });
  it('Umbenennen, Speichern und kaputte Daten', () => {
    const t = renamePlayer(newTeam(), 'psg:0', ' Henry ');
    expect(nameOf(t, 'psg:0')).toBe('Henry');
    expect(squadOf(t)[0].name).toBe('Henry');
    expect(parseTeam(JSON.parse(JSON.stringify(t)))).toEqual(t);
    expect(nameOf(renamePlayer(t, 'psg:0', ''), 'psg:0')).not.toBe('Henry');
    expect(parseTeam({ club: 'x', lineup: [1] })).toEqual(newTeam());
  });
  it('Tempo-Training macht im Spiel schneller', () => {
    const run = (n: number) => {
      let t = newTeam();
      for (let i = 0; i < n; i++) t = improve(t, t.lineup[9], 'tempo', 3);
      let s: SoccerState = { ...createSoccer(0.6, [squadOf(t)]), phase: 'play' };
      for (let i = 0; i < 40; i++) s = stepSoccer(s, { ...NO_INPUT, mx: 1 }, 1 / 60, () => 0.99);
      return s.players[9].x;
    };
    expect(run(16)).toBeGreaterThan(run(0));
  });
});
