// LEVEL 3 bis 5: Sonne, lange Schatten, gerechneter Himmel (Rayleigh, Mie, Ozon), Wolken.
import * as THREE from 'three';
import { DEPTH_GLSL, hdr, Pass } from './post';
import { MAP, U } from './shading';
import { heightMap } from './stadium';

const RAD = Math.PI / 180;
const RAY = [5.8e-6, 13.5e-6, 33.1e-6];
const MIE = 4e-6;
const OZ = [0.65e-6, 1.88e-6, 0.085e-6];
const HR = 8000;
const HM = 1200;
const RP = 6360e3;
const RA = 6460e3;
/** Einstrahlung oberhalb der Lufthülle, in Einheiten der Spielbeleuchtung */
const SUN = 10.5;
/** Dunst über der Stadt färbt die tiefe Sonne zusätzlich warm */
const CITY = [0.05, 0.13, 0.27];

type V3 = [number, number, number];
const top = (y: number, mu: number) => {
  const r = RP + y;
  return -r * mu + Math.sqrt(r * r * (mu * mu - 1) + RA * RA);
};
/** Licht, das auf dem Weg zur Sonne übrig bleibt (8 Schritte) */
function through(y: number, mu: number): V3 {
  const r = RP + y;
  if (mu < 0 && r * r * (1 - mu * mu) < RP * RP) return [0, 0, 0];
  const len = top(y, mu);
  let [a, b, c] = [0, 0, 0];
  let last = 0;
  for (let i = 0; i < 8; i++) {
    const t1 = len * ((i + 1) / 8) ** 2;
    const t = (last + t1) / 2;
    const h = Math.sqrt(r * r + t * t + 2 * r * t * mu) - RP;
    a += Math.exp(-h / HR) * (t1 - last);
    b += Math.exp(-h / HM) * (t1 - last);
    c += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * (t1 - last);
    last = t1;
  }
  return RAY.map((v, i) => Math.exp(-(v * a + MIE * 1.1 * b + OZ[i] * c))) as V3;
}
/** Himmelsfarbe in einer Richtung (gleiche Rechnung wie im Shader), für Schattenlicht und Dunst */
function radiance(d: THREE.Vector3, s: THREE.Vector3): V3 {
  const mu = d.dot(s);
  const pr = (3 / (16 * Math.PI)) * (1 + mu * mu);
  const g = 0.78;
  const pm = ((1 - g * g) / (4 * Math.PI)) / (1 + g * g - 2 * g * mu) ** 1.5;
  const len = top(1, Math.max(d.y, 0.02));
  const out: V3 = [0, 0, 0];
  const od = [0, 0, 0];
  let last = 0;
  for (let i = 0; i < 16; i++) {
    const t1 = len * ((i + 1) / 16) ** 2;
    const t = (last + t1) / 2;
    const y = Math.sqrt((RP + 1) ** 2 + t * t + 2 * (RP + 1) * t * d.y) - RP;
    const dr = Math.exp(-y / HR) * (t1 - last);
    const dm = Math.exp(-y / HM) * (t1 - last);
    od[0] += dr;
    od[1] += dm;
    od[2] += Math.max(0, 1 - Math.abs(y - 25000) / 15000) * (t1 - last);
    const sun = through(Math.max(y, 1), s.y);
    for (let k = 0; k < 3; k++) out[k] += sun[k] * Math.exp(-(RAY[k] * od[0] + MIE * 1.1 * od[1] + OZ[k] * od[2])) * (RAY[k] * dr * (pr + 0.05) + MIE * dm * pm);
    last = t1;
  }
  return out.map((v) => v * SUN) as V3;
}

