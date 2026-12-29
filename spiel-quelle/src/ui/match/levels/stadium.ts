// LEVEL 1 und 2: Stadion, Tore, Ball und Stadt aus kleinen Teilen in echten Maßen (Meter), Oberflächen ab LEVEL 2.
// Achsen wie in scene.ts: x quer zum Feld, z entlang des Feldes, das gegnerische Tor liegt bei -z.
import fanData from '../fans.json';
import photoData from '../foto.json';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PITCH } from '../../../game/soccer';
import { SKIN, type Kit } from '../kits';
import { rand } from './rng';
import { glowing, lit, makeDetail, MAP, U } from './shading';

const HX = PITCH.W / 2;
const HZ = PITCH.L / 2;
/** innere Kante der Tribünen: Rechteck mit runden Ecken */
const IX = HX + 4;
const IZ = HZ + 5.5;
const LOW = { rows: 14, rise: 0.5, depth: 0.85, y0: 1 };
const UP = { rows: 16, rise: 0.62, depth: 0.8, y0: 11, d0: 10.6 };
const BACK = UP.d0 + UP.rows * UP.depth + 0.8;
const ROOF_Y = 26;
const LOW_BACK = LOW.rows * LOW.depth + 0.6;

type Part = THREE.BufferGeometry;
const col = new THREE.Color();
const lin = (r: number, g: number, b: number) => [r, g, b] as const;
type RGB = readonly [number, number, number];
/** Grundhelligkeiten echter Stoffe (linear) */
const CONCRETE = lin(0.31, 0.3, 0.285);
const DARK = lin(0.045, 0.05, 0.062);
const STEEL = lin(0.42, 0.44, 0.47);
const WHITE = lin(0.8, 0.8, 0.78);

