// Liest human.json (gebaut mit tools/build-human.py): Figurennetz, Skelett und aufgezeichnete Bewegungen.
// Modell: MakeHuman (CC0). Bewegungen: CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu.
import * as THREE from 'three';
import data from './human.json';
import hairData from './hair.json';

interface RawClip { n: number; dur: number; hit: number; stride: number; q: string; y: number[] }
const raw = data as unknown as {
  /** Drehungen der Arme, bis sie gerade herunterhängen (arm, fore) und Hand samt Unterarmdrehung dazu */
  hang: { arm: number[]; fore: number[]; hand: number[]; tw: number[] }[];
  /** Torwarthände: Punkt, Verschiebung zur offenen Hand, Normale, Lage auf dem Handschuh */
  glove: { i: string; d: string; n: string; v: string };
  bones: { n: string; p: number; j: [number, number, number] }[];
  count: number; pos: string; var: string[]; nrm: string; uv: string; part: string; si: string; sw: string; idx: string;
  clips: Record<ClipName, RawClip>;
};
export type ClipName = 'idle' | 'walk' | 'jog' | 'run' | 'shot' | 'pass';
export interface Clip { n: number; dur: number; hit: number; stride: number; q: Float32Array; y: number[] }

const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

export const BONES = raw.bones;
export const N = BONES.length;
export const HANG = raw.hang;
export const PART = { skin: 0, shirt: 1, sleeve: 2, shorts: 3, sock: 4, boot: 5, hair: 6, eye: 7 } as const;
export const CLIPS = Object.fromEntries(
  Object.entries(raw.clips).map(([k, c]) => [k, { ...c, q: Float32Array.from(new Int16Array(bytes(c.q)), (v) => v / 32767) }]),
) as Record<ClipName, Clip>;

/** Felder der Trikot-Textur je Teil (x, y, Breite, Höhe in Pixeln von 1024) */
export const ATLAS = {
  [PART.shirt]: [0, 0, 1024, 512], [PART.sleeve]: [356, 516, 56, 508], [PART.shorts]: [424, 516, 176, 508],
  [PART.sock]: [612, 516, 56, 508], [PART.boot]: [680, 516, 160, 240],
} as Record<number, [number, number, number, number]>;
/** Feld der Trikot-Textur für die Torwarthandschuhe */
export const GLOVE = [864, 516, 144, 240] as const;
/** Haut und Augen liegen in einem eigenen Bild: Ihre Bildhöhe ist um 2 verschoben, daran erkennt sie der Shader */
export const SKIN_V = 2;

const cache = new Map<string, THREE.BufferGeometry>();

/** Offene Hände mit Handschuhen. Die Punkte sind nur Hand, also liegt das Bild des Handschuhs direkt darauf. */
function putGloves(g: THREE.BufferGeometry, index: Uint16Array) {
  const at = new Uint16Array(bytes(raw.glove.i));
  const d = new Int16Array(bytes(raw.glove.d));
  const nr = new Int8Array(bytes(raw.glove.n));
  const v = new Uint8Array(bytes(raw.glove.v));
  const [pos, nrm, uv] = ['position', 'normal', 'uv'].map((k) => g.getAttribute(k) as THREE.BufferAttribute);
  const glove = new Set<number>(at);
  at.forEach((p, i) => {
    const n = [0, 1, 2].map((k) => nr[i * 3 + k] / 127);
    // Handschuhe tragen auf: 5 mm Polster
    pos.setXYZ(p, pos.getX(p) + d[i * 3] / 10000 + n[0] * 0.005, pos.getY(p) + d[i * 3 + 1] / 10000 + n[1] * 0.005, pos.getZ(p) + d[i * 3 + 2] / 10000 + n[2] * 0.005);
    nrm.setXYZ(p, n[0], n[1], n[2]);
    uv.setXY(p, (GLOVE[0] + GLOVE[2] / 2) / 1024, 1 - (GLOVE[1] + 6 + (v[i] / 255) * (GLOVE[3] - 12)) / 1024);
  });
  // Am Bund träfen Haut- und Stoffbild aufeinander: Die Hautpunkte dort bekommen einen Zwilling mit Stoffbild
  const twin = new Map<number, number>();
  const idx = index.slice();
  for (let t = 0; t < idx.length; t += 3) {
    const c = [0, 1, 2].filter((k) => glove.has(index[t + k])).length;
    if (c === 0 || c === 3) continue;
    for (let k = 0; k < 3; k++) {
      const p = index[t + k];
      if (glove.has(p)) continue;
      if (!twin.has(p)) twin.set(p, pos.count + twin.size);
      idx[t + k] = twin.get(p)!;
    }
  }
  const from = [...twin.keys()];
  for (const k of Object.keys(g.attributes)) {
    const o = g.getAttribute(k) as THREE.BufferAttribute;
    const n = o.itemSize;
    const arr = new (o.array.constructor as new (l: number) => Float32Array)((o.count + from.length) * n);
    arr.set(o.array);
    from.forEach((p, i) => arr.set(o.array.subarray(p * n, p * n + n), (o.count + i) * n));
    const next = new THREE.BufferAttribute(arr, n, o.normalized);
    if (k === 'uv') from.forEach((_, i) => next.setXY(o.count + i, (GLOVE[0] + GLOVE[2] / 2) / 1024, 1 - (GLOVE[1] + 6) / 1024));
    g.setAttribute(k, next);
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
}

/** Netz je Gesichtstyp; alle Spieler mit gleichem Typ teilen es sich */
export function humanGeometry(face: number, keeper = false): THREE.BufferGeometry {
  const key = `${face}${keeper}`;
  const have = cache.get(key);

  if (have) return have;
  const n = raw.count;
  const p = new Int16Array(bytes(raw.pos));
  const d = new Int16Array(bytes(raw.var[face]));
  const nr = new Int8Array(bytes(raw.nrm));
  const t = new Int16Array(bytes(raw.uv));
  const part = new Uint8Array(bytes(raw.part));
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = (p[i * 3 + k] + d[i * 3 + k]) / 10000;
      nrm[i * 3 + k] = nr[i * 3 + k] / 127;
    }
    const u = t[i * 2] / 16000;
    const v = t[i * 2 + 1] / 16000;
    const box = ATLAS[part[i]];
    uv[i * 2] = !box || part[i] === PART.shirt ? u : (box[0] + u * box[2]) / 1024;
    uv[i * 2 + 1] = box ? 1 - (box[1] + (1 - v) * box[3]) / 1024 : 1 - v + SKIN_V;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bytes(raw.si)), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bytes(raw.sw)), 4, true));
  const index = new Uint16Array(bytes(raw.idx));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  if (keeper) putGloves(g, index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7);
  cache.set(key, g);
  return g;
}

const rawHair = hairData as { n: number; pos: string[]; nrm: string; uv: string; idx: string }[];
const hairs = new Map<string, THREE.BufferGeometry>();
/** Frisur im Raum des Kopfknochens */
export function hairGeometry(face: number, style: number): THREE.BufferGeometry {
  const key = `${face}:${style}`;
  const have = hairs.get(key);
  if (have) return have;
  const h = rawHair[style];
  const head = BONES[4].j;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(h.pos[face])), (v, i) => v / 10000 - head[i % 3]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(h.nrm)), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(h.uv)), (v) => v / 16000), 2));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(h.idx)), 1));
  hairs.set(key, g);
  return g;
}