const SKY_FRAG = /* glsl */ `
uniform vec3 uSun; uniform float uE;
const vec3 RAY = vec3(5.8, 13.5, 33.1) * 1e-6, OZ = vec3(0.65, 1.88, 0.085) * 1e-6; const float MIE = 4e-6, RP = 6360e3, RA = 6460e3;
float top(float r, float mu){ return -r * mu + sqrt(r * r * (mu * mu - 1.0) + RA * RA); }
vec3 dens(float h){ return vec3(exp(-h / 8000.0), exp(-h / 1200.0), max(0.0, 1.0 - abs(h - 25000.0) / 15000.0)); }
vec3 ext(vec3 od){ return exp(-(RAY * od.x + MIE * 1.1 * od.y + OZ * od.z)); }
void main(){
  float az = (vUv.x - 0.5) * 6.2831853, e = vUv.y * 2.0 - 1.0; float el = sign(e) * e * e * 1.5707963;
  float el0 = max(el, 0.004);
  float sa = atan(uSun.z, uSun.x);
  vec3 d = vec3(cos(el0) * cos(sa + az), sin(el0), cos(el0) * sin(sa + az));
  float mu = dot(d, uSun), g = 0.78;
  float pr = 0.0596831 * (1.0 + mu * mu), pm = (1.0 - g * g) / 12.5663706 / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
  float r0 = RP + 1.0, len = top(r0, d.y), last = 0.0; vec3 od = vec3(0.0), sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    float q = float(i + 1) / 16.0, t1 = len * q * q, dt = t1 - last, t = (last + t1) * 0.5; last = t1;
    vec3 p = vec3(0.0, r0, 0.0) + d * t; float r = length(p), h = max(r - RP, 0.0);
    vec3 dn = dens(h) * dt; od += dn;
    float ms = dot(p / r, uSun);
    if (ms < 0.0 && r * r * (1.0 - ms * ms) < RP * RP) continue;
    float l2 = top(r, ms), la = 0.0; vec3 o2 = vec3(0.0);
    for (int k = 0; k < 8; k++) { float w = float(k + 1) / 8.0, u1 = l2 * w * w, u = (la + u1) * 0.5; o2 += dens(max(sqrt(r * r + u * u + 2.0 * r * u * ms) - RP, 0.0)) * (u1 - la); la = u1; }
    sum += ext(od + o2) * (RAY * dn.x * (pr + 0.05) + MIE * dn.y * pm);
  }
  // unter dem Horizont: dunstiger Boden
  gl_FragColor = vec4(sum * uE * (el < 0.0 ? mix(1.0, 0.35, clamp(-el * 4.0, 0.0, 1.0)) : 1.0), 1.0);
}`;
/** Himmel aus der gespeicherten kleinen Textur lesen */
export const SKY_GLSL = /* glsl */ `
uniform sampler2D tSky; uniform vec3 uSunSky, uNightTop, uNightLow; uniform float uGrey, uDark;
vec3 skyAt(vec3 d){
  float el = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963;
  float az = (atan(d.z, d.x) - atan(uSunSky.z, uSunSky.x)) / 6.2831853;
  vec3 c = textureLod(tSky, vec2(fract(az + 0.5), 0.5 + 0.5 * sign(el) * sqrt(abs(el))), 0.0).rgb;
  float l = dot(c, vec3(0.3, 0.5, 0.2));
  c = mix(c, vec3(0.62, 0.68, 0.76) * (l * 0.7 + 0.12) * (0.8 + 0.4 * max(d.y, 0.0)), uGrey);
  return c * (1.0 - uDark) + mix(uNightLow, uNightTop, smoothstep(0.0, 0.45, d.y)) * uDark;
}`;

const FAR_FRAG = /* glsl */ `
uniform sampler2D tH; uniform vec3 uSun; uniform float uOn;
void main(){
  vec2 p = (vUv - 0.5) * ${MAP.toFixed(1)}; vec4 h0 = texture2D(tH, vUv);
  vec2 dir = normalize(uSun.xz); float tn = uSun.y / length(uSun.xz), sh = -50.0;
  // vom Punkt aus Schritt für Schritt zur Sonne gehen: Was über den Lichtstrahl ragt, wirft Schatten
  if (uOn > 0.5) for (int i = 0; i < 330; i++) {
    float t = 0.9 + float(i) * 0.36; vec2 q = (p + dir * t) / ${MAP.toFixed(1)} + 0.5;
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) break;
    sh = max(sh, texture2D(tH, q).r - t * tn);
  }
  float open = 0.0;
  for (int k = 0; k < 12; k++) {
    float a = float(k) * 0.5235988, m = 0.0; vec2 d = vec2(cos(a), sin(a));
    for (int i = 1; i <= 14; i++) { float t = float(i * i) * 0.38 + 0.6; vec2 q = (p + d * t) / ${MAP.toFixed(1)} + 0.5; if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) m = max(m, (texture2D(tH, q).r - h0.r) / t); }
    float s = m / sqrt(1.0 + m * m); open += 1.0 - s * s;
  }
  open /= 12.0;
  gl_FragColor = vec4(sh, h0.g * uOn, mix(open, open * 0.42, h0.g), 1.0);
}`;

