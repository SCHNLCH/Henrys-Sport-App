// Gemeinsame Licht- und Material-Schaltung der Grafikstufen. LEVEL 0 rechnet genau wie bisher:
// Alle Zusätze hängen an uL (Stufe) und an der Zahl der Schattenkarten (1 = alt, 3 = Kaskaden ab LEVEL 3).
import * as THREE from 'three';

/** Werte, die alle Materialien teilen */
export const U = {
  uL: { value: 0 },
  uTime: { value: 0 },
  uJoy: { value: 0 },
  uExposure: { value: 0.98 },
  uSunW: { value: new THREE.Vector3(0, 1, 0) },
  /** R Schattenhöhe, G Dach, B Himmelsanteil */
  tFar: { value: null as THREE.Texture | null },
  tNoise: { value: null as THREE.Texture | null },
  tCloudSh: { value: null as THREE.Texture | null },
  uCloudSh: { value: 0 },
  uIblDiff: { value: 1 },
  uIblSpec: { value: 1 },
  uWetV: { value: 0 }, uSweat: { value: 0 },
  uSnowV: { value: 0 },
  uNight: { value: 0 },
  uActive: { value: new THREE.Vector3() },
};

/** Fläche der Höhenkarte: 200 m Kante, Feldmitte in der Mitte */
export const MAP = 200;

export const FAR_GLSL = /* glsl */ `
uniform sampler2D tFar, tCloudSh; uniform vec3 uSunW; uniform float uCloudSh;
float cloudShade(vec3 p){
  if (uCloudSh < 0.001) return 1.0;
  vec2 q = (p.xz - uSunW.xz / max(uSunW.y, 0.12) * p.y) / 6000.0 + 0.5;
  return mix(1.0, texture2D(tCloudSh, q).r, uCloudSh);
}
/** 1 = Sonne, 0 = Schatten von Tribüne oder Dach */
float farShade(vec3 p){
  vec2 uv = p.xz / ${MAP.toFixed(1)} + 0.5;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
  float sh = texture2D(tFar, uv).r;
  float lit = smoothstep(-0.22, 0.3, p.y - sh);
  if (p.y < 26.0) {
    vec2 r = (p.xz + uSunW.xz * ((26.0 - p.y) / max(uSunW.y, 0.05))) / ${MAP.toFixed(1)} + 0.5;
    if (r.x > 0.0 && r.y > 0.0 && r.x < 1.0 && r.y < 1.0) lit *= 1.0 - smoothstep(0.25, 0.75, texture2D(tFar, r).g);
  }
  return lit;
}
/** weiche Kante für Flächen aus der Nähe */
float farSoft(vec3 p){
  float s = farShade(p) * 0.2;
  for (int i = 0; i < 4; i++) { float a = float(i) * 1.5707963 + 0.4; s += farShade(p + vec3(cos(a) * 0.4, 0.0, sin(a) * 0.4)) * 0.2; }
  return s;
}`;

