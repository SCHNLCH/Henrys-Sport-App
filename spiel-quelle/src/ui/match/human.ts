// Liest human.json (gebaut mit tools/build-human.py): Figurennetz, Skelett und aufgezeichnete Bewegungen.
// Modell: MakeHuman (CC0). Bewegungen: CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu.
import * as THREE from 'three';
import data from './human.json';

interface RawClip { n: number; dur: number; hit: number; stride: number; q: string; y: number[] }
const raw = data as unknown as {
  bones: { n: string; p: number; j: [number, number, number] }[];
  count: number; pos: string; var: string[]; nrm: string; uv: string; part: string; si: string; sw: string; idx: string;
  clips: Record<ClipName, RawClip>;
};
export type ClipName = 'idle' | 'walk' | 'jog' | 'run' | 'shot' | 'pass';
export interface Clip { n: number; dur: number; hit: number; stride: number; q: Float32Array; y: number[] }

const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

export const BONES = raw.bones;
export const N = BONES.length;
export const PART = { skin: 0, shirt: 1, sleeve: 2, shorts: 3, sock: 4, boot: 5, hair: 6, eye: 7 } as const;
export const CLIPS = Object.fromEntries(
  Object.entries(raw.clips).map(([k, c]) => [k, { ...c, q: Float32Array.from(new Int16Array(bytes(c.q)), (v) => v / 32767) }]),
) as Record<ClipName, Clip>;

/** Felder der Textur je Teil (x, y, Breite, Höhe in Pixeln von 1024) */
export const ATLAS = {
  [PART.shirt]: [0, 0, 1024, 512], [PART.skin]: [0, 516, 344, 508], [PART.sleeve]: [356, 516, 56, 508], [PART.shorts]: [424, 516, 176, 508],
  [PART.sock]: [612, 516, 56, 508], [PART.boot]: [680, 516, 160, 240], [PART.hair]: [680, 772, 160, 240], [PART.eye]: [852, 516, 160, 160],
} as Record<number, [number, number, number, number]>;

export const HAIRS = 5; // kurz, voll, Zopf, Locken, geschoren
const cache = new Map<string, THREE.BufferGeometry>();

/** Netz je Gesichtstyp und Frisur; alle Spieler mit gleicher Mischung teilen es sich */
export function humanGeometry(face: number, hair: number): THREE.BufferGeometry {
  const key = `${face}:${hair}`;
  const have = cache.get(key);
  if (have) return have;
  const n = raw.count;
  const p = new Int16Array(bytes(raw.pos));
  const d = new Int16Array(bytes(raw.var[face]));
  const nr = new Int8Array(bytes(raw.nrm));
  const t = new Int16Array(bytes(raw.uv));
  const part = new Uint8Array(bytes(raw.part));
  const head = BONES[4].j;
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  let topBack = [-9, 0, 0];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = (p[i * 3 + k] + d[i * 3 + k]) / 10000;
      nrm[i * 3 + k] = nr[i * 3 + k] / 127;
    }
    let u = t[i * 2] / 16000;
    let v = t[i * 2 + 1] / 16000;
    const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    if (part[i] === PART.skin) {
      // Gesicht nur vorn; Hinterkopf, Hals und Glieder nehmen reine Hautfarbe
      if (u <= 0 || y < head[1] - 0.09) [u, v] = [0.02, 0.02];
      else if (z < head[2] + 0.045) u = x < 0 ? 0.03 : 0.97;
      u = Math.max(0.02, Math.min(0.98, u));
      v = Math.max(0.02, Math.min(0.98, v));
    }
    if (part[i] === PART.hair) {
      // v = Abstand vom Haaransatz: am Rand liegt das Haar an, oben hat es Volumen
      const up = Math.min(1, Math.max(0, (y - head[1] - 0.06) / 0.1));
      const bump = Math.sin(x * 170) * Math.sin(y * 190) * Math.sin(z * 180);
      const puff = (hair === 1 ? v * v : v) * [0.005 + 0.007 * up, 0.012 + 0.012 * up, 0.004, 0.026 + 0.01 * up + bump * 0.007, 0][hair] - (hair === 4 ? 0.0015 : 0);
      for (let k = 0; k < 3; k++) pos[i * 3 + k] += nrm[i * 3 + k] * puff;
      if (y - z > topBack[0]) topBack = [y - z, y, z];
      u = Math.max(0.02, Math.min(0.98, u));
      v = Math.max(0.02, Math.min(0.98, v));
    }
    const [ax, ay, aw, ah] = ATLAS[part[i]];
    uv[i * 2] = part[i] === PART.shirt ? u : (ax + u * aw) / 1024;
    uv[i * 2 + 1] = 1 - (ay + (1 - v) * ah) / 1024;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bytes(raw.si)), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bytes(raw.sw)), 4, true));
  let idx: ArrayLike<number> = new Uint16Array(bytes(raw.idx));
  if (hair === 2) {
    // kleiner Dutt am Hinterkopf
    const bun = new THREE.SphereGeometry(0.034, 10, 8).translate(0, topBack[1] + 0.008, topBack[2] - 0.014);
    const m = bun.getAttribute('position').count;
    const [ax, ay, aw, ah] = ATLAS[PART.hair];
    const join = (name: string, extra: number[], size: number, T: Float32ArrayConstructor | Uint8ArrayConstructor, norm = false) => {
      const a = g.getAttribute(name).array as ArrayLike<number>;
      const out = new T(a.length + extra.length);
      out.set(a);
      out.set(extra, a.length);
      g.setAttribute(name, new THREE.BufferAttribute(out, size, norm));
    };
    join('position', [...bun.getAttribute('position').array], 3, Float32Array);
    join('normal', [...bun.getAttribute('normal').array], 3, Float32Array);
    join('uv', Array.from({ length: m }, () => [(ax + aw / 2) / 1024, 1 - (ay + ah / 2) / 1024]).flat(), 2, Float32Array);
    join('skinIndex', Array.from({ length: m }, () => [4, 0, 0, 0]).flat(), 4, Uint8Array);
    join('skinWeight', Array.from({ length: m }, () => [255, 0, 0, 0]).flat(), 4, Uint8Array, true);
    idx = [...Array.from(idx), ...Array.from(bun.index!.array, (v) => v + n)];
  }
  g.setIndex(new THREE.BufferAttribute(Uint16Array.from(idx), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7);
  cache.set(key, g);
  return g;
}