function tint(g: Part, c: RGB | string): Part {
  const [r, gg, b] = typeof c === 'string' ? (col.set(c), [col.r, col.g, col.b]) : c;
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([r, gg, b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: RGB | string, round = 0) =>
  tint((round ? new RoundedBoxGeometry(w, h, d, 3, round) : new THREE.BoxGeometry(w, h, d)).translate(x, y, z), c);
/** Rohr von a nach b */
function tube(a: THREE.Vector3, b: THREE.Vector3, r: number, c: RGB | string, seg = 8, r2 = r): Part {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r2, r, d.length(), seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return tint(g, c);
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const merge = (parts: Part[]) => mergeGeometries(parts, false)!;

// ---------- Tribünen entlang einer Linie ----------
interface Sample { x: number; z: number; nx: number; nz: number }
interface Section { name: string; pts: Sample[]; len: number; upper: boolean; near: boolean }
const R0 = 2.5;

function sections(): Section[] {
  const straight = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number): Sample[] => [{ x: x0, z: z0, nx, nz }, { x: x1, z: z1, nx, nz }];
  const corner = (cx: number, cz: number, a0: number): Sample[] =>
    Array.from({ length: 11 }, (_, i) => {
      const a = a0 + (i / 10) * (Math.PI / 2);
      return { x: cx + Math.cos(a) * R0, z: cz + Math.sin(a) * R0, nx: Math.cos(a), nz: Math.sin(a) };
    });
  const X = IX - R0;
  const Z = IZ - R0;
  // im Uhrzeigersinn von oben gesehen (x nach rechts, z nach unten)
  const list: [string, Sample[], boolean, boolean][] = [
    ['O', straight(IX, -Z, IX, Z, 1, 0), true, true],
    ['SO', corner(X, Z, 0), false, false],
    ['S', straight(X, IZ, -X, IZ, 0, 1), false, false],
    ['SW', corner(-X, Z, Math.PI / 2), false, false],
    ['W', straight(-IX, Z, -IX, -Z, -1, 0), true, false],
    ['NW', corner(-X, -Z, Math.PI), true, false],
    ['N', straight(-X, -IZ, X, -IZ, 0, -1), true, false],
    ['NO', corner(X, -Z, Math.PI * 1.5), true, true],
  ];
  return list.map(([name, pts, upper, near]) => {
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    return { name, pts, len, upper, near };
  });
}

/** Profil (Abstand, Höhe) an der Linie entlangziehen; jede Kante bekommt ihre eigene Normale */
function sweep(s: Section, prof: [number, number, RGB?][], base: RGB): Part {
  const pos: number[] = [];
  const nor: number[] = [];
  const cols: number[] = [];
  for (let k = 0; k + 1 < prof.length; k++) {
    const [d0, y0] = prof[k];
    const [d1, y1, c] = prof[k + 1];
    const len = Math.hypot(d1 - d0, y1 - y0) || 1;
    // Außenseite liegt links der Laufrichtung (Stufen steigen nach außen an)
    const nd = -(y1 - y0) / len;
    const ny = (d1 - d0) / len;
    const rgb = c ?? base;
    for (let i = 0; i + 1 < s.pts.length; i++) {
      const a = s.pts[i];
      const b = s.pts[i + 1];
      const P = (p: Sample, d: number, y: number) => [p.x + p.nx * d, y, p.z + p.nz * d];
      const M = (p: Sample) => [p.nx * nd, ny, p.nz * nd];
      const quad = [[a, d0, y0], [b, d0, y0], [b, d1, y1], [a, d0, y0], [b, d1, y1], [a, d1, y1]] as [Sample, number, number][];
      for (const [p, d, y] of quad) {
        pos.push(...P(p, d, y));
        nor.push(...M(p));
        cols.push(...rgb);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}
/** Stirnseite einer Tribüne schließen */
function cap(p: Sample, prof: [number, number][], c: RGB, dir: 1 | -1): Part {
  const g = new THREE.ShapeGeometry(new THREE.Shape(prof.map(([d, y]) => new THREE.Vector2(d, y))));
  const q = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const t = { x: -p.nz * dir, z: p.nx * dir };
  for (let i = 0; i < q.count; i++) {
    const d = q.getX(i);
    q.setXYZ(i, p.x + p.nx * d, q.getY(i), p.z + p.nz * d);
    n.setXYZ(i, t.x, 0, t.z);
  }
  return tint(g, c);
}
const along = (s: Section, t: number): Sample => {
  let rest = t;
  for (let i = 1; i < s.pts.length; i++) {
    const a = s.pts[i - 1];
    const b = s.pts[i];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (rest <= l || i === s.pts.length - 1) {
      const k = Math.min(1, rest / l);
      const nx = a.nx + (b.nx - a.nx) * k;
      const nz = a.nz + (b.nz - a.nz) * k;
      const q = Math.hypot(nx, nz);
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, nx: nx / q, nz: nz / q };
    }
    rest -= l;
  }
  return s.pts[0];
};
const lowProfile = (): [number, number][] => {
  const p: [number, number][] = [[-0.12, 0], [-0.12, LOW.y0 + 0.12], [0.02, LOW.y0 + 0.12], [0.02, LOW.y0]];
  for (let r = 0; r < LOW.rows; r++) {
    const y = LOW.y0 + r * LOW.rise;
    p.push([(r + 1) * LOW.depth, y]);
    if (r < LOW.rows - 1) p.push([(r + 1) * LOW.depth, y + LOW.rise]);
  }
  return p;
};
const upProfile = (): [number, number][] => {
  const p: [number, number][] = [[UP.d0 + 1.2, UP.y0 - 1.1], [UP.d0 - 0.3, UP.y0 - 0.7], [UP.d0 - 0.3, UP.y0 + 0.75], [UP.d0 - 0.12, UP.y0 + 0.75], [UP.d0 - 0.12, UP.y0]];
  for (let r = 0; r < UP.rows; r++) {
    const y = UP.y0 + r * UP.rise;
    p.push([UP.d0 + (r + 1) * UP.depth, y]);
    if (r < UP.rows - 1) p.push([UP.d0 + (r + 1) * UP.depth, y + UP.rise]);
  }
  return p;
};
/** Abstand nach außen von der inneren Tribünenkante */
export const outside = (x: number, z: number) => {
  const dx = Math.abs(x) - (IX - R0);
  const dz = Math.abs(z) - (IZ - R0);
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - R0;
};

/** Höhenkarte für die langen Schatten: R feste Bauten, G Dach. Der niedrige Rang im Süden lässt die Abendsonne herein. */
let height: THREE.DataTexture | null = null;
export function heightMap(): THREE.DataTexture {
  if (height) return height;
  const n = 1024;
  const d = new Float32Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * MAP;
      const z = ((j + 0.5) / n - 0.5) * MAP;
      const o = outside(x, z);
      const south = z > IZ - R0;
      let h = 0;
      if (o >= 0) {
        const low = Math.min(LOW.rows - 1, Math.floor(o / LOW.depth));
        h = o < LOW.rows * LOW.depth ? LOW.y0 + low * LOW.rise : o < LOW_BACK + 0.6 ? 9 : 0;
        if (!south) {
          if (o >= UP.d0) h = UP.y0 + Math.min(UP.rows - 1, Math.floor((o - UP.d0) / UP.depth)) * UP.rise;
          if (o > BACK - 0.7) h = o < BACK + 0.9 ? 26 : 0;
        }
      }
      const k = (j * n + i) * 4;
      d[k] = h;
      d[k + 1] = !south && o > 5 && o < BACK + 1 ? 1 : 0;
      d[k + 3] = 1;
    }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return (height = t);
}

// ---------- Materialien ----------
export interface Mats {
  concrete: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  plastic: THREE.MeshStandardMaterial;
  ground: THREE.MeshStandardMaterial;
  detail: Record<'halm' | 'beton' | 'gummi' | 'metall' | 'leder' | 'stoff', { value: THREE.Texture }>;
}

const PITCH_GLSL = /* glsl */ `
uniform sampler2D tHalm, tGummi, tBeton;
float boxD(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
/** Abstand zur Mitte der nächsten Linie, Maße wie im Spiel */
float lines(vec2 p){
  vec2 a = abs(p);
  float d = abs(boxD(p, vec2(${HX.toFixed(2)}, ${HZ.toFixed(2)})));
  if (a.x < ${HX.toFixed(2)}) d = min(d, a.y);
  float r = length(p);
  d = min(d, abs(r - 7.0)); d = min(d, max(r - 0.16, 0.0));
  vec2 q = vec2(p.x, ${HZ.toFixed(2)} - a.y);
  d = min(d, abs(boxD(q - vec2(0.0, ${(PITCH.boxDepth / 2).toFixed(2)}), vec2(${(PITCH.boxW / 2).toFixed(2)}, ${(PITCH.boxDepth / 2).toFixed(2)}))));
  d = min(d, abs(boxD(q - vec2(0.0, 2.25), vec2(7.5, 2.25))));
  float s = length(q - vec2(0.0, 9.0));
  d = min(d, max(s - 0.16, 0.0));
  if (q.y > ${PITCH.boxDepth.toFixed(1)}) d = min(d, abs(s - 6.7));
  vec2 c = vec2(${HX.toFixed(2)}, ${HZ.toFixed(2)}) - a;
  if (c.x > 0.0 && c.y > 0.0) d = min(d, abs(length(c) - 1.0));
  return d;
}
float hole(vec2 p, vec2 c, vec2 r){ vec2 q = (p - c) / r; return exp(-dot(q, q)); }
/** Pfützen stehen nur neben dem Platz: Der Rasen selbst hat Drainage und wird bloß nass */
bool onTurf(vec2 p){ return abs(p.x) < 27.7 && abs(p.y) < 44.3; }
float puddle(vec2 p){
  if (onTurf(p)) return 0.0;
  float n = texture2D(tNoise, p / 43.0 + 0.13).r * 0.55 + texture2D(tNoise, p / 13.0).g * 0.45;
  return smoothstep(0.70, 0.76, n + 0.05);
}`;

const GROUND = /* glsl */ `
vec2 gp = lvPos.xz;
vec4 mac = texture2D(tNoise, gp / 47.0), mid = texture2D(tNoise, gp / 9.0 + 0.37);
float edge = uL > 1.5 ? (mid.b - 0.5) * 0.22 : 0.0;
float turf = step(max(abs(gp.x) - 27.62, abs(gp.y) - 44.25) + edge, 0.0);
float out0 = step(outsideD(gp), 0.4);
float stripe = step(0.5, fract((gp.y + ${HZ.toFixed(1)}) / ${((PITCH.L / 14) * 2).toFixed(3)}));
float ld = lines(gp);
float aa = max(lvPx * 0.7, 0.006);
if (uL < 1.5) {
  float ln = 1.0 - smoothstep(0.0675 - aa, 0.0675 + aa, ld);
  diffuseColor.rgb = turf > 0.5 ? mix(mix(vec3(0.062, 0.155, 0.026), vec3(0.05, 0.125, 0.02), stripe), vec3(0.8), ln) : out0 > 0.5 ? vec3(0.13, 0.035, 0.028) : vec3(0.07, 0.072, 0.078);
  roughnessFactor = 0.95;
} else if (turf > 0.5) {
  // Halme liegen je Bahn in Gegenrichtung: Gegen das Licht gekämmt wirken sie dunkler
  float lay = stripe * 2.0 - 1.0;
  vec2 hp = vec2(gp.x, gp.y * lay);
  float f1 = fine(lvPx, 0.55);
  vec4 h1 = texture2D(tHalm, hp * 0.55), h2 = texture2D(tHalm, hp.yx * vec2(0.21, 0.23) + 0.4), h3 = texture2D(tHalm, hp * 0.083);
  vec2 q = vec2(gp.x, ${HZ.toFixed(1)} - abs(gp.y));
  float play = 1.15 * hole(q, vec2(0.0, 1.0), vec2(5.4, 3.0)) + 0.8 * hole(q, vec2(0.0, 9.0), vec2(2.4, 2.0)) + 0.5 * hole(q, vec2(0.0, 11.5), vec2(11.0, 4.5)) + 0.62 * hole(gp, vec2(0.0), vec2(6.0, 4.5)) + 0.45 * exp(-pow((abs(gp.x) - 26.4) / 0.9, 2.0)) * smoothstep(0.35, 0.6, mac.g);
  float ragged = mid.g * 0.5 + mid.a * 0.3 + h1.a * 0.2 + (mac.r - 0.5) * 0.7;
  float worn = smoothstep(0.3, 0.95, play * 0.8 + (ragged - 0.5) * 1.5 * step(0.02, play) * min(1.0, play * 2.5) + 0.05);
  float mud = smoothstep(0.62, 1.02, play * 0.78 + (ragged - 0.5) * 2.1 * min(1.0, play * 1.6));
  vec3 V3 = normalize(cameraPosition - lvPos);
  float sheen = 0.5 + 0.5 * lay * clamp(V3.z * 1.5 + V3.x * 0.9, -1.0, 1.0) * 0.8;
  vec3 g0 = mix(vec3(0.026, 0.078, 0.014), vec3(0.046, 0.128, 0.022), sheen);
  g0 *= mix(1.0, 0.45 + h1.a * 1.25, 0.35 + 0.65 * f1) * (0.86 + h2.a * 0.26) * (0.86 + h3.a * 0.28);
  g0 = mix(g0, g0 * vec3(1.5, 1.08, 0.75), smoothstep(0.45, 0.85, mac.g) * 0.4);
  g0 *= 0.82 + mac.r * 0.36;
  vec3 straw = vec3(0.118, 0.122, 0.045) * (0.6 + h1.a * 0.8);
  vec4 er = texture2D(tBeton, gp * 0.33);
  vec3 earth = vec3(0.118, 0.094, 0.058) * (0.55 + er.a * 0.75) * (0.8 + mid.a * 0.4);
  vec3 alb = mix(mix(g0, straw, worn * 0.3), earth, mud * 0.22); // gepflegter Rasen: nur leicht abgespielt
  mud *= 0.22;
  // aufgesprühte Farbe sitzt auf den Halmen und ist dort dünner, wo viel gelaufen wird
  float ln = 1.0 - smoothstep(0.0675 - aa, 0.0675 + aa, ld + (mid.a - 0.5) * 0.02 + (h1.a - 0.5) * 0.045 * f1);
  ln *= mix(1.0, 0.45 + h1.a * 0.8, f1 * 0.7) * (1.0 - mud * 0.55);
  alb = mix(alb, vec3(0.80, 0.81, 0.76), clamp(ln, 0.0, 1.0) * 0.94);
  diffuseColor.rgb = alb;
  vec3 gr = vec3(h1.r * 2.0 - 1.0, 0.0, (h1.g * 2.0 - 1.0) * lay) * f1 * (1.0 - mud * 0.7) + vec3(er.r * 2.0 - 1.0, 0.0, er.g * 2.0 - 1.0) * mud * 1.2 * fine(lvPx, 0.33) + vec3(h2.g * 2.0 - 1.0, 0.0, h2.r * 2.0 - 1.0) * 0.12 * fine(lvPx, 0.22);
  normal = bump(vec3(0.0, 1.0, 0.0), gr, 0.66 * (1.0 - uWetV * 0.35));
  roughnessFactor = mix(0.93 - h1.a * 0.16, 0.98, mud);
  lvAO = mix(1.0, mix(0.45, 1.0, h1.b) * (0.62 + h1.a * 0.5), f1);
} else if (out0 > 0.5) {
  vec4 k = texture2D(tGummi, gp * 0.9), k2 = texture2D(tGummi, gp * 0.13 + 0.2);
  float f1 = fine(lvPx, 0.9);
  diffuseColor.rgb = vec3(0.095, 0.034, 0.026) * mix(1.0, 0.6 + k.a * 0.95, f1) * (0.75 + mac.r * 0.35 + k2.a * 0.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.10, 0.08), smoothstep(0.58, 0.8, mid.r + mac.b * 0.3 - 0.1) * 0.35);
  float seam = smoothstep(0.03 + aa, 0.03, abs(abs(gp.x) - 29.3)) * step(abs(gp.y), 45.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62), seam * (0.6 + mid.a * 0.4));
  normal = bump(vec3(0.0, 1.0, 0.0), vec3(k.r * 2.0 - 1.0, 0.0, k.g * 2.0 - 1.0) * f1, 0.8);
  roughnessFactor = 0.86;
  lvAO = mix(1.0, k.b, f1);
} else {
  vec4 k = texture2D(tBeton, gp * 0.21);
  diffuseColor.rgb = vec3(0.05, 0.051, 0.054) * (0.7 + k.a * 0.4 + mac.r * 0.3);
  normal = bump(vec3(0.0, 1.0, 0.0), vec3(k.r * 2.0 - 1.0, 0.0, k.g * 2.0 - 1.0) * fine(lvPx, 0.21), 0.7);
  roughnessFactor = 0.9;
}
float dampV = max(uWetV, 0.0);
if (dampV > 0.001 && uSnowV < 0.5) {
  float pu = puddle(gp) * smoothstep(0.35, 0.75, dampV);
  // Wasser zwischen den Halmen schluckt Licht: dunkler und satter
  float l0 = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
  diffuseColor.rgb = mix(diffuseColor.rgb, max(mix(vec3(l0), diffuseColor.rgb, 1.25), 0.0) * 0.62, dampV);
  // stellenweise nasser, ohne sichtbare Kante
  diffuseColor.rgb *= 1.0 - pu * 0.28 - turf * dampV * 0.16 * smoothstep(0.35, 0.75, mac.g * 0.7 + mac.r * 0.3);
  roughnessFactor = mix(mix(roughnessFactor, mix(0.62, 0.86, uNight), dampV * 0.7), 0.07, pu);
  normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, pu * 0.96));
  if (uL > 5.5) lvAO *= mix(1.0, 0.8, pu);
}
if (uSnowV > 0.001) {
  float dn = texture2D(tHalm, gp * 0.42).a * 0.45 + mid.g * 0.3 + mac.r * 0.25;
  float sn = smoothstep(0.0, 0.3, uSnowV * 1.25 - dn);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.81, 0.86), sn * 0.92);
  float ln2 = 1.0 - smoothstep(0.0675 - aa, 0.0675 + aa, ld);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.05, 0.04), ln2 * turf * smoothstep(0.35, 0.7, uSnowV));
  roughnessFactor = mix(roughnessFactor, 0.6, sn);
}`;
const OUTSIDE = `float outsideD(vec2 p){ vec2 d = abs(p) - vec2(${(IX - R0).toFixed(2)}, ${(IZ - R0).toFixed(2)}); return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - ${R0.toFixed(2)}; }`;
/** auch der Wasser-Durchgang braucht die Pfützen */
export const PUDDLE_GLSL = `${PITCH_GLSL}\n${OUTSIDE}`;

export function makeMats(): Mats {
  const T = (k: Parameters<typeof makeDetail>[0]) => ({ value: makeDetail(k, rand) as THREE.Texture });
  const detail = { halm: T('halm'), beton: T('beton'), gummi: T('gummi'), metall: T('metall'), leder: T('leder'), stoff: T('stoff') };
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const concrete = lit(std({ roughness: 0.9 }), {
    uniforms: { tBeton: detail.beton },
    pars: 'uniform sampler2D tBeton;',
    body: /* glsl */ `if (uL > 1.5) {
      vec3 g1, g2; float f1 = fine(lvPx, 0.55);
      vec4 a = tri(tBeton, lvPos, lvN, 0.8, g1), b = tri(tBeton, lvPos, lvN, 0.09, g2);
      vec4 m = texture2D(tNoise, lvPos.xz * 0.021 + lvPos.y * 0.013), s = texture2D(tNoise, vec2((lvPos.x + lvPos.z) * 0.16, lvPos.y * 0.028));
      diffuseColor.rgb *= mix(1.0, 0.62 + a.a * 0.6, f1) * (0.62 + b.a * 0.55) * (0.78 + m.r * 0.42);
      // Regenfahnen an senkrechten Flächen, Schmutz auf den Stufen
      diffuseColor.rgb *= 1.0 - (1.0 - abs(lvN.y)) * smoothstep(0.42, 0.75, s.g) * 0.42;
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.69, 0.62), smoothstep(0.5, 0.78, m.b) * abs(lvN.y));
      normal = bump(lvN, g1 * f1 + g2 * 0.7 * fine(lvPx, 0.09), 0.75);
      roughnessFactor = 0.96 - a.a * 0.16; lvAO = mix(1.0, a.b, f1) * mix(1.0, b.b, 0.6);
    }`,
  });
  const metal = lit(std({ roughness: 0.42, metalness: 0.25 }), {
    uniforms: { tMetall: detail.metall },
    pars: 'uniform sampler2D tMetall;',
    body: /* glsl */ `if (uL > 1.5) {
      vec3 g1; float f1 = fine(lvPx, 1.7);
      vec4 a = tri(tMetall, lvPos.yxz, lvN.yxz, 1.7, g1), m = texture2D(tNoise, lvPos.xz * 0.21 + lvPos.y * 0.17);
      float scar = smoothstep(0.62, 0.4, a.a) * f1;
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.82 + m.r * 0.3), vec3(0.24, 0.235, 0.23), scar * 0.75);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.11, 0.065), smoothstep(0.5, 0.0, lvPos.y) * smoothstep(0.35, 0.7, m.g) * 0.6);
      metalnessFactor = mix(metalnessFactor, 0.85, scar);
      normal = bump(lvN, g1.yxz * f1, 0.6); roughnessFactor = clamp(0.26 + m.b * 0.22 + scar * 0.2, 0.0, 1.0);
    }`,
  });
  const plastic = lit(std({ roughness: 0.55, side: THREE.DoubleSide }), {
    fast: true,
    body: 'if (uL > 1.5) { vec4 m = texture2D(tNoise, lvPos.xz * 0.35 + lvPos.y * 0.2); diffuseColor.rgb *= 0.78 + m.r * 0.4; roughnessFactor = 0.36 + m.g * 0.3; }',
  });
  const ground = lit(new THREE.MeshStandardMaterial({ roughness: 0.95 }), {
    uniforms: { tHalm: detail.halm, tGummi: detail.gummi, tBeton: detail.beton },
    pars: PUDDLE_GLSL,
    body: GROUND,
  });
  return { concrete, metal, plastic, ground, detail };
}

// ---------- Zuschauer und Sitze ----------
function seatGeometry(far: boolean): Part {
  // gebogene Schale: Lehne, Kehle, Sitzfläche, vordere Lippe (Blick nach -z)
  const prof: [number, number][] = far ? [[0.2, 0.78], [0.14, 0.4], [-0.24, 0.4]] : [[0.24, 0.8], [0.2, 0.6], [0.15, 0.45], [0.06, 0.4], [-0.16, 0.41], [-0.24, 0.45], [-0.27, 0.42]];
  const cols = far ? [-1, 1] : [-1, -0.75, 0, 0.75, 1];
  const pos: number[] = [];
  const idx: number[] = [];
  prof.forEach(([z, y], i) => cols.forEach((c) => pos.push(c * 0.225 * (i === 0 && !far && Math.abs(c) === 1 ? 0.82 : 1), y + (far ? 0 : Math.abs(c) ** 3 * 0.03), z - (far ? 0 : Math.abs(c) ** 3 * 0.035))));
  for (let i = 0; i + 1 < prof.length; i++) for (let c = 0; c + 1 < cols.length; c++) {
    const a = i * cols.length + c;
    idx.push(a, a + cols.length, a + 1, a + 1, a + cols.length, a + cols.length + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Mensch mit Kopf, Schultern, Armen. Attribut part: 0 Hemd, 1 Haut, 2 Haar, 3 Hose, 4 Schal */
/** ferne Zuschauer: nur noch Umriss und Farben, rund 50 Dreiecke */
function dotPerson(pose: 'klatscht' | 'jubelt' | 'schal' | 'steht'): Part {
  const parts: Part[] = [];
  const add = (g: THREE.BufferGeometry, part: number) => {
    const f = g.index ? g.toNonIndexed() : g;
    f.deleteAttribute('uv');
    f.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(f.getAttribute('position').count).fill(part), 1));
    parts.push(f as Part);
  };
  const tube3 = (a: THREE.Vector3, b: THREE.Vector3, r: number, part: number) => {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r, d.length(), 3, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    add(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), part);
  };
  add(new THREE.CylinderGeometry(0.17, 0.13, 0.84, 4, 1, true).scale(1, 1, 0.7).translate(0, 0.42, 0), 3);
  add(new THREE.CylinderGeometry(0.235, 0.17, 0.62, 5, 1).scale(1, 1, 0.62).translate(0, 1.13, 0), 0);
  add(new THREE.CylinderGeometry(0.09, 0.075, 0.2, 5, 1, true).translate(0, 1.61, -0.02), 1);
  add(new THREE.ConeGeometry(0.115, 0.12, 5, 1, true).translate(0, 1.76, 0), 2);
  for (const s of [-1, 1]) tube3(V(s * 0.215, 1.4, 0), pose === 'steht' ? V(s * 0.25, 0.86, -0.06) : pose === 'klatscht' ? V(s * 0.08, 1.28, -0.3) : V(s * 0.35, 1.88, -0.07), 0.05, pose === 'steht' ? 0 : 1);
  if (pose === 'schal') add(new THREE.BoxGeometry(0.9, 0.17, 0.02).translate(0, 1.82, -0.09), 4);
  const g = merge(parts);
  g.setAttribute('shade', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(1), 1));
  return g;
}

type RawFan = { n: number; pos: string; nrm: string; part: string; shade: string; idx: string };
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
/** Mensch aus fans.json (gebaut mit tools/build-human.py): fein rund 1160 Dreiecke, sonst 290 */
function personGeometry(pose: 'klatscht' | 'jubelt' | 'schal' | 'steht', far: boolean): Part {
  const f = (fanData as unknown as Record<string, RawFan[]>)[pose][far ? 1 : 0];
  const g = new THREE.BufferGeometry();
  const pos = Float32Array.from(new Int16Array(bytes(f.pos)), (v) => v / 10000);
  const part = Float32Array.from(new Uint8Array(bytes(f.part)));
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(bytes(f.nrm)), (v) => v / 127), 3));
  g.setAttribute('part', new THREE.BufferAttribute(part, 1));
  g.setAttribute('shade', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(bytes(f.shade)), (v) => v / 160), 1));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(f.idx)), 1));
  if (pose !== 'schal') return g;
  // Schal zwischen den Händen, in der Mitte leicht durchhängend
  let [n, y, z, x] = [0, 0, 0, 0];
  for (let i = 0; i < part.length; i++) if (part[i] === 1 && pos[i * 3 + 1] > 1.72) (n++, (y += pos[i * 3 + 1]), (z += pos[i * 3 + 2]), (x = Math.max(x, Math.abs(pos[i * 3]))));
  const s = new THREE.BoxGeometry(x * 2.1, 0.17, 0.02, far ? 2 : 8, 1, 1).translate(0, y / n, z / n - 0.03);
  const a = s.getAttribute('position');
  for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) - 0.07 * (1 - (a.getX(i) / x) ** 2));
  s.deleteAttribute('uv');
  s.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(a.count).fill(4), 1));
  s.setAttribute('shade', new THREE.Float32BufferAttribute(new Float32Array(a.count).fill(1), 1));
  return merge([g.toNonIndexed() as Part, s.toNonIndexed() as Part]);
}