// ---------- Wolken ----------
const NOISE_FRAG = /* glsl */ `
uniform float uZ;
vec3 h3(vec3 p, float n){ p = mod(p, n); uvec3 q = uvec3(p + 0.5) * uvec3(1597334673u, 3812015801u, 2798796415u); uint k = (q.x ^ q.y ^ q.z); q = k * uvec3(1597334673u, 3812015801u, 2798796415u); return vec3(q) / 4294967295.0; }
float worley(vec3 p, float n){ p *= n; vec3 i = floor(p), f = p - i; float d = 1.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 o = vec3(x, y, z); vec3 r = o + h3(i + o, n) - f; d = min(d, dot(r, r)); } return 1.0 - sqrt(d); }
float gr(vec3 i, vec3 f, vec3 o, float n){ return dot(h3(i + o, n) * 2.0 - 1.0, f - o); }
float perlin(vec3 p, float n){ p *= n; vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(gr(i,f,vec3(0,0,0),n), gr(i,f,vec3(1,0,0),n), u.x), mix(gr(i,f,vec3(0,1,0),n), gr(i,f,vec3(1,1,0),n), u.x), u.y), mix(mix(gr(i,f,vec3(0,0,1),n), gr(i,f,vec3(1,0,1),n), u.x), mix(gr(i,f,vec3(0,1,1),n), gr(i,f,vec3(1,1,1),n), u.x), u.y), u.z); }
void main(){
  vec3 p = vec3(vUv, uZ);
  float pf = (perlin(p, 4.0) + perlin(p, 8.0) * 0.5 + perlin(p, 16.0) * 0.25) * 0.62 + 0.5;
  float w1 = worley(p, 4.0) * 0.6 + worley(p, 8.0) * 0.28 + worley(p, 16.0) * 0.12;
  float w2 = worley(p, 8.0) * 0.62 + worley(p, 16.0) * 0.26 + worley(p, 32.0) * 0.12;
  // Perlin-Worley: Perlin formt die Wolke, Worley gibt ihr die Blumenkohl-Kante
  gl_FragColor = vec4(clamp(mix(w1, 1.0, pf) * 0.55 + pf * 0.45 + (w1 - 0.5) * 0.3, 0.0, 1.0), w2, pf, 1.0);
}`;
export const CLOUD_GLSL = /* glsl */ `
uniform highp sampler3D tVol; uniform vec3 uWind; uniform float uCover;
const float C0 = 700.0, C1 = 1600.0;
float cloudAt(vec3 p, bool full){
  float h = (p.y - C0) / (C1 - C0); if (h <= 0.0 || h >= 1.0) return 0.0;
  vec3 q = p + uWind; q.x += h * 260.0;
  vec4 b = textureLod(tVol, q / vec3(7400.0, 5200.0, 7400.0), 0.0);
  float big = textureLod(tVol, vec3(q.xz / 21000.0, 0.37), 0.0).b;
  float d = b.r * 0.72 + big * 0.36;
  // flache Unterseite, oben ausgerundet; große Wolken wachsen höher
  float shape = smoothstep(0.0, 0.07, h) * smoothstep(1.0, 0.25, h);
  d = smoothstep(1.0 - uCover, 1.0 - uCover + 0.13, d * (0.55 + 0.45 * shape)) * smoothstep(0.0, 0.06, h) - (1.0 - shape) * 0.42;
  if (d <= 0.0 || !full) return max(d, 0.0);
  // Kanten mit zwei kleineren Rauschfeldern ausfransen (Klumpen rund 400 m und 130 m)
  float e = textureLod(tVol, q / 2900.0, 0.0).g * 0.6 + textureLod(tVol, q / 940.0 + 0.3, 0.0).g * 0.4;
  d = d - (1.0 - smoothstep(0.25, 0.78, e)) * 0.95 * (1.0 - d * 0.5);
  return clamp(d * 1.7, 0.0, 1.0);
}`;
const CLOUD_FRAG = /* glsl */ `
uniform vec3 uSun, uSunCol, uAmb; uniform float uSeed;
${DEPTH_GLSL}
${SKY_GLSL}
${CLOUD_GLSL}
void main(){
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  vec2 px = 0.75 / vec2(textureSize(tDepth, 0));
  // halbe Auflösung: Nur überspringen, wenn wirklich nirgends Himmel zu sehen ist
  float far = max(max(texture2D(tDepth, vUv + px).r, texture2D(tDepth, vUv - px).r), max(texture2D(tDepth, vUv + vec2(px.x, -px.y)).r, texture2D(tDepth, vUv - vec2(px.x, -px.y)).r));
  if (far < 1.0) return;
  vec3 d = normalize(rayAt(vUv));
  if (d.y < 0.015) return;
  float t0 = (C0 - uCam.y) / d.y, t1 = min((C1 - uCam.y) / d.y, t0 + 9000.0);
  if (t0 > 26000.0) return;
  float n = 64.0, st = (t1 - t0) / n;
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uSeed * 5.588, vec2(0.06711056, 0.00583715))));
  float mu = dot(d, uSun), T = 1.0; vec3 L = vec3(0.0);
  float hg = mix(0.0796 * (1.0 - 0.0625) / pow(1.0625 + 0.5 * mu, 1.5), 0.0796 * (1.0 - 0.5776) / pow(1.5776 - 1.52 * mu, 1.5), 0.6);
  float seen = 0.0, wsum = 0.0;
  for (float i = 0.0; i < n; i++) {
    float t = t0 + (i + j) * st; vec3 p = uCam + d * t; float c = cloudAt(p, true);
    if (c <= 0.001) continue;
    float od = 0.0, s = 45.0;
    for (int k = 0; k < 6; k++) { vec3 q = p + uSun * s; od += cloudAt(q, k < 3) * s * 0.75; s *= 1.75; }
    float h = (p.y - C0) / (C1 - C0);
    float a = c * 0.022, tr = exp(-a * st);
    // Randlicht zur Sonne hin; mehrfach gestreutes Licht hält die Unterseite blaugrau statt schwarz
    float beer = exp(-od * 0.011) + 0.28 * exp(-od * 0.0026);
    vec3 S = uSunCol * beer * (hg + 0.085) * (1.0 - 0.55 * exp(-c * 9.0)) + uAmb * mix(0.62, 1.15, h);
    L += T * (1.0 - tr) * S; seen += T * (1.0 - tr) * t; wsum += T * (1.0 - tr); T *= tr;
    if (T < 0.02) { T = 0.0; break; }
  }
  // ferne Wolken gehen im Dunst des Himmels auf
  float fade = wsum > 0.0 ? exp(-max(seen / wsum - 3000.0, 0.0) / 11000.0) * smoothstep(26000.0, 15000.0, t0) : 0.0;
  L = mix(skyAt(d) * (1.0 - T), L, fade);
  // nachts bleibt nur der Schein der Stadt auf den Unterseiten
  L *= 1.0 - 0.975 * uDark;
  gl_FragColor = vec4(L, T);
}`;
const SHADOW_FRAG = /* glsl */ `
uniform vec3 uSun;
${CLOUD_GLSL}
void main(){
  vec2 g = (vUv - 0.5) * 6000.0; vec3 s = uSun / max(uSun.y, 0.12); float od = 0.0;
  for (int i = 0; i < 9; i++) { float h = C0 + 100.0 * (float(i) + 0.5); od += cloudAt(vec3(g.x, 0.0, g.y) + s * h, true); }
  gl_FragColor = vec4(vec3(0.1 + 0.9 * exp(-od * 1.9)), 1.0);
}`;

