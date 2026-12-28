// Aufgezeichneter Spielzug zum Vergleichen der Grafikstufen (nur Entwicklung, kommt nicht in die fertige App).
// Sprint, Pass, Schuss aufs Tor; Schritte von genau 1/60 s, fester Zufall. Aufruf: tests/levels.cjs
import './styles.css';
import { createSoccer, NO_INPUT, PITCH, stepSoccer, type SoccerInput, type SoccerState } from './game/soccer';
import { clubById, defaultLineup, newTeam, squadOf } from './game/team';
import { MatchScene, type View } from './ui/match/scene';
import { kitsFor } from './ui/match/kits';
import { loadLooks } from './ui/match/looks';

const DT = 1 / 60;
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);

function rng(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Spielt den Zug einmal durch und merkt sich jedes Bild */
export function record(seed: number, weather: 'sonne' | 'regen' | 'schnee') {
  const r = rng(seed);
  const team = newTeam('psg');
  const foe = { ...newTeam('fcb'), lineup: defaultLineup('fcb') };
  let s: SoccerState = createSoccer(0.5, [squadOf(team), squadOf(foe)], { weather, seed: 3 });
  const frames = [s];
  const at = { sprint: 0, pass: 0, shot: 0, end: 0 };
  let receive = 0;
  for (let i = 1; i < 1500; i++) {
    const me = s.players[s.controlled];
    const mine = s.ball.owner === s.controlled;
    const input: SoccerInput = { ...NO_INPUT, mx: 1, my: Math.max(-1, Math.min(1, (PITCH.W / 2 - me.y) / 14)), sprint: true };
    if (s.phase === 'play' && mine) {
      if (!at.sprint) at.sprint = i;
      if (!at.pass && i > at.sprint + 80) {
        input.pass = true;
      } else if (at.pass && !at.shot && i > receive + 30 && me.x > PITCH.L - 19) {
        input.shoot = true;
        input.power = 0.62;
      }
    } else if (!mine) {
      receive = i;
      input.mx = Math.sign(s.ball.x - me.x);
      input.my = Math.max(-1, Math.min(1, s.ball.y - me.y));
    }
    s = stepSoccer(s, input, DT, r);
    frames.push(s);
    for (const e of s.events) {
      if (e.type === 'kick' && e.team === 0 && e.kind === 'pass' && !at.pass) at.pass = i;
      if (e.type === 'kick' && e.team === 0 && e.kind === 'shot' && at.pass && !at.shot) at.shot = i;
      if ((e.type === 'goal' || e.type === 'save') && e.team === 0 === (e.type === 'goal') && at.shot && !at.end) at.end = i;
      if (e.type === 'goal' && !at.shot) return { frames, at, kind: 'none' };
    }
    if (at.end && i > at.end + 30) return { frames, at, kind: s.score[0] ? 'goal' : 'save' };
  }
  return { frames, at, kind: 'none' };
}

const canvas = document.getElementById('c') as HTMLCanvasElement;
const { kits } = kitsFor(...([clubById('psg'), clubById('fcb')].map((c) => ({ farben: { id: 'farben', slot: 'farben', label: '', value: '', colors: c.colors } })) as [never, never]));

const film = {
  record,
  frame: 0,
  scene: null as unknown as MatchScene,
  run: null as unknown as ReturnType<typeof record>,
  view: 'play' as View,
  /** vorspulen, ohne am Ende zu zeichnen */
  quiet: false,
  /** feste Kamera für Nahaufnahmen: Ort, Ziel, Öffnungswinkel */
  cam: null as number[] | null,
  start(seed = num('seed', 1)) {
    this.run = record(seed, (q.get('wetter') ?? 'sonne') as 'sonne');
    this.scene = new MatchScene(canvas, kits, ['PSG', 'FCB'], this.run.frames[0], num('licht', 1), (q.get('grafik') ?? 'hoch') as 'hoch');
    this.scene.setView((this.view = 'play'));
    this.draw(true);
    return this.run.at;
  },
  /** wie im Spiel: erst vorbereiten, dann zeichnen (tests/warm.cjs) */
  async ready(step: (k: number) => void, seed = num('seed', 1)) {
    this.run = record(seed, (q.get('wetter') ?? 'sonne') as 'sonne');
    this.scene = new MatchScene(canvas, kits, ['PSG', 'FCB'], this.run.frames[0], num('licht', 1), (q.get('grafik') ?? 'hoch') as 'hoch', true);
    await this.scene.prepare(this.run.frames[0], step);
    return this.run.at;
  },
  draw(show: boolean, dt = 0) {
    const f = this.run.frames;
    const s = this.scene as unknown as { skip?: boolean; renderer: { render: unknown } };
    s.skip = !show;
    const keep = s.renderer.render;
    // nur für alte Fassungen ohne skip: Stufen 3+ rechnen Himmel und Schatten einmalig vor und brauchen das Zeichnen
    if (!show && !('level' in this.scene)) s.renderer.render = () => {};
    (this.scene as unknown as { still: number[] | null }).still = this.cam;
    this.scene.render(f[Math.max(0, this.frame - 1)], f[this.frame], 1, dt, dt);
    s.renderer.render = keep;
  },
  /** bis zu diesem Bild vorspulen, gezeichnet wird nur das letzte */
  go(to: number) {
    while (this.frame < Math.min(to, this.run.frames.length - 1)) {
      this.frame++;
      for (const e of this.run.frames[this.frame].events) this.scene.event(e, this.run.frames[this.frame]);
      this.draw(false, DT);
    }
    if (!this.quiet) this.draw(true);
  },
  /** nur der Ball, für die Vorstellung von allen Seiten */
  solo() {
    const s = this.scene as unknown as { figures: { root: { visible: boolean } }[]; marker: { visible: boolean }; scene: { traverse(f: (o: { visible: boolean; renderOrder: number; type: string }) => void): void } };
    for (const f of s.figures) f.root.visible = false;
    const raw = this.scene as unknown as Record<string, { visible?: boolean }>;
    for (const k of ['marker', 'trail', 'referee']) if (raw[k] && 'visible' in raw[k]) raw[k].visible = false;
  },
  setView(v: View) {
    this.scene.setView((this.view = v));
    this.draw(false, DT);
  },
};
export type Film = typeof film;
void loadLooks().then(() => ((window as unknown as { film: Film }).film = film));