/** Stücke von rund 18 m, damit alles außerhalb des Bildes gar nicht erst gezeichnet wird und ferne Stücke gröber sein dürfen */
interface Seat { p: Sample; d: number; y: number; row: number; up: boolean; near: boolean; t: number; sec: Section }
function blocks(list: Seat[]) {
  const out = new Map<string, Seat[]>();
  for (const q of list) {
    const n = Math.max(1, Math.round(q.sec.len / 18));
    const k = `${q.sec.name}/${q.up}/${Math.min(n - 1, Math.floor((q.t / q.sec.len) * n))}`;
    const have = out.get(k);
    if (have) have.push(q);
    else out.set(k, [q]);
  }
  return [...out.values()];
}
/** Netze von fein nach grob; world.ts wählt nach Größe im Bild */
export type Lods = THREE.BufferGeometry[];

export interface Built {
  group: THREE.Group;
  nearSide: THREE.Group;
  nets: { mesh: THREE.Mesh; base: Float32Array; end: number }[];
  crowd: THREE.InstancedMesh[];
  seats: THREE.InstancedMesh[];
  photographers: THREE.Mesh[];
  smoke: THREE.Vector3[];
  lamps: THREE.MeshBasicMaterial;
  emit: { uLamps: { value: number } };
}

export function buildWorld(kits: [Kit, Kit], mats: Mats, boards: THREE.Texture, screen: THREE.Texture, low: boolean): Built {
  const group = new THREE.Group();
  const nearSide = new THREE.Group();
  group.add(nearSide);
  const tmp = new THREE.Object3D();
  const c = new THREE.Color();
  const add = (g: Part, m: THREE.Material, to: THREE.Object3D = group, cast = false) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    to.add(mesh);
    return mesh;
  };
  const secs = sections();
  const emit = { uLamps: { value: 0 } };

  // Boden: nah ein feines Netz, nach außen immer gröber, ohne Lücken (gemeinsame Kanten).
  // Zwei Riesendreiecke wären im Tiefenbild um Zentimeter ungenau, dann fänden Pfützen und Teilchen den Rasen nicht.
  const cuts = [-2500, -900, -350, -160, -90];
  for (let v = -60; v <= 60; v += 5) cuts.push(v);
  cuts.push(...[90, 160, 350, 900, 2500]);
  const lawn = new THREE.PlaneGeometry(1, 1, cuts.length - 1, cuts.length - 1);
  const lp = lawn.getAttribute('position');
  for (let i = 0; i < lp.count; i++) lp.setXYZ(i, cuts[i % cuts.length], 0, cuts[Math.floor(i / cuts.length)]);
  const ln = lawn.getAttribute('normal');
  for (let i = 0; i < ln.count; i++) ln.setXYZ(i, 0, 1, 0);
  const floor = add(lawn, mats.ground);

  // ----- Ränge, Rückwände, Dach -----
  const led = glowing(new THREE.MeshBasicMaterial({ color: '#8fd8ff', toneMapped: false }), 1.2);
  const trim = lin(...(new THREE.Color(kits[0].shirt).multiplyScalar(0.16).toArray() as [number, number, number]));
  const seats: Seat[] = [];
  for (const s of secs) {
    const con: Part[] = [];
    const met: Part[] = [];
    const lo = lowProfile();
    con.push(sweep(s, [...lo.map(([d, y], i) => [d, y, i > 0 && i < 3 ? trim : undefined] as [number, number, RGB?]), [LOW_BACK - 0.6, 9], [LOW_BACK + 0.2, 9], [LOW_BACK + 0.2, 0]], CONCRETE));
    const place = (rows: number, d0: number, dep: number, y0: number, rise: number, up: boolean) => {
      for (let r = 0; r < rows; r++) {
        const grow = s.pts.length > 2 ? 1 + (d0 + (r + 0.5) * dep) / R0 : 1;
        const n = Math.floor((s.len * grow - 0.6) / 0.56);
        for (let i = 0; i < n; i++) {
          const t = ((i + 0.5) / n) * s.len;
          // Treppen: alle 17,5 m ein Aufgang von 1,2 m, dazu Mundlöcher
          const q = s.pts.length > 2 ? 9 : (t + 4) % 17.5;
          if (q < 1.25 || (up && r > 4 && r < 8 && q < 3.4)) continue;
          seats.push({ p: along(s, t), d: d0 + (r + 0.55) * dep, y: y0 + r * rise, row: r, up, near: up && s.near, t, sec: s });
        }
      }
    };
    place(LOW.rows, 0, LOW.depth, LOW.y0, LOW.rise, false);
    // Stufen der Aufgänge
    if (s.pts.length === 2)
      for (let t = 13.5; t < s.len; t += 17.5) {
        const p = along(s, t + 0.62);
        const yaw = Math.atan2(p.nx, p.nz);
        const stair = (rows: number, d0: number, dep: number, y0: number, rise: number) => {
          const g: Part[] = [];
          for (let r = 0; r < rows; r++) g.push(box(1.15, rise / 2, dep / 2, 0, y0 + r * rise + rise / 4 - 0.002, d0 + (r + 0.75) * dep, r % 1 ? CONCRETE : lin(0.46, 0.45, 0.42)));
          return merge(g).rotateY(yaw).translate(p.x, 0, p.z);
        };
        con.push(stair(LOW.rows - 1, 0, LOW.depth, LOW.y0, LOW.rise));
        if (s.upper) (s.near ? add(stair(UP.rows - 1, UP.d0, UP.depth, UP.y0, UP.rise), mats.concrete, nearSide) : con.push(stair(UP.rows - 1, UP.d0, UP.depth, UP.y0, UP.rise)));
      }
    // Geländer vor der ersten Reihe
    const rail = (d: number, y: number, h: number, list: Part[]) => {
      for (let i = 0; i + 1 < s.pts.length; i++) {
        const a = s.pts[i];
        const b = s.pts[i + 1];
        const P = (p: Sample, yy: number) => V(p.x + p.nx * d, yy, p.z + p.nz * d);
        for (const k of [1, 0.5]) list.push(tube(P(a, y + h * k), P(b, y + h * k), 0.028, STEEL, 6));
      }
      const n = Math.max(2, Math.round((s.len * (s.pts.length > 2 ? 1 + d / R0 : 1)) / 2.4));
      for (let i = 0; i <= n; i++) {
        const p = along(s, (i / n) * s.len);
        list.push(tube(V(p.x + p.nx * d, y, p.z + p.nz * d), V(p.x + p.nx * d, y + h, p.z + p.nz * d), 0.025, STEEL, 6));
      }
    };
    rail(-0.05, LOW.y0 + 0.1, 0.55, met);
    add(merge(con), mats.concrete);
    add(merge(met), mats.metal);
    if (!s.upper) continue;

    const to = s.near ? nearSide : group;
    const c2: Part[] = [];
    const m2: Part[] = [];
    const up = upProfile();
    c2.push(sweep(s, [...up.map(([d, y], i) => [d, y, i === 2 ? trim : undefined] as [number, number, RGB?]), [BACK - 0.8, ROOF_Y - 1], [BACK, ROOF_Y - 1], [BACK, 0]], CONCRETE));
    // Logen zwischen den Rängen: dunkles Glas mit Pfosten
    c2.push(sweep(s, [[LOW_BACK, 7.9], [LOW_BACK - 0.1, UP.y0 - 0.9]], lin(0.03, 0.045, 0.06)));
    rail(UP.d0 - 0.2, UP.y0 + 0.75, 0.4, m2);
    place(UP.rows, UP.d0, UP.depth, UP.y0, UP.rise, true);
    // Dach: leicht nach innen ansteigende Schale mit Unterseite und Trägern
    const F = 5;
    c2.push(sweep(s, [[BACK + 1, ROOF_Y - 0.6], [F, ROOF_Y + 0.6], [F, ROOF_Y + 1.1], [BACK + 1, ROOF_Y]].reverse() as [number, number][], lin(0.55, 0.57, 0.6)));
    c2.push(sweep(s, [[BACK + 1, ROOF_Y - 0.6], [F, ROOF_Y + 0.6]].reverse() as [number, number][], lin(0.3, 0.32, 0.35)));
    const n = s.pts.length > 2 ? 5 : Math.round(s.len / 7);
    for (let i = 0; i <= n; i++) {
      const p = along(s, (i / n) * s.len);
      const P = (d: number, y: number) => V(p.x + p.nx * d, y, p.z + p.nz * d);
      // Fachwerk unter dem Dach
      m2.push(tube(P(BACK, ROOF_Y - 3.4), P(F + 0.6, ROOF_Y + 0.1), 0.11, STEEL), tube(P(BACK - 0.2, ROOF_Y - 0.9), P(F + 0.4, ROOF_Y + 0.35), 0.09, STEEL));
      for (let k = 0; k < 7; k++) {
        const u = k / 7;
        const d0 = BACK - (BACK - F) * u;
        const d1 = BACK - (BACK - F) * (u + 1 / 14);
        const lowY = (d: number) => ROOF_Y - 3.4 + ((BACK - d) / (BACK - F - 0.6)) * 3.5;
        const topY = (d: number) => ROOF_Y - 0.9 + ((BACK - d) / (BACK - F - 0.4)) * 1.25;
        m2.push(tube(P(d0, topY(d0)), P(d1, lowY(d1)), 0.045, STEEL, 5), tube(P(d1, lowY(d1)), P(BACK - (BACK - F) * (u + 1 / 7), topY(BACK - (BACK - F) * (u + 1 / 7))), 0.045, STEEL, 5));
      }
      m2.push(tube(P(BACK + 1.1, 0), P(BACK + 0.6, ROOF_Y - 0.6), 0.32, lin(0.5, 0.52, 0.55), 10, 0.2));
    }
    add(merge(c2), mats.concrete, to);
    add(merge(m2), mats.metal, to);
    const strip = sweep(s, [[F - 0.06, ROOF_Y + 0.62], [F - 0.06, ROOF_Y + 0.8]], WHITE);
    const ribbon = sweep(s, [[UP.d0 - 0.36, UP.y0 - 0.05], [UP.d0 - 0.36, UP.y0 + 0.4]], WHITE);
    add(merge([strip, ribbon]), led, to);
  }
  // Schatten der Spieler reichen nie bis auf die Ränge, die langen Schatten kommen aus der Höhenkarte
  group.traverse((o) => {
    if (o !== floor) o.receiveShadow = false;
  });
  // Stirnseiten der hohen Tribünen
  const capUp: [number, number][] = [...upProfile(), [BACK, ROOF_Y - 1], [BACK, 0], [LOW_BACK + 0.2, 0], [LOW_BACK + 0.2, 8]];
  const caps = secs.filter((s) => s.name === 'O' || s.name === 'W');
  for (const s of caps) add(cap(s.pts[s.name === 'O' ? 1 : 0], capUp, CONCRETE, s.name === 'O' ? 1 : -1), mats.concrete, s.near ? nearSide : group);

  // ----- Sitze -----
  const seatCol = new THREE.Color(kits[0].shirt);
  const pick = low ? 0.5 : 1;
  const seatLods = [false, true].map((far) => {
    const g = seatGeometry(far);
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3));
    return g;
  });
  const seatMeshes: THREE.InstancedMesh[] = [];
  for (const list of blocks(seats)) {
    const { near } = list[0];
    const mesh = new THREE.InstancedMesh(seatLods[1], mats.plastic, list.length);
    mesh.userData.lods = seatLods;
    seatMeshes.push(mesh);
    list.forEach((q, i) => {
      tmp.position.set(q.p.x + q.p.nx * q.d, q.y, q.p.z + q.p.nz * q.d);
      tmp.rotation.set(0, Math.atan2(q.p.nx, q.p.nz) + (rand() - 0.5) * 0.03, 0);
      tmp.scale.setScalar(0.97 + rand() * 0.06);
      tmp.updateMatrix();
      mesh.setMatrixAt(i, tmp.matrix);
      const block = Math.floor((q.t + 4) / 17.5) + (q.up ? 1 : 0);
      c.copy(seatCol);
      if (block % 4 === 0) c.set('#b9bec6');
      else c.offsetHSL(0, 0, (rand() - 0.5) * 0.05);
      mesh.setColorAt(i, c.multiplyScalar(0.55 + rand() * 0.12));
    });
    (near ? nearSide : group).add(mesh);
  }

  // ----- Publikum -----
  const people = seats.filter(() => rand() < 0.88);
  for (let i = people.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [people[i], people[j]] = [people[j], people[i]];
  }
  const crowdMat = lit(new THREE.MeshLambertMaterial(), {
    fast: true,
    uniforms: { uJoy: U.uJoy },
    vertexPars: 'attribute float part, shade; attribute vec4 look; uniform float uTime, uJoy; varying vec3 vWear;',
    vertex: /* glsl */ `
      float ph = look.w;
      vWear = part < 0.5 ? instanceColor.rgb : part < 1.5 ? look.rgb : part < 2.5 ? vec3(0.02, 0.014, 0.01) * (0.5 + ph * 3.0) : part < 3.5 ? mix(vec3(0.02, 0.026, 0.05), vec3(0.09, 0.08, 0.07), fract(ph * 7.0)) : mix(instanceColor.rgb, vec3(0.8), step(0.5, fract(position.x * 3.0)));
      vWear *= shade;
      float hop = abs(sin(uTime * (4.0 + ph * 3.0) + ph * 6.28)) * uJoy;
      transformed.y += hop * (0.4 + ph);
      if (position.y > 1.0) transformed.x += sin(uTime * (1.2 + ph * 1.6) + ph * 20.0) * 0.045 * (position.y - 1.0) * (1.0 + uJoy * 4.0);`,
    pars: 'varying vec3 vWear;',
    body: `diffuseColor.rgb = vWear; if (uL > 1.5) { vec4 m = texture2D(tNoise, lvPos.xz * 0.9 + lvPos.y * 1.3); diffuseColor.rgb *= 0.86 + m.g * 0.26; }`,
  });
  const crowd: THREE.InstancedMesh[] = [];
  const poses = ['klatscht', 'jubelt', 'steht', 'schal'] as const;
  const bodies = poses.map((p) => [personGeometry(p, false), personGeometry(p, true), dotPerson(p)]);
  for (const block of blocks(people))
    poses.forEach((_, k) => {
      const list = block.filter((_q, i) => (i % 20 < 8 ? 0 : i % 20 < 13 ? 1 : i % 20 < 18 ? 2 : 3) === k);
      if (!list.length) return;
      const { near } = list[0];
      // je Stück eigene Farben, die Körper selbst liegen nur einmal im Speicher
      const lods = bodies[k].map((b) => {
        const g = new THREE.BufferGeometry();
        for (const [n, a] of Object.entries(b.attributes)) g.setAttribute(n, a);
        g.setIndex(b.index);
        return g;
      });
      const mesh = new THREE.InstancedMesh(lods[2], crowdMat, list.length);
      mesh.userData.lods = lods;
      const look = new Float32Array(list.length * 4);
      list.forEach((q, i) => {
        const x = q.p.x + q.p.nx * (q.d - 0.1);
        const z = q.p.z + q.p.nz * (q.d - 0.1);
        tmp.position.set(x, q.y, z);
        // Blick zum Spielfeld, Kopf leicht zum Ball: jeder steht etwas anders
        tmp.rotation.set((rand() - 0.5) * 0.08, Math.atan2(x * 0.9, z * 0.75) + (rand() - 0.5) * 0.5, (rand() - 0.5) * 0.08);
        const h = 0.9 + rand() * 0.19;
        tmp.scale.set(h * (0.92 + rand() * 0.2), h, h);
        tmp.updateMatrix();
        mesh.setMatrixAt(i, tmp.matrix);
        const kit = kits[rand() < Math.max(0.06, Math.min(0.94, 0.5 + z / 40)) ? 0 : 1];
        const r = rand();
        c.set(r < 0.46 ? kit.shirt : r < 0.6 ? kit.sleeve : ['#2c3557', '#cfd3da', '#5a5f6b', '#171a22', '#7b6b55', '#3d5870', '#e4dccb', '#6e2230'][Math.floor(rand() * 8)]);
        mesh.setColorAt(i, c.multiplyScalar(0.5 + rand() * 0.3));
        c.set(SKIN[Math.floor(rand() * SKIN.length)]);
        look.set([c.r * 0.85, c.g * 0.85, c.b * 0.85, rand()], i * 4);
      });
      const tint = new THREE.InstancedBufferAttribute(look, 4);
      for (const g of lods) g.setAttribute('look', tint);
      mesh.count = Math.floor(list.length * pick);
      crowd.push(mesh);
      (near ? nearSide : group).add(mesh);
    });

  const { nets } = buildGoals(group, mats);
  const photographers = buildSidelines(group, mats, kits, boards, add);
  // von hier steigt nach Toren farbiger Rauch auf
  const smoke = seats.filter((q) => !q.up && q.row === 2).filter((_, i) => i % 7 === 3).map((q) => V(q.p.x + q.p.nx * q.d, q.y + 1.9, q.p.z + q.p.nz * q.d));
  const lamps = buildTowers(group, mats, emit);
  buildScreen(group, mats, screen);
  buildCity(group, emit, low);
  return { group, nearSide, nets, crowd, seats: seatMeshes, photographers, smoke, lamps, emit };
}