const DOME = /* glsl */ `
varying vec3 vD; uniform float uL, uNight; uniform vec3 uSunCol, uSunW;
${SKY_GLSL}
float hs(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main(){
  vec3 d = normalize(vD); float mu = max(dot(d, uSunSky), 0.0); vec3 c;
  if (uL < 3.5) {
    // LEVEL 3: einfacher Verlauf, warm zur Sonne, kühl gegenüber
    float k = pow(max(d.y, 0.0), 0.55);
    vec3 warm = mix(vec3(1.5, 0.72, 0.33), vec3(1.25, 0.95, 0.75), smoothstep(0.35, 0.8, uSunSky.y)), cool = vec3(0.16, 0.30, 0.62);
    c = mix(mix(vec3(0.55, 0.58, 0.72), warm, 0.25 + 0.75 * pow(0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uSunSky.xz)), 1.6)), cool, k);
    c = mix(c, vec3(0.30, 0.34, 0.40) * (1.2 - 0.4 * k), uGrey);
    c = c * (1.0 - uDark) + mix(uNightLow, uNightTop, smoothstep(0.0, 0.45, d.y)) * uDark + warm * pow(mu, 40.0) * 0.6 * (1.0 - uDark) * (1.0 - uGrey);
  } else c = skyAt(d);
  c += uSunCol * (smoothstep(0.99986, 0.99993, mu) * 60.0 + 0.35 * pow(mu, 900.0)) * (1.0 - uDark) * (1.0 - uGrey);
  vec3 g = floor(d * 210.0); c += uDark * (1.0 - uGrey) * step(0.9988, hs(g)) * smoothstep(0.08, 0.4, d.y) * 0.5 * hs(g + 3.0);
  gl_FragColor = vec4(c, 1.0);
}`;

