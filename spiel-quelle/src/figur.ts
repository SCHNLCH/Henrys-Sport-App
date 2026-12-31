// Prüfbogen: eine Figur in allen Phasen einer Bewegung (nur Entwicklung, kommt nicht in die fertige App).
// Aufruf: figur.html?verein=krb&was=lauf|kick|akt&winkel=0.6&nah=1   winkel: Kamera um die Figur, 0 = von vorn
import * as THREE from 'three';
import { Figure, type Act } from './ui/match/figure';
import { jerseyOf } from './game/data';
import { kitsFor } from './ui/match/kits';
import { loadLooks } from './ui/match/looks';
import { createSoccer } from './game/soccer';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);
const COLS = num('spalten', 8);
type Row = { v?: number; act?: Act['kind']; dur?: number };
const ROWS: Record<string, Row[]> = {
  lauf: [{ v: 0 }, { v: 1.2 }, { v: 3.4 }, { v: 5.5 }, { v: 8 }],
  kick: [{ v: 2, act: 'kick', dur: 0.6 }, { v: 2, act: 'pass', dur: 0.5 }],
  akt: [{ act: 'cheer', dur: 3 }, { act: 'sad', dur: 3 }, { act: 'slide', dur: 0.8 }, { act: 'dive', dur: 0.8 }, { act: 'spin', dur: 0.6 }],
};
void loadLooks().then(() => {
  const rows = ROWS[q.get('was') ?? 'lauf'];
  const W = 170 * COLS, H = 270 * rows.length;
  const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(num('fein', 1));
  r.setSize(W, H);
  const sc = new THREE.Scene();
  sc.background = new THREE.Color('#8a9a8c');
  sc.add(new THREE.HemisphereLight('#ffffff', '#667766', 1.6));
  const sun = new THREE.DirectionalLight('#fff4e0', 2.4);
  sun.position.set(-3, 5, 6);
  sc.add(sun);
  const w = 1.55, h = 2.46;
  const cam = new THREE.OrthographicCamera(0, w * COLS, h * rows.length, 0, 0.1, 60);
  cam.position.set(0, 0, 30);
  const p = createSoccer(0.5).players[num('spieler', 6)];
  const { kits } = kitsFor(jerseyOf(q.get('verein') ?? 'krb'), jerseyOf('gle'));
  rows.forEach((row, y) => {
    for (let x = 0; x < COLS; x++) {
      const f = new Figure(kits[0], p);
      const o = f as unknown as { phase: number; rest: number };
      o.phase = o.rest = 0;
      const holder = new THREE.Group();
      holder.position.set(w * (x + 0.5), h * (rows.length - 1 - y) + 0.12, 0);
      holder.add(f.root);
      sc.add(holder);
      const face = num('winkel', 0.6);
      for (let i = 0; i < 90; i++) f.update(0, 0, row.v ?? 0, face, 1 / 60);
      o.phase = o.rest = x / COLS;
      if (row.act) {
        f.play(row.act, row.dur!, 1);
        const t = (row.dur! * (x + 0.5)) / COLS;
        for (let i = 0; i < 20; i++) f.update(0, 0, row.v ?? 0, face, t / 20);
      } else f.update(0, 0, row.v ?? 0, face, 0);
    }
  });
  r.render(sc, cam);
  document.title = 'fertig';
});