/** Netz als gerechnete Maschen: bleibt scharf und flimmert in der Ferne nicht */
function netMaterial(cells: number, strength: number) {
  return lit(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, transparent: true, side: THREE.DoubleSide, depthWrite: false }), {
    vertexPars: 'attribute vec2 mesh; varying vec2 vMesh;',
    vertex: 'vMesh = mesh;',
    pars: 'varying vec2 vMesh;',
    body: /* glsl */ `
      vec2 mq = vMesh * ${cells.toFixed(1)}, mw = fwidth(mq) + 1e-4;
      vec2 md = abs(fract(mq - 0.5) - 0.5);
      float r0 = 0.045;
      // Fäden dünner als ein Bildpunkt werden blasser statt zu flackern
      vec2 ma = clamp((r0 + mw * 0.6 - md) / (mw * 1.2), 0.0, 1.0) * min(vec2(1.0), (2.0 * r0) / mw + 0.12);
      diffuseColor.a = max(ma.x, ma.y) * ${strength.toFixed(2)};
      diffuseColor.rgb = vec3(0.8);`,
  });
}

function buildGoals(group: THREE.Group, mats: Mats) {
  const { goalW, goalH } = PITCH;
  const nets: Built['nets'] = [];
  const net = netMaterial(8, 0.95);
  const safety = netMaterial(6, 0.07);
  const sheet = (nu: number, nv: number, f: (u: number, v: number) => [number, number, number], lu: number, lv: number) => {
    const g = new THREE.PlaneGeometry(1, 1, nu, nv);
    const p = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    const m = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, ...f(uv.getX(i), uv.getY(i)));
      m.set([uv.getX(i) * lu, uv.getY(i) * lv], i * 2);
    }
    g.setAttribute('mesh', new THREE.BufferAttribute(m, 2));
    g.computeVertexNormals();
    return g;
  };
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    g.position.z = side * HZ;
    const hw = goalW / 2 + 0.05;
    const parts: Part[] = [];
    const T = 1.15;
    const D = 1.7;
    // Pfosten und Latte aus einem Rohr mit runden Ecken
    const r = 0.06;
    const bend = 0.09;
    parts.push(tube(V(-hw, -0.05, 0), V(-hw, goalH - bend, 0), r, WHITE, 24), tube(V(hw, -0.05, 0), V(hw, goalH - bend, 0), r, WHITE, 24), tube(V(-hw + bend, goalH, 0), V(hw - bend, goalH, 0), r, WHITE, 24));
    for (const s of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([V(s * hw, goalH - bend, 0), V(s * (hw - bend * 0.3), goalH - bend * 0.3, 0), V(s * (hw - bend), goalH, 0)]);
      parts.push(tint(new THREE.TubeGeometry(curve, 8, r, 24), WHITE));
      // Bügel hinten halten das Netz, Bodenrohr dahinter
      const k: RGB = lin(0.5, 0.51, 0.53);
      parts.push(tube(V(s * hw, goalH, 0), V(s * hw, goalH - 0.04, side * T), 0.022, k, 10), tube(V(s * hw, goalH - 0.04, side * T), V(s * hw, 0.03, side * D), 0.022, k, 10), tube(V(s * hw, 0.03, 0), V(s * hw, 0.03, side * D), 0.022, k, 10));
      parts.push(tint(new THREE.CylinderGeometry(0.1, 0.11, 0.025, 20).translate(s * hw, 0.012, 0), k));
    }
    parts.push(tube(V(-hw, 0.03, side * D), V(hw, 0.03, side * D), 0.022, lin(0.5, 0.51, 0.53), 10));
    const frame = new THREE.Mesh(merge(parts), mats.metal);
    frame.castShadow = frame.receiveShadow = true;
    g.add(frame);
    const sag = (u: number, v: number) => Math.sin(u * Math.PI * 6) ** 2 * 0.035 * v;
    const back = new THREE.Mesh(sheet(48, 20, (u, v) => [(u - 0.5) * 2 * hw, 0.03 + v * (goalH - 0.07), side * (D + (T - D) * v) - side * Math.sin(v * Math.PI) * 0.1], goalW, goalH), net);
    const roof = new THREE.Mesh(sheet(48, 6, (u, v) => [(u - 0.5) * 2 * hw, goalH - 0.02 - sag(u, Math.sin(v * Math.PI)) - Math.sin(v * Math.PI) * 0.07, side * T * v], goalW, T), net);
    g.add(back, roof);
    for (const s of [-1, 1]) g.add(new THREE.Mesh(sheet(8, 12, (u, v) => [s * (hw + 0.005), 0.03 + v * (goalH - 0.07), side * u * (D + (T - D) * v)], D, goalH), net));
    // hohes Fangnetz über der Bande: deshalb prallen hohe Bälle hier ab
    g.add(new THREE.Mesh(sheet(1, 1, (u, v) => [(u - 0.5) * (PITCH.W + 1), goalH + 0.1 + v * 6, side * 0.3], PITCH.W + 1, 6), safety));
    back.renderOrder = 1;
    nets.push({ mesh: back, base: (back.geometry.getAttribute('position').array as Float32Array).slice(), end: side });
    group.add(g);
  }
  return { nets };
}