// ---------- Kaskaden: nahe Schattenkarte zuerst, dann mittlere, dann das ganze Feld ----------
const old = THREE.ShaderChunk.lights_fragment_begin;
const mark = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
if (!old.includes('LV_CASCADES')) {
  const get = (i: number) =>
    `getShadow( directionalShadowMap[ ${i} ], directionalLightShadows[ ${i} ].shadowMapSize, directionalLightShadows[ ${i} ].shadowIntensity, directionalLightShadows[ ${i} ].shadowBias, directionalLightShadows[ ${i} ].shadowRadius, vDirectionalShadowCoord[ ${i} ] )`;
  THREE.ShaderChunk.lights_fragment_begin = old.replace(
    mark,
    `// LV_CASCADES
#if ( NUM_DIR_LIGHT_SHADOWS == 3 ) && defined( RE_Direct )
{
  DirectionalLight dl = directionalLights[ 0 ];
  getDirectionalLightInfo( dl, directLight );
  float lvSh = 1.0;
  #if defined( USE_SHADOWMAP )
  if ( receiveShadow ) {
    vec3 c0 = abs( vDirectionalShadowCoord[ 0 ].xyz - 0.5 ), c1 = abs( vDirectionalShadowCoord[ 1 ].xyz - 0.5 ), c2 = abs( vDirectionalShadowCoord[ 2 ].xyz - 0.5 );
    float e0 = max( c0.x, max( c0.y, c0.z ) ), e1 = max( c1.x, max( c1.y, c1.z ) ), e2 = max( c2.x, max( c2.y, c2.z ) );
    float s2 = e2 < 0.5 ? ${get(2)} : 1.0;
    float s1 = e1 < 0.5 ? ${get(1)} : s2;
    float s0 = e0 < 0.5 ? ${get(0)} : s1;
    s1 = mix( s1, s2, smoothstep( 0.42, 0.5, e1 ) );
    lvSh = mix( s0, s1, smoothstep( 0.42, 0.5, e0 ) );
  }
  #endif
  #ifdef LV_LIT
    #ifdef LV_FAST
    lvSh *= farShade( lvPos ) * cloudShade( lvPos );
    #else
    lvSh *= farSoft( lvPos ) * cloudShade( lvPos );
    #endif
  #endif
  directLight.color *= lvSh;
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
}
#elif ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )`,
  );
}

const maps = THREE.ShaderChunk.lights_fragment_maps.replace('irradiance += getIBLIrradiance( geometryNormal );', 'irradiance += uIblDiff * getIBLIrradiance( geometryNormal );');

export interface Surface {
  /** Publikum und Sitze: einfacher Fernschatten genügt */
  fast?: boolean;
  /** Code nach der Normalen: ändert diffuseColor, roughnessFactor, metalnessFactor, normal, lvAO, totalEmissiveRadiance */
  body?: string;
  pars?: string;
  uniforms?: Record<string, THREE.IUniform>;
  vertexPars?: string;
  /** nach begin_vertex: ändert transformed */
  vertex?: string;
}

