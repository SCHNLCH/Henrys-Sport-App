// Himmel, Tageslicht, Regen und Schnee für die 3D-Szene. Was das Wetter mit Ball und Spielern macht, steht in src/game/weather.ts.
import * as THREE from 'three';
import { rand } from './levels/rng';
import type { Conditions } from '../../game/weather';

interface Look { top: string; mid: string; low: string; fog: string; sun: string; power: number; ambient: number; env: number; lamps: number; sunDir: [number, number, number] }
/** Tag, Abend, Nacht; dazwischen wird gemischt */
const LOOKS: Look[] = [
  { top: '#2a6fc4', mid: '#6fb0e8', low: '#cfe6f5', fog: '#b4d2e6', sun: '#fff4e0', power: 3.6, ambient: 0.9, env: 0.75, lamps: 0.06, sunDir: [-24, 38, 18] },
  { top: '#29275c', mid: '#a5506e', low: '#ffb06a', fog: '#94607a', sun: '#ffb978', power: 3, ambient: 0.8, env: 0.6, lamps: 0.55, sunDir: [-34, 26, 14] },
  { top: '#050914', mid: '#0f1c42', low: '#26407a', fog: '#131f40', sun: '#f4f6ff', power: 3, ambient: 0.85, env: 0.5, lamps: 0.95, sunDir: [-20, 44, 16] },
];
const GREY = { top: '#5b6876', mid: '#8d98a3', low: '#b6bec5' };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const colA = new THREE.Color();
const colB = new THREE.Color();
const mix = (out: THREE.Color, a: string, b: string, t: number) => out.copy(colA.set(a)).lerp(colB.set(b), t);

const DROPS = 1400;
const FLAKES = 1500;
const BOX = [46, 22, 46];

