// Gröbere Netze für die Ferne: nur ein neuer Index, die Punkte teilen sich alle Stufen im Grafikspeicher.
import * as THREE from 'three';

const done = new WeakMap<THREE.BufferGeometry, Map<number, THREE.BufferGeometry>>();

/** Fasst Punkte in Würfeln der Kantenlänge cell zusammen. Teile mit eigener Farbe (uv) und Vorder-/Rückseite bleiben getrennt. */
export function coarse(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  let all = done.get(g);
  if (!all) done.set(g, (all = new Map()));
  const have = all.get(cell);
  if (have) return have;
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const uv = g.getAttribute('uv');
  const seen = new Map<string, number>();
  const to = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.floor(v / cell)).join() + `,${Math.floor(uv.getX(i) * 8)},${Math.floor(uv.getY(i) * 8)},${n.getZ(i) > 0 ? 1 : 0}`;
    if (!seen.has(k)) seen.set(k, i);
    to[i] = seen.get(k)!;
  }
  const src = g.index!;
  const idx: number[] = [];
  for (let i = 0; i < src.count; i += 3) {
    const [a, b, c] = [to[src.getX(i)], to[src.getX(i + 1)], to[src.getX(i + 2)]];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  const out = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(g.attributes)) out.setAttribute(k, v);
  out.setIndex(idx);
  out.boundingSphere = g.boundingSphere;
  all.set(cell, out);
  return out;
}
