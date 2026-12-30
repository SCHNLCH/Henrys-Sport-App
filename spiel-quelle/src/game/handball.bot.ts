// Nur für Tests: ein einfacher Mitspieler, der ganze Partien spielt.
import { active, COURT, createHand, goalDist, NO_HAND_INPUT, stepHand, type Fault, type HandInput, type HandState, type HEvent } from './handball';
import { seededRng } from './rng';

export const DT = 1 / 60;
const { L } = COURT;

/** Einfacher Mensch: zieht zum Tor, springt ab 9 m, wirft am höchsten Punkt; in der Abwehr macht er fest */
export function handBot(s: HandState): HandInput {
  const me = s.players[s.controlled];
  const i = { ...NO_HAND_INPUT };
  if (s.phase === 'seven') return s.ball.owner === me.id ? { ...i, my: 1, press: s.phaseT > 1.7 && s.charge === null, release: s.charge !== null && s.charge > 0.2 } : { ...i, my: 1 };
  if (s.ball.owner === me.id) {
    if (me.gk || s.still === me.id) return { ...i, pass: s.grip.t > 0.4 };
    const gd = goalDist(me.x, me.y, L);
    if (me.jump >= 0) return { ...i, my: me.y > 10 ? -1 : 1, release: me.jump > 0.36 };
    const near = Math.min(...active(s, 1).filter((p) => !p.gk && p.x > me.x - 0.3).map((p) => Math.hypot(p.x - me.x, p.y - me.y)));
    if (gd < 8.6 && Math.abs(me.y - 10) < 7) return { ...i, press: true };
    if (near < 1.8 && s.grip.t + s.grip.dist > 0.8) return { ...i, my: me.y > 10 ? -1 : 1, pass: true };
    const d = Math.hypot(L - me.x, 10 - me.y);
    return { ...i, mx: (L - me.x) / d, my: (10 - me.y) / d };
  }
  if (s.side === 1 && s.ball.owner !== null) {
    const c = s.players[s.ball.owner];
    const d = Math.hypot(c.x - me.x, c.y - me.y);
    return { ...i, stop: d < 1.2 && c.jump < 0, block: c.jump >= 0 && d < 2.5 };
  }
  return i;
}
export function play(seed: number, bot: (s: HandState) => HandInput, skill?: number, look?: (s: HandState) => void) {
  const rng = seededRng(seed);
  let s = createHand(skill);
  const events: HEvent[] = [];
  let i = 0;
  for (; i < 60 * 60 * 8 && s.phase !== 'over'; i++) {
    s = stepHand(s, bot(s), DT, rng);
    events.push(...s.events);
    look?.(s);
  }
  return { s, events, seconds: i / 60 };
}
export const calls = (e: HEvent[], key: Fault) => e.filter((x) => x.type === 'call' && x.key === key).length;