/** Hängt Fernschatten, Umgebungslicht und eigene Oberfläche an ein beleuchtetes Material */
export function lit<T extends THREE.Material>(m: T, s: Surface = {}): T {
  const before = m.onBeforeCompile;
  m.defines = { ...m.defines, LV_LIT: '', ...(s.fast ? { LV_FAST: '' } : {}) };
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    Object.assign(sh.uniforms, U, s.uniforms);
    if (s.vertexPars) sh.vertexShader = s.vertexPars + '\n' + sh.vertexShader;
    if (s.vertex) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${s.vertex}`);
    sh.fragmentShader =
      `uniform float uL, uIblDiff, uIblSpec, uWetV, uSnowV, uNight, uTime; uniform sampler2D tNoise; uniform vec3 uActive; float lvAO = 1.0;\n${FAR_GLSL}\n${SURF_GLSL}\n${s.pars ?? ''}\n` +
      sh.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          vec3 lvPos = cameraPosition + ( vec4( -vViewPosition, 0.0 ) * viewMatrix ).xyz;
          vec3 lvN = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
          float lvPx = max( length( dFdx( lvPos ) ), length( dFdy( lvPos ) ) );
          ${s.body ?? ''}`,
        )
        .replace('#include <lights_fragment_maps>', maps)
        // Einzelne Punkte ohne gültige Normale ergäben schwarze Flecken: dort nur Grundfarbe mit weichem Licht
        .replace(
          '#include <opaque_fragment>',
          `if ( any( isnan( outgoingLight ) ) || any( isinf( outgoingLight ) ) ) outgoingLight = diffuseColor.rgb * 0.35;
          #include <opaque_fragment>`,
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
          if ( uL > 2.5 ) {
            vec2 fuv = lvPos.xz / ${MAP.toFixed(1)} + 0.5;
            if ( fuv.x > 0.0 && fuv.y > 0.0 && fuv.x < 1.0 && fuv.y < 1.0 ) lvAO *= mix( texture2D( tFar, fuv ).b, 1.0, smoothstep( 2.0, 28.0, lvPos.y ) * 0.6 );
          }
          reflectedLight.indirectDiffuse *= lvAO;
          reflectedLight.indirectSpecular *= lvAO * uIblSpec;`,
        );
  };
  const id = (s.body ?? '') + (s.vertex ?? '') + (s.pars ?? '') + before.toString();
  m.customProgramCacheKey = () => id;
  return m;
}

/** Oberflächen aus einer gekachelten Höhenkarte: rg = Neigung, b = Verdeckung, a = Höhe */
export const SURF_GLSL = /* glsl */ `
/** von drei Seiten aufgelegt, damit an schrägen und runden Teilen nichts verzerrt */
vec4 tri(sampler2D t, vec3 p, vec3 n, float s, out vec3 g){
  vec3 b = pow(abs(n), vec3(5.0)); b /= b.x + b.y + b.z;
  vec4 x = texture2D(t, p.zy * s), y = texture2D(t, p.xz * s), z = texture2D(t, p.xy * s);
  g = vec3(0.0, x.g * 2.0 - 1.0, x.r * 2.0 - 1.0) * b.x + vec3(y.r * 2.0 - 1.0, 0.0, y.g * 2.0 - 1.0) * b.y + vec3(z.r * 2.0 - 1.0, z.g * 2.0 - 1.0, 0.0) * b.z;
  return x * b.x + y * b.y + z * b.z;
}
/** feine Unebenheiten laufen aus, sobald sie kleiner als ein Bildpunkt werden */
float fine(float px, float s){ return 1.0 - smoothstep(0.004, 0.03, px * s); }
vec3 bump(vec3 n, vec3 g, float k){ return normalize((viewMatrix * vec4(normalize(n - g * k), 0.0)).xyz); }
`;

// ---------- Umkehrung der Filmkurve: selbstleuchtende Flächen behalten ihre gewohnte Farbe ----------
const M_IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777);
const M_OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const glslMat = (m: THREE.Matrix3) => `mat3(${m.elements.map((v) => v.toFixed(6)).join(',')})`;
export const ACES_GLSL = /* glsl */ `
vec3 aces(vec3 c){
  c = ${glslMat(M_IN)} * (c / 0.6);
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(${glslMat(M_OUT)} * c, 0.0, 1.0);
}`;
const INV = /* glsl */ `
vec3 unAces(vec3 c){
  vec3 y = clamp(${glslMat(M_OUT.clone().invert())} * min(c, 0.96), 0.0, 0.965);
  vec3 A = 1.0 - 0.983729 * y, B = 0.0245786 - 0.432951 * y, C = -(0.000090537 + 0.238081 * y);
  vec3 v = (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
  return max(${glslMat(M_IN.clone().invert())} * v, 0.0) * 0.6;
}`;

/** Anzeigen, Ringe, Lampen: leuchten selbst. boost > 1 leuchtet heller */
export function glowing<T extends THREE.Material>(m: T, boost = 1, cap = 0.96): T {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    Object.assign(sh.uniforms, { uL: U.uL, uExposure: U.uExposure });
    sh.fragmentShader = `uniform float uL, uExposure;\n${INV}\n` + sh.fragmentShader.replace('#include <tonemapping_fragment>', `if (uL > 0.5) gl_FragColor.rgb = unAces(gl_FragColor.rgb * ${cap.toFixed(2)}) / uExposure * ${boost.toFixed(2)};\n#include <tonemapping_fragment>`);
  };
  const id = `glow${boost}/${cap}${before.toString()}`;
  m.customProgramCacheKey = () => id;
  return m;
}