type Add = (g: Part, m: THREE.Material, to?: THREE.Object3D, cast?: boolean) => THREE.Mesh;
function buildSidelines(group: THREE.Group, mats: Mats, kits: [Kit, Kit], boards: THREE.Texture, add: Add): THREE.Mesh[] {
  // LED-Banden: Kästen von 2 m mit Rahmen, Füßen und eigener Anzeige; Lage wie bisher, dort prallt der Ball ab
  const face = glowing(new THREE.MeshBasicMaterial({ map: boards, toneMapped: false }), 1);
  const cab: Part[] = [];
  const panel = (len: number, x: number, z: number, yaw: number) => {
    const g = new THREE.PlaneGeometry(len, 0.82).translate(0, 0.52, 0.085);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 16);
    const m = new THREE.Mesh(g, face);
    m.position.set(x, 0, z);
    m.rotation.y = yaw;
    group.add(m);
    const n = Math.max(1, Math.round(len / 2));
    const w = len / n;
    const e = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) * w - len / 2;
      cab.push(box(w - 0.02, 0.92, 0.14, a, 0.52, 0, DARK, 0.025).applyMatrix4(e));
      for (const s of [-1, 1]) cab.push(box(0.05, 0.05, 0.5, a + s * w * 0.38, 0.03, -0.16, DARK).applyMatrix4(e), tube(V(a + s * w * 0.38, 0.05, -0.38), V(a + s * w * 0.38, 0.75, -0.07), 0.018, STEEL, 6).applyMatrix4(e));
    }
  };
  for (const s of [-1, 1]) {
    panel(PITCH.L + 1, s * (HX + 0.35), 0, (-s * Math.PI) / 2);
    const len = (PITCH.W - PITCH.goalW) / 2 - 0.1;
    for (const h of [-1, 1]) panel(len, h * (PITCH.goalW / 2 + 0.1 + len / 2), s * (HZ + 0.25), s > 0 ? Math.PI : 0);
  }
  add(merge(cab), mats.metal);

  // Eckfahnen: Stange mit Fuß, wehendes Tuch
  const poles: Part[] = [];
  const cloths: Part[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = sx * HX;
      const z = sz * HZ;
      poles.push(tube(V(x, 0, z), V(x, 1.52, z), 0.016, lin(0.75, 0.68, 0.1), 10), tint(new THREE.SphereGeometry(0.028, 10, 8).translate(x, 1.54, z), WHITE), tube(V(x, 0, z), V(x, 0.12, z), 0.03, DARK, 10));
      cloths.push(new THREE.PlaneGeometry(0.42, 0.32, 10, 5).translate(x + 0.225, 1.35, z));
    }
  add(merge(poles), mats.metal, group, true);
  const flag = merge(cloths);
  const root = new Float32Array(flag.getAttribute('position').count);
  const uvs = flag.getAttribute('uv');
  for (let i = 0; i < root.length; i++) root[i] = uvs.getX(i);
  flag.setAttribute('root', new THREE.BufferAttribute(root, 1));
  add(flag, lit(new THREE.MeshStandardMaterial({ color: '#ff5a1f', side: THREE.DoubleSide, roughness: 0.8 }), {
    vertexPars: 'attribute float root; uniform float uTime;',
    vertex: 'transformed.z += sin(root * 7.0 - uTime * 7.0 + position.x) * 0.07 * root; transformed.y -= root * root * 0.05;',
  }), group, true);

  // Trainerbänke: gebogenes Acryldach mit Spanten, Schalensitze, Ersatzspieler
  const glass = lit(new THREE.MeshStandardMaterial({ color: '#a9c6d8', transparent: true, opacity: 0.26, roughness: 0.06, metalness: 0, side: THREE.DoubleSide, depthWrite: false }));
  const N = 9;
  for (const sz of [-1, 1]) {
    const g = new THREE.Group();
    const arc = (a: number, z: number) => V(-0.15 - Math.cos(a) * 1.15, 0.25 + Math.sin(a) * 1.75, z);
    const A = [-0.12, 0.35, 0.75, 1.1, 1.45, 1.85];
    const ribs: Part[] = [];
    for (let i = 0; i <= 5; i++) for (let k = 0; k + 1 < A.length; k++) ribs.push(tube(arc(A[k], (i / 5 - 0.5) * N), arc(A[k + 1], (i / 5 - 0.5) * N), 0.035, lin(0.6, 0.62, 0.65), 8));
    for (const k of [0, 2, 5]) ribs.push(tube(arc(A[k], -N / 2), arc(A[k], N / 2), 0.03, lin(0.6, 0.62, 0.65), 8));
    ribs.push(box(1.5, 0.1, N, -0.35, 0.05, 0, DARK, 0.03));
    const shell = new THREE.PlaneGeometry(1, 1, 24, 1);
    const p = shell.getAttribute('position');
    const uv = shell.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      const q = arc(-0.12 + uv.getX(i) * 1.97, (uv.getY(i) - 0.5) * N);
      p.setXYZ(i, q.x, q.y, q.z);
    }
    shell.computeVertexNormals();
    const skin: Part[] = [];
    const kit = kits[sz > 0 ? 0 : 1];
    for (let i = 0; i < 9; i++) {
      const z = (i - 4) * 0.92;
      skin.push(box(0.5, 0.11, 0.56, -0.42, 0.5, z, DARK, 0.05), box(0.13, 0.85, 0.56, -0.74, 0.92, z, DARK, 0.06));
      if (i === 4) continue;
      const shirt = i < 2 ? '#262b38' : kit.shirt;
      const tone = SKIN[(i * 2 + 1) % SKIN.length];
      const L = (r: number, a: THREE.Vector3, b: THREE.Vector3, k: RGB | string, r2 = r) => skin.push(tube(a, b, r, k, 8, r2));
      L(0.17, V(-0.52, 0.58, z), V(-0.5, 1.12, z), shirt, 0.21);
      skin.push(tint(new THREE.SphereGeometry(0.11, 12, 9).scale(0.95, 1.2, 0.88).translate(-0.45, 1.37, z), tone), tint(new THREE.SphereGeometry(0.115, 12, 6, 0, 7, 0, 1.6).translate(-0.47, 1.4, z), '#1d140e'));
      for (const s of [-1, 1]) {
        L(0.055, V(-0.48, 1.06, z + s * 0.2), V(-0.3, 0.84, z + s * 0.24), shirt);
        L(0.04, V(-0.3, 0.84, z + s * 0.24), V(-0.08, 0.76, z + s * 0.1), tone);
        L(0.085, V(-0.48, 0.63, z + s * 0.1), V(-0.02, 0.62, z + s * 0.12), '#12151d', 0.07);
        L(0.06, V(-0.02, 0.62, z + s * 0.12), V(0.02, 0.16, z + s * 0.12), i < 2 ? '#12151d' : tone, 0.045);
        skin.push(box(0.27, 0.09, 0.1, 0.08, 0.14, z + s * 0.12, '#d8dade', 0.03));
      }
    }
    g.position.set(-(HX + 2.35), 0, sz * 11);
    add(merge(ribs), mats.metal, g, true);
    add(merge(skin), mats.plastic, g, true);
    add(shell, glass, g).renderOrder = 2;
    group.add(g);
  }
  // Fotografen hinter den Torbanden, je Tor ein Stück in fein und grob
  const out: THREE.Mesh[] = [];
  for (const sz of [-1, 1]) {
    const near: Part[] = [];
    const far: Part[] = [];
    for (let i = 0; i < 9; i++) {
      const x = (i < 5 ? -1 : 1) * (6 + (i % 5) * 2.6 + rand());
      const z = sz * (HZ + 1.35 + rand() * 0.3);
      // Blick zum Feld, leicht zum Tor hin gedreht
      const m = new THREE.Matrix4().makeRotationY((sz > 0 ? 0 : Math.PI) + sz * Math.sign(x) * (0.15 + (i % 3) * 0.1)).setPosition(x, 0, z);
      const kind = i % 2 ? 'knie' : 'hocker';
      const look = [['#1d222c', '#5a5f6b', '#2c3557'][i % 3], SKIN[(i * 2 + 1) % SKIN.length], '#0d0906', ['#171b25', '#3a3a38'][i % 2], '#0b0c0f', '#c8ccd0', '#101a3a', '#b9b9b0', i % 3 === 2 ? '#d8641e' : '#b9c832', ['#1b2440', '#7b1f2b'][(i >> 1) % 2]];
      near.push(photographer(kind, 0, look).applyMatrix4(m));
      far.push(photographer(kind, 1, look).applyMatrix4(m));
    }
    const mesh = add(merge(far), mats.plastic, group, true);
    mesh.userData.lods = [merge(near), mesh.geometry];
    out.push(mesh);
  }
  return out;
}

