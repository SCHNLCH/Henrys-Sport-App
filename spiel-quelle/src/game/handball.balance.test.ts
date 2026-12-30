import { expect, it } from 'vitest';
import { handWinner } from './handball';
import { calls, handBot, play } from './handball.bot';

it('Spielweise: viele Tore, Paraden, Freiwürfe; schwer ist schwerer als leicht', () => {
  const run = (skill: number) => {
    const r = { me: 0, ai: 0, wins: 0, shots: 0, saves: 0, frei: 0, sieben: 0, zwei: 0, passiv: 0, schritt: 0, kreis: 0, steal: 0, block: 0, stuermer: 0 };
    const N = 6;
    for (let seed = 1; seed <= N; seed++) {
      const { s, events } = play(seed * 7, handBot, skill);
      r.me += s.score[0] / N;
      r.ai += s.score[1] / N;
      r.wins += handWinner(s) === 0 ? 1 : 0;
      r.shots += (s.stats.shots[0] + s.stats.shots[1]) / N;
      r.saves += (s.stats.saves[0] + s.stats.saves[1]) / N;
      for (const k of ['frei', 'sieben', 'zwei', 'passiv', 'schritt', 'kreis', 'stuermer'] as const) r[k] += calls(events, k) / N;
      r.steal += events.filter((e) => e.type === 'steal').length / N;
      r.block += events.filter((e) => e.type === 'block').length / N;
    }
    if (import.meta.env.VITE_ZEIG) console.log(skill, JSON.stringify(r, (_, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v)));
    return r;
  };
  const [easy, mid, hard] = [run(0.3), run(0.55), run(0.85)];
  expect(mid.me + mid.ai).toBeGreaterThan(12);
  expect(mid.saves).toBeGreaterThan(3);
  expect(mid.frei).toBeGreaterThan(3);
  expect(easy.me - easy.ai).toBeGreaterThan(hard.me - hard.ai);
}, 60000);
