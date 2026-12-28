// Liest human.json (gebaut mit tools/build-human.py): Figurennetz, Skelett und aufgezeichnete Bewegungen.
// Modell: MakeHuman (CC0). Bewegungen: CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu.
import * as THREE from 'three';
import data from './human.json';
import hairData from './hair.json';

interface RawClip { n: number; dur: number; hit: number; stride: number; q: string; y: number[] }
const raw = data as unknown as {
  /** Drehungen der Arme, bis sie gerade herunterhängen (arm, fore) und Hand samt Unterarmdrehung dazu */
  hang: { arm: number[]; fore: number[]; hand: number[]; tw: number[] }[];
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
/** Haut und Augen liegen in einem eigenen Bild: Ihre Bildhöhe ist um 2 verschoben, daran erkennt sie der Shader */
export const SKIN_V = 2;

const cache = new Map<number, THREE.BufferGeometry>();

/** Netz je Gesichtstyp; alle Spieler mit gleichem Typ teilen es sich */
export function humanGeometry(face: number): THREE.BufferGeometry {
  const have = cache.get(face);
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
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(raw.idx)), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7);
  cache.set(face, g);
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