type RawPhoto = { pos: string; nrm: string; part: string; shade: string; idx: string };
/** Fotograf aus tools/build-foto.py; look: Farben für Shirt, Haut, Haar, Hose, Gerät, Leuchtstreifen, Linse, Objektiv, Weste, Mütze */
function photographer(kind: 'hocker' | 'knie', lod: 0 | 1, look: string[]): Part {
  const f = (photoData as unknown as Record<string, RawPhoto[]>)[kind][lod];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(f.pos)), (v) => v / 10000), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(bytes(f.nrm)), (v) => v / 127), 3));
  const part = new Uint8Array(bytes(f.part));
  const shade = new Uint8Array(bytes(f.shade));
  const pal = look.map((c) => new THREE.Color(c));
  const a = new Float32Array(part.length * 3);
  part.forEach((p, i) => pal[p].toArray(a, i * 3));
  for (let i = 0; i < a.length; i++) a[i] *= 0.35 + 0.75 * (shade[Math.floor(i / 3)] / 255);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(f.idx)), 1));
  return g.toNonIndexed() as Part;
}

function buildTowers(group: THREE.Group, mats: Mats, emit: Built['emit']) {
  const parts: Part[] = [];
  const lens: Part[] = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const cx = sx * (IX + BACK + 1);
      const cz = sz * (IZ + BACK - 1);
      const H = 44;
      const half = (y: number) => 2.1 - (y / H) * 1.25;
      const P = (i: number, y: number) => V(cx + [1, 1, -1, -1][i % 4] * half(y), y, cz + [1, -1, -1, 1][i % 4] * half(y));
      const steps = 10;
      for (let k = 0; k < steps; k++) {
        const y0 = (k / steps) * H;
        const y1 = ((k + 1) / steps) * H;
        for (let i = 0; i < 4; i++) parts.push(tube(P(i, y0), P(i, y1), 0.16, STEEL, 8), tube(P(i, y1), P(i + 1, y1), 0.07, STEEL, 6), tube(P(i, y0), P(i + 1, y1), 0.06, STEEL, 6), tube(P(i + 1, y0), P(i, y1), 0.06, STEEL, 6));
      }
      // Kopf: Rahmen mit 5 x 6 Strahlern, zum Feld geneigt
      const m = new THREE.Matrix4().lookAt(V(cx, H + 3, cz), V(0, 0, 0), V(0, 1, 0)).setPosition(cx, H + 3, cz);
      const head: Part[] = [];
      for (let r = 0; r < 6; r++) {
        head.push(tube(V(-4.2, (r - 2.5) * 1.25 - 0.55, 0.15), V(4.2, (r - 2.5) * 1.25 - 0.55, 0.15), 0.06, STEEL, 6));
        for (let q = 0; q < 5; q++) {
          const x = (q - 2) * 1.7;
          const y = (r - 2.5) * 1.25;
          head.push(tint(new THREE.CylinderGeometry(0.52, 0.34, 0.5, 16).rotateX(-Math.PI / 2).translate(x, y, 0), DARK));
          lens.push(tint(new THREE.CircleGeometry(0.46, 18).rotateY(Math.PI).translate(x, y, -0.26), WHITE).applyMatrix4(m));
        }
      }
      for (const x of [-4.2, 4.2]) head.push(tube(V(x, -3.9, 0.15), V(x, 3.6, 0.15), 0.08, STEEL, 6));
      parts.push(...head.map((g) => g.applyMatrix4(m)));
    }
  const metal = new THREE.Mesh(merge(parts), mats.metal);
  metal.receiveShadow = true;
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, emit);
    sh.fragmentShader = 'uniform float uLamps;\n' + sh.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = mix(vec3(0.22, 0.24, 0.27), vec3(30.0, 32.0, 36.0), uLamps);');
  };
  group.add(metal, new THREE.Mesh(merge(lens), mat));
  return mat;
}