export class Sky {
  lights: THREE.DirectionalLight[] = [];
  hemi = new THREE.HemisphereLight('#ffffff', '#ffffff', 1);
  sunCol = new THREE.Color();
  amb = new THREE.Color();
  /** für Versuche: Sonnenrichtung in Grad (0 = Süden, hinter der niedrigen Kurve; 90 = Osten) */
  test: [number, number] | null = null;
  clouds = hdr();
  steps = 64;
  dome: THREE.Mesh;
  skyU = { tSky: { value: null as THREE.Texture | null }, uSunSky: { value: new THREE.Vector3(0, 1, 0) }, uNightTop: { value: new THREE.Color(0.006, 0.01, 0.026) }, uNightLow: { value: new THREE.Color(0.055, 0.06, 0.095) }, uGrey: { value: 0 }, uDark: { value: 0 } };
  cloudU = { tVol: { value: null as THREE.Texture | null }, uWind: { value: new THREE.Vector3() }, uCover: { value: 0.4 } };
  private lut = hdr();
  private lutPass = new Pass(SKY_FRAG, { uSun: { value: new THREE.Vector3() }, uE: { value: SUN } });
  private far = hdr();
  private farPass = new Pass(FAR_FRAG, { tH: { value: heightMap() as THREE.Texture }, uSun: { value: new THREE.Vector3() }, uOn: { value: 1 } });
  private cloudPass: Pass;
  private shade = hdr();
  private shadePass: Pass;
  private vol: THREE.WebGL3DRenderTarget | null = null;
  private pmrem: THREE.PMREMGenerator;
  private env: THREE.WebGLRenderTarget | null = null;
  private envScene = new THREE.Scene();
  private envGround: THREE.MeshBasicMaterial[] = [];
  private keys = { sky: '', far: '', env: '', shade: '' };

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private low: boolean) {
    // Drei Schattenkarten: eng um Ball und Spieler, mittleres Bild, ganzes Feld
    [[1024, 1], [2048, 1.6], [1024, 1.9]].forEach(([size, radius], i) => {
      const l = new THREE.DirectionalLight('#ffffff', 1);
      l.castShadow = true;
      l.shadow.mapSize.setScalar(low ? size / 2 : size);
      l.shadow.radius = radius;
      l.shadow.autoUpdate = false;
      l.shadow.bias = [-0.0004, -0.0009, -0.0045][i];
      l.shadow.normalBias = [0.012, 0.03, 0.12][i];
      const c = l.shadow.camera;
      const s = [6.5, 21, 62][i];
      Object.assign(c, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 190 });
      this.lights.push(l);
      scene.add(l, l.target);
    });
    scene.add(this.hemi);
    this.lut.setSize(192, 96);
    this.lut.texture.wrapS = THREE.RepeatWrapping;
    this.skyU.tSky.value = this.lut.texture;
    this.far.setSize(1024, 1024);
    this.shade.setSize(256, 256);
    U.tFar.value = this.far.texture;
    U.tCloudSh.value = this.shade.texture;
    const dome = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
      uniforms: { ...this.skyU, uL: U.uL, uNight: U.uNight, uSunCol: { value: this.sunCol }, uSunW: U.uSunW },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); }',
      fragmentShader: DOME,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), dome);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -20;
    scene.add(this.dome);
    this.cloudPass = new Pass(CLOUD_FRAG, { ...this.skyU, ...this.cloudU, tDepth: { value: null }, uEye: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSun: U.uSunW, uSunCol: { value: this.sunCol }, uAmb: { value: this.amb }, uSeed: { value: 0 } });
    this.shadePass = new Pass(SHADOW_FRAG, { ...this.cloudU, uSun: U.uSunW });
    // Umgebung für Spiegelungen: derselbe Himmel, dazu Rasen und ein grober Tribünenring
    this.pmrem = new THREE.PMREMGenerator(r);
    const m = (o: THREE.BufferGeometry, side: THREE.Side = THREE.FrontSide) => {
      const mat = new THREE.MeshBasicMaterial({ side, toneMapped: false });
      this.envGround.push(mat);
      this.envScene.add(new THREE.Mesh(o, mat));
    };
    this.envScene.add(new THREE.Mesh(this.dome.geometry, dome));
    m(new THREE.CircleGeometry(30, 24).rotateX(-Math.PI / 2).translate(0, -1.2, 0));
    m(new THREE.CylinderGeometry(30, 30, 9.5, 24, 1, true, Math.PI * 0.25, Math.PI * 1.5).translate(0, 3.5, 0), THREE.BackSide);
  }

  /** Die weite Schattenkarte jedes zweite Bild, die nahen immer */
  castNow(frame: number, all: boolean) {
    this.lights.forEach((l, i) => (l.shadow.needsUpdate = all || i < 2 || frame % 2 === 0));
  }

  /** unter LEVEL 3 gelten nur die alten Lichter */
  show(on: boolean) {
    this.dome.visible = this.hemi.visible = on;
    this.lights.forEach((l) => (l.visible = on));
  }

  /** Lichtstand aus Tageszeit (0 Tag, 1 Abend, 2 Nacht) und Wetter */
  update(level: number, day: number, storm: number, cover: number, t: number, focus: THREE.Vector3, look: THREE.Vector3) {
    if (level < 3) return;
    const night = THREE.MathUtils.smoothstep(day, 1.25, 1.75);
    // goldene Stunde: Richtung aus dem Vergleich von 8 Richtungen und 2 Höhen, siehe docs/GRAFIKSTUFEN.md
    const az = this.test ? this.test[0] : GOLD[0] + (1 - Math.min(day, 1)) * 18;
    const el = this.test ? this.test[1] : day < 1 ? 46 + (GOLD[1] - 46) * day : GOLD[1] - Math.max(0, day - 1) * 44;
    const sunSky = this.skyU.uSunSky.value;
    sunSky.set(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), Math.cos(az * RAD) * Math.cos(el * RAD));
    const flood = night > 0.5;
    if (flood) U.uSunW.value.set(-0.5, 0.72, 0.48).normalize();
    else U.uSunW.value.copy(sunSky);
    this.skyU.uDark.value = night;
    this.skyU.uGrey.value = storm * 0.85;

    const key = `${el.toFixed(1)}/${az.toFixed(0)}`;
    if (this.keys.sky !== key) {
      this.keys.sky = key;
      this.lutPass.u.uSun.value.copy(sunSky);
      this.lutPass.draw(this.r, this.lut);
      const sum = [0, 0, 0];
      const d = new THREE.Vector3();
      for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) {
        const y = Math.sqrt((i + 0.5) / 4); // nach Kosinus gewichtet
        const a = ((j + (i % 2) * 0.5) / 8) * Math.PI * 2;
        d.set(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
        radiance(d, sunSky).forEach((v, k) => (sum[k] += v / 32));
      }
      this.physAmb.setRGB(sum[0], sum[1], sum[2]);
      const air = 1 / Math.max(sunSky.y, 0.08);
      const [a, b, c] = through(1, sunSky.y).map((v, i) => v * SUN * Math.exp(-CITY[i] * air));
      this.physSun.setRGB(a, b, c);
    }
    // Farbe von Sonne und Schattenlicht: LEVEL 3 von Hand, ab LEVEL 4 aus dem gerechneten Himmel
    if (level < 4) {
      const k = THREE.MathUtils.smoothstep(el, 20, 45);
      this.sunCol.setRGB(1, 0.62 + 0.32 * k, 0.29 + 0.55 * k).multiplyScalar(6.6);
      this.amb.setRGB(0.55, 0.76, 1.12).multiplyScalar(6.6 / 6 / Math.PI);
    } else {
      this.sunCol.copy(this.physSun);
      // mehrfach gestreutes Licht fehlt in der Rechnung, deshalb etwas angehoben
      this.amb.copy(this.physAmb).multiplyScalar(1.2);
      // dazu das warme Licht, das besonnte Ränge und Beton zurückwerfen
      this.amb.add(c1.copy(this.physSun).multiplyScalar(0.03));
    }
    const grey = c1.setRGB(0.62, 0.68, 0.76);
    this.sunCol.multiplyScalar(1 - night).add(c2.setRGB(0.92, 0.97, 1.0).multiplyScalar(5.6 * night));
    this.sunCol.multiplyScalar(1 - storm * 0.82 * (1 - night));
    const lum = this.amb.g;
    this.amb.lerp(grey.multiplyScalar(lum * 1.7), storm * 0.8);
    this.amb.multiplyScalar(1 - night).add(c2.setRGB(0.2, 0.24, 0.33).multiplyScalar(night * 1.0));
    const bounce = 1 + cover * 1.6;
    this.hemi.color.copy(this.amb);
    this.hemi.groundColor.setRGB(0.2 + cover * 0.4, 0.3 + cover * 0.35, 0.12 + cover * 0.6).multiplyScalar(0.3 * (this.sunCol.g * Math.max(U.uSunW.value.y, 0.2) * 0.32 + this.amb.g) * bounce);
    this.hemi.intensity = Math.PI;
    this.scene.environmentIntensity = 1;

    // Kaskaden nachführen, auf Schattenpunkte gerundet, damit Kanten nicht kriechen
    const s = U.uSunW.value;
    const right = v1.crossVectors(UP, s).normalize();
    const up = v2.crossVectors(s, right);
    [focus, look, ORIGIN].forEach((c, i) => {
      const l = this.lights[i];
      const texel = (l.shadow.camera.right * 2) / l.shadow.mapSize.x;
      const a = Math.round(c.dot(right) / texel) * texel;
      const b = Math.round(c.dot(up) / texel) * texel;
      const f = c.dot(s);
      l.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(s, f);
      l.position.copy(l.target.position).addScaledVector(s, 95);
      l.color.copy(this.sunCol);
      l.intensity = 1;
    });

    const fk = `${key}/${flood}`;
    if (this.keys.far !== fk) {
      this.keys.far = fk;
      this.farPass.u.uSun.value.copy(s);
      this.farPass.u.uOn.value = flood ? 0 : 1;
      this.farPass.draw(this.r, this.far);
    }
    const ek = `${level < 4}/${(el / 3).toFixed(0)}/${Math.round(night * 4)}/${Math.round(storm * 4)}/${Math.round(cover * 2)}`;
    if (this.keys.env !== ek) {
      this.keys.env = ek;
      const sun = this.sunCol.g * 0.3 * Math.max(s.y, 0.2);
      this.envGround[0].color.setRGB(0.045, 0.1, 0.02).lerp(c1.setRGB(0.7, 0.72, 0.78), cover).multiplyScalar(sun + this.amb.g);
      this.envGround[1].color.setRGB(0.16, 0.12, 0.12).multiplyScalar(sun * 0.6 + this.amb.g * 0.6);
      const old = this.env;
      this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
      old?.dispose();
    }
    this.scene.environment = this.env!.texture;

    U.uCloudSh.value = level >= 5 && !flood ? (0.6 + 0.32 * Math.min(day, 1)) * (1 - storm) : 0;
    if (level >= 5) {
      this.makeVolume();
      this.cloudU.uCover.value = 0.43 + storm * 0.4;
      this.cloudU.uWind.value.set(t * 9 + WIND[0], 0, t * 4 + WIND[1]);
      const sk = `${fk}/${Math.round(t * 3)}/${Math.round(storm * 8)}`;
      if (this.keys.shade !== sk && !flood) {
        this.keys.shade = sk;
        this.shadePass.draw(this.r, this.shade);
      }
    }
  }
  private physAmb = new THREE.Color();
  private physSun = new THREE.Color();

  private makeVolume() {
    if (this.vol) return;
    const n = this.low ? 64 : 128;
    this.vol = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    const tx = this.vol.texture;
    tx.wrapS = tx.wrapT = tx.wrapR = THREE.RepeatWrapping;
    const p = new Pass(NOISE_FRAG, { uZ: { value: 0 } });
    for (let z = 0; z < n; z++) {
      p.u.uZ.value = (z + 0.5) / n;
      p.draw(this.r, this.vol, z);
    }
    p.dispose();
    this.cloudU.tVol.value = tx;
  }

  resize(w: number, h: number) {
    this.clouds.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
  }
  drawClouds(depth: THREE.Texture, inv: THREE.Matrix4, cam: THREE.Vector3, frame: number) {
    this.cloudPass.u.tDepth.value = depth;
    this.cloudPass.u.uEye.value.copy(inv);
    this.cloudPass.u.uCam.value.copy(cam);
    this.cloudPass.u.uSeed.value = frame % 8;
    this.cloudPass.draw(this.r, this.clouds);
    return this.clouds.texture;
  }
  /** Läuft es ruckelig: erst kleinere Schattenkarten, später weniger Wolkenschritte */
  passes(level: number): Pass[] {
    return [this.lutPass, this.farPass, ...(level >= 5 ? [this.cloudPass, this.shadePass] : [])];
  }

  smallerShadows() {
    if (this.lights[0].shadow.mapSize.x <= 512) return false;
    for (const l of this.lights) {
      l.shadow.mapSize.multiplyScalar(0.5);
      l.shadow.map?.dispose();
      l.shadow.map = null;
    }
    return true;
  }
  fewerSteps() {
    if (this.steps <= 24) return false;
    this.steps = this.steps === 64 ? 40 : 24;
    this.cloudPass.mat.fragmentShader = this.cloudPass.mat.fragmentShader.replace(/float n = [\d.]+,/, `float n = ${this.steps.toFixed(1)},`);
    this.cloudPass.mat.needsUpdate = true;
    return true;
  }
  dispose() {
    for (const p of [this.lutPass, this.farPass, this.cloudPass, this.shadePass]) p.dispose();
    for (const t of [this.lut, this.far, this.shade, this.clouds, this.env, this.vol]) t?.dispose();
    this.lights.forEach((l) => l.dispose());
    this.pmrem.dispose();
  }
}
/** Himmelsrichtung und Höhe der Abendsonne in Grad */
const GOLD: [number, number] = [12, 22];
/** Startlage der Wolken: kurz nach Anpfiff zieht ein Wolkenrand quer übers Feld */
const WIND = [3074, -1398];
const UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const c1 = new THREE.Color();
const c2 = new THREE.Color();