// ---------- gekachelte Höhenkarten ----------
const N = 512;
type Height = Float32Array;
const wrap = (v: number, n = N) => ((v % n) + n) % n;

function valueNoise(cells: number, rnd: () => number): Height {
  const g = Float32Array.from({ length: cells * cells }, rnd);
  const out = new Float32Array(N * N);
  const f = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x / N) * cells;
      const v = (y / N) * cells;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const [a, b] = [f(u - i), f(v - j)];
      const at = (p: number, q: number) => g[(q % cells) * cells + (p % cells)];
      out[y * N + x] = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    }
  return out;
}
export function fbm(cells: number, oct: number, rnd: () => number, gain = 0.5): Height {
  const out = new Float32Array(N * N);
  let amp = 1;
  let sum = 0;
  for (let o = 0; o < oct && cells << o <= N / 2; o++) {
    const n = valueNoise(cells << o, rnd);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    sum += amp;
    amp *= gain;
  }
  return out.map((v) => v / sum);
}
function toTexture(data: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
/** Neigung, Verdeckung und Rauheit entstehen alle aus derselben Höhe */
function pack(h: Height, steep: number): THREE.DataTexture {
  const d = new Uint8Array(N * N * 4);
  const at = (x: number, y: number) => h[wrap(y) * N + wrap(x)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = at(x, y);
      const around = (at(x - 3, y) + at(x + 3, y) + at(x, y - 3) + at(x, y + 3) + at(x - 7, y - 7) + at(x + 7, y + 7) + at(x + 7, y - 7) + at(x - 7, y + 7)) / 8;
      const i = (y * N + x) * 4;
      const s = (v: number) => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
      d[i] = s((at(x + 1, y) - at(x - 1, y)) * steep);
      d[i + 1] = s((at(x, y + 1) - at(x, y - 1)) * steep);
      d[i + 2] = Math.max(0, Math.min(255, 255 * (1 - Math.max(0, around - c) * 2.2)));
      d[i + 3] = Math.max(0, Math.min(255, c * 255));
    }
  return toTexture(d);
}

export type DetailKind = 'halm' | 'beton' | 'gummi' | 'metall' | 'stoff' | 'leder';
export function makeDetail(kind: DetailKind, rnd: () => number): THREE.DataTexture {
  const h = new Float32Array(N * N);
  if (kind === 'halm') {
    const base = fbm(8, 3, rnd);
    for (let i = 0; i < h.length; i++) h[i] = base[i] * 0.25;
    // einzelne Halme, fast alle in Mährichtung (v) gebürstet, die Spitze liegt oben
    for (let k = 0; k < 11000; k++) {
      const len = 14 + rnd() * 30;
      const a = (rnd() + rnd() - 1) * 0.75;
      const x0 = rnd() * N;
      const y0 = rnd() * N;
      const top = 0.35 + rnd() * 0.65;
      const wide = 1 + rnd() * 1.4;
      const bend = (rnd() - 0.5) * 6;
      for (let t = 0; t < len; t += 0.7) {
        const q = t / len;
        const cx = x0 + Math.sin(a) * t + bend * q * q;
        const cy = y0 + Math.cos(a) * t;
        const w = wide * (1 - q * 0.7);
        for (let o = -Math.ceil(w); o <= Math.ceil(w); o++) {
          const p = wrap(Math.round(cy)) * N + wrap(Math.round(cx + o));
          const v = top * (0.35 + 0.65 * q) * Math.max(0, 1 - (o * o) / (w * w + 0.5));
          if (v > h[p]) h[p] = v;
        }
      }
    }
    return pack(h, 1.5);
  }
  if (kind === 'beton') {
    const a = fbm(6, 5, rnd);
    const b = fbm(64, 3, rnd);
    for (let i = 0; i < h.length; i++) h[i] = 0.62 + (a[i] - 0.5) * 0.35 + (b[i] - 0.5) * 0.18;
    // Poren: kleine runde Löcher
    for (let k = 0; k < 1500; k++) {
      const r = 0.7 + rnd() ** 4 * 2.6;
      const [cx, cy, dep] = [rnd() * N, rnd() * N, 0.1 + rnd() * 0.28];
      for (let y = -Math.ceil(r); y <= r; y++)
        for (let x = -Math.ceil(r); x <= r; x++) {
          const q = (x * x + y * y) / (r * r);
          if (q < 1) h[wrap(Math.round(cy + y)) * N + wrap(Math.round(cx + x))] -= dep * (1 - q);
        }
    }
    return pack(h, 3.2);
  }
  if (kind === 'metall') {
    const a = fbm(4, 3, rnd);
    for (let i = 0; i < h.length; i++) h[i] = 0.7 + (a[i] - 0.5) * 0.1;
    for (let k = 0; k < 420; k++) {
      const ang = rnd() < 0.7 ? (rnd() - 0.5) * 0.5 : rnd() * Math.PI;
      const len = 20 + rnd() ** 2 * 200;
      const [cx, cy, dep] = [rnd() * N, rnd() * N, 0.08 + rnd() ** 2 * 0.5];
      for (let t = 0; t < len; t += 0.8) h[wrap(Math.round(cy + Math.sin(ang) * t)) * N + wrap(Math.round(cx + Math.cos(ang) * t))] -= dep * Math.sin((t / len) * Math.PI);
    }
    return pack(h, 2.6);
  }
  if (kind === 'stoff') {
    // Trikotstoff
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        // Glatt gestrickt: jede Masche ein V aus zwei Fäden, das in die nächste Reihe greift; dazu versetzte Luftlöcher
        const u = (x / N) * 32;
        const v = (y / N) * 32;
        const cx = Math.abs(u - Math.floor(u) - 0.5);
        let yarn = 0;
        for (let j = -1; j <= 1; j++) {
          const q = v - Math.floor(v) + j;
          if (q < -0.35 || q > 1.35) continue;
          const off = (cx - (0.08 + 0.26 * q)) / 0.17;
          yarn = Math.max(yarn, Math.sqrt(Math.max(0, 1 - off * off)) * (0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, Math.max(0, q)))));
        }
        const [i, k] = [Math.floor(u), Math.floor(v)];
        const hole = k % 4 === 0 && (i + (k % 8 ? 2 : 0)) % 4 === 0 ? 0.3 : 1;
        h[y * N + x] = (0.2 + 0.8 * yarn) * hole;
      }
    return pack(h, 1.1);
  }
  // Gummi und Leder: Körner aus nächstem Nachbarn
  const cells = kind === 'gummi' ? 72 : 48;
  const px = Float32Array.from({ length: cells * cells * 2 }, rnd);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x / N) * cells;
      const v = (y / N) * cells;
      let best = 9;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const [cx, cy] = [Math.floor(u) + i, Math.floor(v) + j];
          const k = (wrap(cy, cells) * cells + wrap(cx, cells)) * 2;
          best = Math.min(best, (cx + px[k] - u) ** 2 + (cy + px[k + 1] - v) ** 2);
        }
      h[y * N + x] = kind === 'gummi' ? Math.max(0, 1 - best * 1.1) : 1 - Math.min(1, best) ** 0.8 * 0.6;
    }
  return pack(h, kind === 'gummi' ? 1.5 : 2);
}
/** vier Rauschfelder unterschiedlicher Größe für Flecken und ausgefranste Ränder */
export function makeNoise(rnd: () => number): THREE.DataTexture {
  const c = [fbm(4, 6, rnd), fbm(8, 5, rnd, 0.6), fbm(16, 4, rnd), fbm(48, 3, rnd)];
  const d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) for (let k = 0; k < 4; k++) d[i * 4 + k] = Math.max(0, Math.min(255, ((c[k][i] - 0.5) * 1.7 + 0.5) * 255));
  return toTexture(d);
}