function buildScreen(group: THREE.Group, mats: Mats, screen: THREE.Texture) {
  // Anzeigetafel auf dem Dach der Gegentribüne
  const z = -(IZ + 5.6);
  const y = ROOF_Y + 5.4;
  const f: Part[] = [box(22.8, 8.9, 0.7, 0, y, z - 0.42, DARK, 0.12)];
  for (const x of [-9, -3, 3, 9]) f.push(tube(V(x, ROOF_Y + 0.6, z - 3.4), V(x, y + 3, z - 0.8), 0.12, STEEL), tube(V(x, ROOF_Y + 0.6, z - 0.4), V(x, y - 4, z - 0.4), 0.12, STEEL));
  group.add(new THREE.Mesh(merge(f), mats.metal));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(22, 8.25), glowing(new THREE.MeshBasicMaterial({ map: screen, toneMapped: false, fog: false }), 1.3));
  m.position.set(0, y, z);
  group.add(m);
}

function buildCity(group: THREE.Group, emit: Built['emit'], low: boolean) {
  const list: { x: number; z: number; w: number; d: number; h: number; yaw: number }[] = [];
  const rows = low ? 260 : 560;
  for (let i = 0; i < rows * 3 && list.length < rows; i++) {
    const a = rand() * Math.PI * 2;
    const r = 125 + rand() ** 1.4 * 620;
    // Innenstadt hinter dem offenen Tor, dort stehen die hohen Häuser
    const down = Math.max(0, Math.cos(a - 1.2)) ** 6 * Math.exp(-(((r - 420) / 170) ** 2));
    const h = 9 + rand() ** 2 * 24 + down * (30 + rand() * 105);
    const w = 11 + rand() * 17 + down * 8;
    const d = 11 + rand() * 15 + down * 8;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (list.some((o) => Math.hypot(o.x - x, o.z - z) < (o.w + w) * 0.6)) continue;
    list.push({ x, z, w, d, h, yaw: Math.round(rand() * 6) * 0.26 });
  }
  const mat = lit(new THREE.MeshStandardMaterial({ roughness: 0.8 }), {
    uniforms: emit,
    vertexPars: 'varying vec3 vB; varying vec3 vBn; varying float vId;',
    vertex: 'vec3 sz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vB = position * sz; vBn = normal; vId = fract(instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.71);',
    pars: 'varying vec3 vB, vBn; varying float vId; uniform float uLamps;',
    body: /* glsl */ `
      if (abs(vBn.y) < 0.5) {
        vec2 fc = vec2(abs(vBn.x) > 0.5 ? vB.z : vB.x, vB.y);
        vec2 cell = vec2(2.6 + vId * 1.4, 3.2);
        vec2 q = fc / cell, id = floor(q), f = fract(q);
        vec2 fw = fwidth(q);
        vec2 ed = smoothstep(vec2(0.16, 0.24) - fw, vec2(0.16, 0.24) + fw, f) * smoothstep(vec2(0.16, 0.18) - fw, vec2(0.16, 0.18) + fw, 1.0 - f);
        float win = mix(ed.x * ed.y, 0.38, clamp(max(fw.x, fw.y) * 1.4 - 0.4, 0.0, 1.0));
        float h = fract(sin(dot(id + vId * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
        if (uL > 1.5) { vec4 m = texture2D(tNoise, fc * 0.03 + vId); diffuseColor.rgb *= 0.7 + m.r * 0.5; diffuseColor.rgb *= 0.86 + 0.14 * step(0.04, f.y); }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.045, 0.06), win * 0.9);
        roughnessFactor = mix(roughnessFactor, 0.12, win * step(1.5, uL));
        totalEmissiveRadiance += win * step(0.62, h) * uLamps * mix(vec3(1.0, 0.72, 0.4), vec3(0.75, 0.85, 1.0), step(0.93, h)) * (0.5 + fract(h * 31.0)) * 0.45;
      }`,
  });
  const mesh = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.012).translate(0, 0.5, 0), mat, list.length);
  const tops: THREE.Matrix4[] = [];
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  const tones = ['#b9a58c', '#a5968a', '#8d8f94', '#c4bcae', '#94705c', '#7f8b96', '#b08a6c'];
  list.forEach((b, i) => {
    o.position.set(b.x, 0, b.z);
    o.rotation.set(0, b.yaw, 0);
    o.scale.set(b.w, b.h, b.d);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, c.set(tones[i % tones.length]).multiplyScalar(0.55 + rand() * 0.35));
    // Dachaufbauten: Aufzugshaus, Lüfter, Antenne
    for (let k = 0; k < 2 + (b.h > 50 ? 2 : 0); k++) {
      const q = new THREE.Matrix4().makeRotationY(b.yaw).setPosition(b.x, 0, b.z);
      const s = k === 3 ? [0.5, 9 + rand() * 9, 0.5] : [b.w * (0.15 + rand() * 0.25), 1.4 + rand() * 2.6, b.d * (0.15 + rand() * 0.25)];
      tops.push(q.multiply(new THREE.Matrix4().makeScale(s[0], s[1], s[2]).setPosition((rand() - 0.5) * b.w * 0.55, b.h, (rand() - 0.5) * b.d * 0.55)));
    }
  });
  const roofMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), lit(new THREE.MeshStandardMaterial({ color: '#77736d', roughness: 0.9 })), tops.length);
  tops.forEach((m, i) => roofMesh.setMatrixAt(i, m));
  mesh.frustumCulled = roofMesh.frustumCulled = false;
  group.add(mesh, roofMesh);

  // Bäume rund ums Stadion: Stamm und unregelmäßige Krone
  const T = low ? 120 : 340;
  const crown = new THREE.IcosahedronGeometry(1, 2);
  const p = crown.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const v = V(p.getX(i), p.getY(i), p.getZ(i));
    const k = 0.82 + 0.3 * Math.abs(Math.sin(v.x * 5.1 + 1) * Math.sin(v.y * 4.3) * Math.sin(v.z * 5.7 + 2)) + 0.1 * Math.sin(v.x * 11) * Math.sin(v.z * 13);
    p.setXYZ(i, v.x * k, v.y * k * 1.1, v.z * k);
  }
  crown.computeVertexNormals();
  const leaves = new THREE.InstancedMesh(crown, lit(new THREE.MeshStandardMaterial({ roughness: 0.95 }), { body: 'if (uL > 1.5) { vec4 m = texture2D(tNoise, lvPos.xz * 0.5 + lvPos.y * 0.37); diffuseColor.rgb *= 0.35 + m.a * 1.3; lvAO = 0.4 + m.a * 0.7; }' }), T);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.26, 4, 7).translate(0, 2, 0), lit(new THREE.MeshStandardMaterial({ color: '#4b3a2a', roughness: 1 })), T);
  for (let i = 0; i < T; i++) {
    const a = rand() * Math.PI * 2;
    const r = 1.05 + rand() * 0.45;
    const s = 2 + rand() * 1.9;
    o.position.set(Math.cos(a) * 82 * r, 0, Math.sin(a) * 90 * r);
    o.rotation.set(0, rand() * 7, 0);
    o.scale.setScalar(s / 2.6);
    o.updateMatrix();
    trunks.setMatrixAt(i, o.matrix);
    o.position.y = 3.2 * (s / 2.6) + s * 0.75;
    o.scale.set(s, s * (0.9 + rand() * 0.4), s);
    o.updateMatrix();
    leaves.setMatrixAt(i, o.matrix);
    leaves.setColorAt(i, c.setRGB(0.045 + rand() * 0.04, 0.085 + rand() * 0.05, 0.022));
  }
  leaves.frustumCulled = trunks.frustumCulled = false;
  group.add(leaves, trunks);
}

