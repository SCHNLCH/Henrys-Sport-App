// LEVEL 7: ein Vorrat von 3.000 Teilchen. Jedes wird bei der Geburt einmal geschrieben, bewegt wird es im Vertex-Shader.
import * as THREE from 'three';
import { PITCH, type SoccerEvent, type SoccerState } from '../../../game/soccer';
import { DEPTH_GLSL } from './post';
import { rand } from './rng';
import { FAR_GLSL, U } from './shading';

const HALM = 0;
const DRECK = 1;
const RAUCH = 2;
const WASSER = 3;
const X = (y: number) => y - PITCH.W / 2;
const Z = (x: number) => PITCH.L / 2 - x;

export class Particles {
  scene = new THREE.Scene();
  private n: number;
  private next = 0;
  private from = -1;
  private count = 0;
  private a: Record<'born' | 'vel' | 'kind', THREE.InstancedBufferAttribute>;
  private mat: THREE.ShaderMaterial;
  private t = 0;
  private lastZ = 0;
  private end = -1;
  /** false: nichts in der Luft, der Durchgang entfällt */
  get busy() {
    return this.t <= this.end;
  }
  private wet = 0;
  u;

  constructor(low: boolean, sunCol: THREE.Color, amb: THREE.Color, fans: THREE.Color[]) {
    this.n = low ? 1500 : 3000;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = this.n;
    const make = () => {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    };
    this.a = { born: make(), vel: make(), kind: make() };
    this.a.born.array.fill(-100);
    for (const [k, v] of Object.entries(this.a)) g.setAttribute(k, v);
    this.u = { uNow: { value: 0 }, tDepth: { value: null as THREE.Texture | null }, uEye: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSunCol: { value: sunCol }, uAmb: { value: amb }, uBall: { value: new THREE.Vector3() }, tNoise: U.tNoise, uFan: { value: fans }, tFar: U.tFar, tCloudSh: U.tCloudSh, uSunW: U.uSunW, uCloudSh: U.uCloudSh, uActive: U.uActive, uSnowV: U.uSnowV };
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false, uniforms: this.u,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 born, vel, kind; uniform float uNow; uniform vec3 uActive, uBall;
        varying vec2 vQ; varying vec4 vK; varying float vA; varying vec3 vW; varying float vR; varying vec2 vS;
        void main(){
          vS = vec2(0.0); float t = uNow - born.w, life = vel.w, k = kind.x; vQ = position.xy; vK = kind; vA = 0.0; vR = 0.0; vW = vec3(0.0);
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          if (t < 0.0 || t > life) return;
          float q = t / life;
          // Luftwiderstand und Schwerkraft geschlossen gerechnet
          float drag = k < 0.5 ? 3.2 : k < 1.5 ? 1.0 : k < 2.5 ? 3.4 : 1.3, grav = k < 0.5 ? 6.0 : k < 1.5 ? 9.8 : k < 2.5 ? -0.35 : 9.8;
          float e = exp(-drag * t);
          vec3 v = vel.xyz * e, p = born.xyz + vel.xyz * (1.0 - e) / drag;
          v.y -= grav * t; p.y -= 0.5 * grav * t * t;
          if (k < 0.5) { p.x += sin(t * 9.0 + kind.w * 40.0) * 0.05 * t; p.z += cos(t * 7.0 + kind.w * 30.0) * 0.05 * t; }
          bool down = p.y < 0.012; if (down) { p.y = 0.012; v = vec3(0.0); }
          vec4 c = viewMatrix * vec4(p, 1.0); vec3 vv = mat3(viewMatrix) * v;
          float s = kind.y * (k > 1.5 && k < 2.5 ? 1.0 + 3.2 * sqrt(q) : 1.0);
          vec2 ax = vec2(0.0, 1.0); float len = s;
          float sp = length(vv.xy);
          // schnelle Teilchen werden dünne helle Striche
          if (k > 1.5 && k < 2.5) len = s;
          else if (sp > 0.6) { ax = vv.xy / sp; len = s + sp * 0.011; }
          else { float a = kind.w * 6.283 + t * (k < 0.5 ? 6.0 : 0.0); ax = vec2(cos(a), sin(a)); }
          float w = k < 0.5 ? s * 0.32 : k < 2.5 ? s : s * 0.5;
          if (down && k > 2.5) return;
          vS = ax * position.y + vec2(ax.y, -ax.x) * position.x; c.xy += ax * position.y * len + vec2(ax.y, -ax.x) * position.x * w;
          gl_Position = projectionMatrix * c; vW = (inverse(viewMatrix) * c).xyz; vR = s;
          float fade = k > 1.5 && k < 2.5 ? smoothstep(0.0, 0.08, q) * (1.0 - q) : 1.0 - smoothstep(0.75, 1.0, q);
          // dicht vor der Kamera und genau auf Ball oder aktivem Spieler durchsichtig
          float cam = smoothstep(0.6, 3.0, -c.z);
          vec3 toA = vec3(uActive.x, 1.0, uActive.z) - cameraPosition, toP = p - cameraPosition;
          float front = step(length(toP), length(toA));
          float near = length(cross(toP, normalize(toA))), nb = length(cross(toP, normalize(uBall - cameraPosition)));
          vA = fade * cam * mix(1.0, smoothstep(0.1, 0.75, near) * 0.8 + 0.1, front) * mix(1.0, smoothstep(0.1, 0.34, nb), step(length(toP), length(uBall - cameraPosition)));
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying vec4 vK; varying float vA; varying vec3 vW; varying float vR; varying vec2 vS;
        uniform vec3 uSunCol, uAmb, uFan[2]; uniform float uSnowV; uniform sampler2D tNoise;
        ${DEPTH_GLSL}
        ${FAR_GLSL}
        void main(){
          if (vA <= 0.001) discard;
          float k = vK.x, r = length(vQ); if (r > 1.0) discard;
          vec2 uv = gl_FragCoord.xy / vec2(textureSize(tDepth, 0));
          float gap = length(worldAt(uv, texture2D(tDepth, uv).r) - uCam) - length(vW - cameraPosition);
          if (k > 1.5 && k < 2.5) {
            // Rauch: Kugel aus Rauschen, zur Sonne hin hell, weich an allem, was dahinter steht
            vec2 q = vS * 0.21 + vK.w * vec2(7.3, 3.1); vec4 n = texture2D(tNoise, q), n2 = texture2D(tNoise, q * 2.3 + 0.37);
            float d = smoothstep(1.0, 0.15, r + (n.g * 0.65 + n2.g * 0.35 - 0.5) * 0.95), al = d * vA * smoothstep(0.0, 1.4, gap) * smoothstep(1.0, 0.8, r) * 0.42;
            if (al <= 0.003) discard;
            vec3 nv = normalize(vec3(vS + (n.rb - 0.5) * 0.9, sqrt(max(0.05, 1.0 - r * r))));
            float li = 0.5 + 0.5 * dot(nv, normalize((viewMatrix * vec4(uSunW, 0.0)).xyz));
            vec3 al3 = mix(vK.z > 0.75 && vK.z < 1.25 ? uFan[1] : uFan[0], vec3(0.5), fract(vK.z) > 0.25 ? 0.75 : 0.06);
            if (vK.z > 1.25) al3 = mix(uFan[1], vec3(0.5), 0.75);
            vec3 cs = al3 * (uSunCol * farShade(vW) * (0.06 + 0.22 * li * li) + uAmb * (0.6 + 0.3 * nv.y));
            gl_FragColor = vec4(cs * al, al); return;
          }
          float a = vA * step(-0.02, gap) * smoothstep(1.0, 0.6, r);
          if (a <= 0.002) discard;
          vec3 V = normalize(vW - cameraPosition); float back = pow(max(dot(V, uSunW), 0.0), 4.0);
          vec3 sun = uSunCol * farShade(vW) * cloudShade(vW);
          vec3 alb = k < 0.5 ? mix(vec3(0.05, 0.13, 0.02), vec3(0.15, 0.24, 0.05), vK.w) : k < 1.5 ? vec3(0.085, 0.06, 0.036) * (0.7 + vK.w * 0.6) : vec3(0.5, 0.56, 0.6);
          alb = mix(alb, vec3(0.8, 0.83, 0.88), uSnowV * step(0.5, fract(vK.w * 7.0)));
          vec3 c = alb * (sun * (0.2 + back * 0.7) + uAmb * 1.1);
          if (k < 0.5) c += alb * sun * 0.1;
          if (k > 2.5) { c = uAmb * 0.55 + sun * (0.10 + back * 1.6 + 0.35 * step(0.9, vK.w)); a *= 0.62; }
          gl_FragColor = vec4(c * a, a);
        }`,
    });
    const m = new THREE.Mesh(g, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
  }

  private add(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    if (this.from < 0) this.from = i;
    this.count++;
    this.end = Math.max(this.end, this.t + life);
    this.a.born.setXYZW(i, x, y, z, this.t);
    this.a.vel.setXYZW(i, vx, vy, vz, life);
    this.a.kind.setXYZW(i, kind, size, this.wet, rand());
  }
  /** Fächer aus Halmen, Erde oder Wasser; (dx, dz) ist die Richtung, in die es fliegt */
  private spray(x: number, z: number, dx: number, dz: number, power: number, amount: number, wet: number, y = 0.03) {
    this.wet = wet;
    const q = Math.hypot(dx, dz) || 1;
    const [ux, uz] = [dx / q, dz / q];
    const fan = (speed: number, side: number) => {
      const s = speed * (0.35 + rand());
      const o = (rand() - 0.5) * side * speed;
      return [ux * s - uz * o, uz * s + ux * o] as const;
    };
    const p = () => [x + (rand() - 0.5) * 0.3, z + (rand() - 0.5) * 0.3] as const;
    for (let i = 0; i < 34 * amount; i++) {
      const [a, b] = fan(power, 1.1);
      const [px, pz] = p();
      this.add(HALM, px, y + rand() * 0.05, pz, a, power * (0.35 + rand() * 0.75), b, 0.7 + rand() * 0.9, 0.034 + rand() * 0.045);
    }
    for (let i = 0; i < 20 * amount; i++) {
      const [a, b] = fan(power * 0.9, 0.9);
      const [px, pz] = p();
      this.add(DRECK, px, y, pz, a, power * (0.3 + rand() * 0.6), b, 0.5 + rand() * 0.8, 0.016 + rand() ** 2 * 0.045);
    }
    for (let i = 0; i < 30 * amount * wet; i++) {
      const [a, b] = fan(power * 1.2, 1.5);
      const [px, pz] = p();
      this.add(WASSER, px, y, pz, a, power * (0.3 + rand() * 0.8), b, 0.35 + rand() * 0.45, 0.013 + rand() * 0.02);
    }
  }

  private pots: { p: THREE.Vector3; until: number; tone: number }[] = [];
  /** Torjubel: farbiger Rauch aus dem Block, auf der Tribüne hinter dem Tor */
  cheer(from: THREE.Vector3[], team: number, z: number) {
    const near = from.filter((p) => p.x < 12).sort((a, b) => Math.hypot(a.x + 12, a.z - z * 1.2) - Math.hypot(b.x + 12, b.z - z * 1.2));
    this.pots = [0, 1, 3, 5, 7, 9].flatMap((i, k) => (near[i] ? [{ p: near[i], until: this.t + 4 + rand(), tone: team + (k % 2 ? 0.5 : 0) }] : []));
  }
  private puff(dt: number) {
    this.pots = this.pots.filter((q) => q.until > this.t);
    for (const { p, tone } of this.pots) {
      if (rand() > dt * 11) continue;
      this.wet = tone;
      const out = 0.6 / Math.hypot(p.x, p.z);
      this.add(RAUCH, p.x, p.y, p.z, p.x * out + (rand() - 0.5) * 3.4, 4 + rand() * 3, p.z * out + (rand() - 0.5) * 3.4, 4 + rand() * 2, 0.75 + rand() * 0.5);
    }
  }

  event(e: SoccerEvent, s: SoccerState, wet: number) {
    if (e.type === 'post') {
      for (let i = 0; i < 60 * wet; i++) this.add(WASSER, X(s.ball.y), s.ball.z, Z(s.ball.x), (rand() - 0.5) * 4, rand() * 3, (rand() - 0.5) * 4, 0.6, 0.012);
      return;
    }
    if (!('by' in e) || e.by === null) return;
    const p = s.players[e.by];
    const f = Math.hypot(p.fx, p.fy) || 1;
    if (e.type === 'kick') this.spray(X(p.y + (p.fy / f) * 0.4), Z(p.x + (p.fx / f) * 0.4), s.ball.vy, -s.ball.vx, e.kind === 'shot' ? 5.5 : 2.6, e.kind === 'shot' ? 2.5 : 0.6, wet);
    else if (e.type === 'tackle') for (let k = 0; k < 6; k++) this.spray(X(p.y + (p.fy / f) * k * 0.28), Z(p.x + (p.fx / f) * k * 0.28), p.fy, -p.fx, 4, 1.4, wet);
    else if (e.type === 'save') this.spray(X(p.y), Z(p.x), p.fy, -p.fx, 3, 2.5, wet);
  }

  /** Spielzeit weiterdrehen, Ball springt auf. Laufende Spieler wirbeln bewusst nichts auf. */
  step(dt: number, s: SoccerState, wet: number, turf: boolean) {
    if (dt <= 0) return;
    this.t += dt;
    this.puff(dt);
    if (!turf) return;
    this.wet = wet;
    const b = s.ball;
    if (this.lastZ < -1.6 && b.vz > 0.2 && b.z < 0.6) this.spray(X(b.y), Z(b.x), b.vy, -b.vx, 2 + Math.min(3, -this.lastZ * 0.4), 1.6, wet);
    else if (wet > 0.3 && b.z < 0.25 && b.owner === null && Math.hypot(b.vx, b.vy) > 6 && rand() < 0.7) for (let i = 0; i < 4; i++) this.add(WASSER, X(b.y), 0.05, Z(b.x), -b.vy * 0.12 + (rand() - 0.5) * 2, 0.8 + rand() * 1.6, b.vx * 0.12 + (rand() - 0.5) * 2, 0.4, 0.01);
    this.lastZ = b.vz;
  }

  /** nur die neu geborenen Teilchen hochladen */
  flush() {
    this.u.uNow.value = this.t;
    if (!this.count) return;
    const all = this.count >= this.n || this.from + this.count > this.n;
    for (const b of Object.values(this.a)) {
      b.clearUpdateRanges();
      if (!all) b.addUpdateRange(this.from * 4, this.count * 4);
      b.needsUpdate = true;
    }
    this.from = -1;
    this.count = 0;
  }
  dispose() {
    this.mat.dispose();
    this.scene.children.forEach((c) => (c as THREE.Mesh).geometry.dispose());
  }
}