export class Atmosphere {
  /** für den Rasen: wie nass, wie verschneit */
  ground = { uWet: { value: 0 }, uSnow: { value: 0 } };
  lamps = 0;
  sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private rain: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private snow: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  hemi = new THREE.HemisphereLight('#dfeaff', '#6d7264', 1);
  private pmrem: THREE.PMREMGenerator;
  private envScene = new THREE.Scene();
  private envSky: THREE.Mesh;
  private env: THREE.WebGLRenderTarget | null = null;
  private envKey = '';
  /** ab Stufe 3 liefert levels/sky.ts die Spiegelungen, dann wären diese hier umsonst gerechnet */
  replaced = false;
  private sunDir = new THREE.Vector3();

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer, private sun: THREE.DirectionalLight, low: boolean) {
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(300, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, cloud: { value: 0.4 }, night: { value: 0 }, t: { value: 0 } },
        vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 d; uniform vec3 top, mid, low, sunCol, sunDir; uniform float cloud, night, t;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
          float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
          void main(){
            vec3 v = normalize(d);
            vec3 c = v.y < 0.22 ? mix(low, mid, smoothstep(-0.02, 0.22, v.y)) : mix(mid, top, smoothstep(0.22, 0.85, v.y));
            float s = max(dot(v, normalize(sunDir)), 0.0);
            c += sunCol * (pow(s, 700.0) * 3.0 + pow(s, 12.0) * 0.22) * (1.0 - night) * (1.0 - cloud * 0.8);
            if (v.y > 0.0) {
              vec2 p = v.xz / (v.y + 0.18) * 1.3 + t * 0.006;
              float f = fbm(p), k = smoothstep(0.62 - cloud * 0.42, 0.85 - cloud * 0.25, f);
              vec3 lit = mix(mix(low, vec3(1.0), 0.55) * (1.0 - cloud * 0.35), top * 1.5, night * 0.85);
              c = mix(c, lit * (0.72 + 0.4 * fbm(p * 1.7 + 3.0)), k * smoothstep(0.0, 0.15, v.y) * 0.9);
              c += night * (1.0 - cloud) * step(0.9975, h(floor(v.xz / (v.y + 0.3) * 160.0))) * 0.6;
            }
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky, this.hemi);
    scene.fog = new THREE.Fog('#ffffff', 90, 260);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envSky = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), this.sky.material);
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(19, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#27421f' }));
    lawn.position.y = -1.5;
    this.envScene.add(this.envSky, lawn);

    const seeds = (n: number, copies: number) => {
      const a = new Float32Array(n * copies * 4);
      const pos = new Float32Array(n * copies * 3);
      for (let i = 0; i < n; i++) {
        const r = [rand(), rand(), rand(), i / n];
        for (let c = 0; c < copies; c++) {
          a.set(r, (i * copies + c) * 4);
          pos[(i * copies + c) * 3 + 1] = c;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('seed', new THREE.BufferAttribute(a, 4));
      return g;
    };
    const uniforms = () => ({ t: { value: 0 }, amount: { value: 0 }, mid: { value: new THREE.Vector3() }, light: { value: 1 }, px: { value: 1 } });
    const box = `attribute vec4 seed; uniform float t, amount, px; uniform vec3 mid; varying float a;
      const vec3 B = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
      vec3 wrap(vec3 p){ return mid + (fract((p - mid) / B + 0.5) - 0.5) * B; }`;
    this.rain = new THREE.LineSegments(
      seeds(low ? DROPS / 2 : DROPS, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: uniforms(),
        vertexShader: `${box} void main(){
          vec3 p = seed.xyz * B; p.y -= t * (21.0 + seed.x * 5.0); p.x -= t * 2.4; p = wrap(p);
          p += vec3(0.05, 0.62, 0.0) * position.y;
          a = seed.w < amount && p.y > 0.0 ? 0.34 - position.y * 0.26 : 0.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
        fragmentShader: 'varying float a; uniform float light; void main(){ if (a <= 0.0) discard; gl_FragColor = vec4(vec3(0.78, 0.86, 0.95) * light, a); }',
      }),
    );
    this.snow = new THREE.Points(
      seeds(low ? FLAKES / 2 : FLAKES, 1),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: uniforms(),
        vertexShader: `${box} void main(){
          vec3 p = seed.xyz * B; p.y -= t * (1.7 + seed.x * 1.5); p.x += sin(t * 0.9 + seed.y * 40.0) * 0.7 - t * 0.5; p.z += cos(t * 0.7 + seed.x * 40.0) * 0.6; p = wrap(p);
          a = seed.w < amount && p.y > 0.0 ? 0.9 : 0.0;
          vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q;
          gl_PointSize = clamp(px * (0.05 + seed.z * 0.06) / -q.z, 1.0, 14.0); }`,
        fragmentShader: 'varying float a; uniform float light; void main(){ float d = length(gl_PointCoord - 0.5); if (a <= 0.0 || d > 0.5) discard; gl_FragColor = vec4(vec3(light), a * smoothstep(0.5, 0.15, d)); }',
      }),
    );
    for (const o of [this.rain, this.snow]) {
      o.frustumCulled = false;
      o.renderOrder = 5;
      scene.add(o);
    }
  }

  /** day: 0 Tag, 1 Abend, 2 Nacht. mid: worauf die Kamera schaut, dort fällt der Niederschlag. */
  update(day: number, c: Conditions, t: number, cam: THREE.Vector3, mid: THREE.Vector3, pixels: number) {
    const i = Math.min(1, Math.floor(day));
    const k = day - i;
    const [a, b] = [LOOKS[i], LOOKS[i + 1]];
    const storm = Math.max(c.rain, c.snow);
    const night = THREE.MathUtils.smoothstep(day, 0.9, 1.9);
    const grey = storm * 0.8;
    const u = this.sky.material.uniforms;
    for (const key of ['top', 'mid', 'low'] as const) {
      mix(u[key].value, a[key], b[key], k);
      colB.set(GREY[key]).multiplyScalar(lerp(1, 0.09, night));
      u[key].value.lerp(colB, grey);
    }
    mix(u.sunCol.value, a.sun, b.sun, k);
    const dir = (j: number) => lerp(a.sunDir[j], b.sunDir[j], k);
    this.sunDir.set(dir(0), dir(1), dir(2));
    u.sunDir.value.copy(this.sunDir);
    u.cloud.value = 0.35 + storm * 0.6;
    u.night.value = night;
    u.t.value = t;
    this.sky.position.set(cam.x, 0, cam.z);

    const fog = this.scene.fog as THREE.Fog;
    mix(fog.color, a.fog, b.fog, k).lerp(colB.set('#a7b1ba').multiplyScalar(lerp(1, 0.12, night)), grey);
    fog.near = lerp(90, 45, storm);
    fog.far = lerp(260, 190, storm);

    // Bei Regen schluckt die Wolkendecke die Sonne, nachts leuchtet das Flutlicht unverändert weiter
    this.sun.color.copy(u.sunCol.value).lerp(colB.set('#e6edf5'), grey);
    this.sun.intensity = lerp(a.power, b.power, k) * (1 - storm * 0.55 * (1 - night));
    this.sun.position.copy(this.sun.target.position).add(this.sunDir);
    this.hemi.intensity = lerp(a.ambient, b.ambient, k) + storm * 0.55 * (1 - night) + c.cover * 0.25;
    this.lamps = Math.max(lerp(a.lamps, b.lamps, k), storm * 0.6);
    this.scene.environmentIntensity = lerp(a.env, b.env, k);
    this.ground.uWet.value = c.wet;
    this.ground.uSnow.value = c.cover;

    // Spiegelungen nur neu rechnen, wenn sich der Himmel sichtbar geändert hat
    const key = `${Math.round(day * 6)}/${Math.round(storm * 4)}`;
    if (!this.replaced && key !== this.envKey) {
      this.envKey = key;
      const old = this.env;
      this.env = this.pmrem.fromScene(this.envScene, 0.03, 0.1, 60);
      this.scene.environment = this.env.texture;
      old?.dispose();
    }

    const light = lerp(1, 0.75, night);
    for (const [o, n] of [[this.rain, c.rain], [this.snow, c.snow]] as const) {
      o.visible = n > 0.01;
      const w = o.material.uniforms;
      w.t.value = t;
      w.amount.value = n;
      w.light.value = light;
      w.px.value = pixels;
      // Box zwischen Kamera und Spielgeschehen
      w.mid.value.set(lerp(mid.x, cam.x, 0.45), 10.5, lerp(mid.z, cam.z, 0.45));
    }
  }

  /** Spiegelungen beim nächsten Bild neu rechnen */
  stale() {
    this.envKey = '';
  }

  dispose() {
    this.env?.dispose();
    this.pmrem.dispose();
    for (const o of [this.rain, this.snow]) {
      o.geometry.dispose();
      o.material.dispose();
    }
  }
}