// ---------- Ball: 12 Fünfecke, 20 Sechsecke ----------
const PHI = (1 + Math.sqrt(5)) / 2;
function panels() {
  const pent: THREE.Vector3[] = [];
  for (const a of [-1, 1]) for (const b of [-PHI, PHI]) pent.push(V(0, a, b), V(a, b, 0), V(b, 0, a));
  const hex: THREE.Vector3[] = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    for (const d of [-1, 1]) hex.push(V(a, b, d));
    hex.push(V(a / PHI, 0, b * PHI), V(0, b * PHI, a / PHI), V(b * PHI, a / PHI, 0));
  }
  pent.forEach((v) => v.normalize());
  hex.forEach((v) => v.normalize());
  return { pent, hex };
}
/** Abstände der Flächen eines Fußballkörpers mit Kante 1 (Umkugel 2,478) */
const DP = 2.3274;
const DH = 2.2673;
export function ballGeometry(detail: number): THREE.BufferGeometry {
  const { pent, hex } = panels();
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let a = 0;
    let b = 0;
    for (const [list, d] of [[pent, DP], [hex, DH]] as const) for (const c of list) {
      const k = v.dot(c) / d;
      if (k > a) [a, b] = [k, a];
      else if (k > b) b = k;
    }
    // Naht: schmale Rille, die Felder dazwischen wölben sich leicht
    const e = (a - b) / a;
    v.multiplyScalar(0.21 * (1 - 0.026 * Math.exp(-((e / 0.012) ** 2)) + 0.004 * Math.min(1, e * 8)));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // aus lauter Einzeldreiecken wieder ein glattes Netz machen
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const seen = new Map<string, number>();
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
    if (!seen.has(key)) {
      seen.set(key, pos.length / 3);
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
    }
    idx.push(seen.get(key)!);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}
export function ballMaterial(mats: Mats) {
  const { pent, hex } = panels();
  const arr = (l: THREE.Vector3[]) => l.map((v) => `vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`).join(',');
  return lit(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.42 }), {
    uniforms: { tLeder: mats.detail.leder },
    vertexPars: 'varying vec3 vO;',
    vertex: 'vO = position;',
    pars: `varying vec3 vO; uniform sampler2D tLeder; const vec3 PE[12] = vec3[12](${arr(pent)}); const vec3 HX[20] = vec3[20](${arr(hex)});`,
    body: /* glsl */ `
      vec3 o = normalize(vO); float ka = 0.0, kb = 0.0, five = 0.0; vec3 ca = o;
      for (int i = 0; i < 12; i++) { float k = dot(o, PE[i]) / ${DP}; if (k > ka) { kb = ka; ka = k; five = 1.0; ca = PE[i]; } else if (k > kb) kb = k; }
      for (int i = 0; i < 20; i++) { float k = dot(o, HX[i]) / ${DH}; if (k > ka) { kb = ka; ka = k; five = 0.0; ca = HX[i]; } else if (k > kb) kb = k; }
      float e = (ka - kb) / ka, ew = max(fwidth(e), 0.0008);
      float seam = 1.0 - smoothstep(0.004, 0.011 + ew, e);
      vec3 tone = diffuse;
      diffuseColor.rgb = mix(tone * 0.8, vec3(0.018, 0.022, 0.035), five);
      diffuseColor.rgb *= 1.0 - seam * 0.72;
      if (uL > 1.5) {
        vec3 g1; vec3 lp = vO * 4.6; vec4 a = tri(tLeder, lp, o, 1.0, g1);
        vec4 m = tri(tNoise, lp, o, 0.55, g1); g1 *= 0.0;
        vec3 g2; tri(tLeder, lp, o, 1.0, g2);
        float px = length(fwidth(lp)); float f1 = 1.0 - smoothstep(0.004, 0.03, px);
        // Stiche rechts und links der Naht
        vec3 side = normalize(cross(o, ca) + 1e-4); float ang = atan(dot(cross(ca, vec3(0.3, 0.8, 0.52)), o), dot(vec3(0.3, 0.8, 0.52), o - ca * dot(o, ca)));
        float stitch = smoothstep(0.35, 0.6, abs(sin(ang * 34.0))) * smoothstep(0.013, 0.016, e) * (1.0 - smoothstep(0.021, 0.025, e)) * f1;
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + a.a * 0.2), five > 0.5 ? vec3(0.35) : vec3(0.42, 0.4, 0.36), stitch * 0.8);
        // Schrammen und Erde: mehr davon auf den gewölbten Feldmitten
        float dirt = smoothstep(0.52, 0.78, m.r * 0.65 + m.g * 0.35 + e * 0.35), scuff = smoothstep(0.62, 0.72, m.a) * smoothstep(0.45, 0.62, m.b);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.125, 0.075), dirt * 0.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, five > 0.5 ? vec3(0.16) : vec3(0.36, 0.35, 0.33), scuff * 0.55);
        roughnessFactor = clamp(0.36 + dirt * 0.4 + scuff * 0.25 - uWetV * 0.2, 0.05, 1.0);
        vec3 go = (vec4(g2 * f1, 0.0)).xyz;
        normal = normalize(normal - (viewMatrix * vec4(go, 0.0)).xyz * 0.32);
        lvAO = 1.0 - seam * 0.6;
      }`,
  });
}
