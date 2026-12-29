// Grafikstufen 1 bis 7: baut die neue Welt einmal auf und zeichnet sie in den HDR-Puffer.
// Spielregeln, Tempo und Steuerung kommen unverändert aus src/game/soccer.ts, die Kamera aus scene.ts.
import * as THREE from 'three';
import { PITCH, type SoccerEvent, type SoccerState } from '../../../game/soccer';
import type { Atmosphere } from '../atmosphere';
import type { Figure } from '../figure';
import type { Kit } from '../kits';
import { eye, hdr, Pass } from './post';
import { AIR_MIX, GRADE, HAZE, WET } from './effects';
import { Particles } from './particles';
import { coarse } from './lod';
import { Sky } from './sky';
import { rand, seed, state } from './rng';
import { lit, makeNoise, U } from './shading';
import { ballGeometry, ballMaterial, buildWorld, heightMap, makeMats, type Built, type Mats } from './stadium';

export interface WorldDeps {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  kits: [Kit, Kit];
  boards: THREE.Texture;
  screen: THREE.Texture;
  low: boolean;
  /** Bildpunkte in Millionen: Start und Obergrenze */
  budget: [number, number];
  legacyLights: THREE.Light[];
  sky: THREE.Object3D;
  ball: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  figures: Figure[];
  air: Atmosphere;
}
export interface Frame { dt: number; simDt: number; day: number; cur: SoccerState; t: number; joy: number; look: THREE.Vector3; skip: boolean; side: boolean }

export class World {
  level = 0;
  private built: Built;
  private mats: Mats;
  private main: THREE.WebGLRenderTarget;
  private size = new THREE.Vector2();
  private ball: THREE.Mesh;
  private ballLod: [THREE.BufferGeometry, THREE.BufferGeometry];
  private a = hdr();
  private b = hdr();
  private sky: Sky;
  private dust: Particles;
  private haze: Pass;
  private wet: Pass;
  private mixer: Pass;
  private low = hdr();
  private final = new Pass(GRADE, { tHdr: { value: null }, uExposure: U.uExposure, uSharp: { value: 0 }, uPop: { value: 0 } });
  /** Anteil der Bildschirmauflösung, in der die Welt gerechnet wird; der letzte Durchgang schärft nach */
  scale = 1;
  private most = 1;
  private vp = new THREE.Matrix4();
  private inv = new THREE.Matrix4();
  private idle = true;
  private frame = 0;
  private full: THREE.BufferGeometry[];
  private gear = 0;
  private hits: Record<number, { t: number; x: number; y: number }> = {};

  constructor(private d: WorldDeps) {
    const before = state();
    seed(4711);
    U.tNoise.value = makeNoise(rand);
    this.mats = makeMats();
    this.built = buildWorld(d.kits, this.mats, d.boards, d.screen, d.low);
    d.scene.add(this.built.group);
    this.ballLod = [ballGeometry(d.low ? 14 : 26), ballGeometry(7)];
    this.ball = new THREE.Mesh(this.ballLod[0], ballMaterial(this.mats));
    this.ball.castShadow = this.ball.receiveShadow = true;
    d.scene.add(this.ball);
    for (const f of d.figures) dress(f, this.mats);
    this.full = d.figures.map((f) => f.mesh.geometry);
    this.sky = new Sky(d.renderer, d.scene, d.low);
    this.dust = new Particles(d.low, this.sky.sunCol, this.sky.amb, d.kits.map((k) => new THREE.Color(k.shirt)));
    const s = this.sky;
    const lamp = { value: new THREE.Color(5.4, 5.7, 6) };
    const world = () => ({ tHdr: { value: null }, tDepth: { value: null }, uEye: { value: this.inv }, uCam: { value: d.camera.position }, uSeed: { value: 0 }, uTime: U.uTime, uNight: U.uNight, uSunCol: { value: s.sunCol }, uAmb: { value: s.amb }, uLampCol: lamp, tFar: U.tFar, tCloudSh: U.tCloudSh, uCloudSh: U.uCloudSh, uSunW: U.uSunW });
    this.haze = new Pass(HAZE, { ...world(), ...s.cloudU, uL: U.uL });
    this.mixer = new Pass(AIR_MIX, { tHdr: { value: null }, tDepth: { value: null }, uEye: { value: this.inv }, uCam: { value: d.camera.position }, tClouds: { value: null }, tHaze: { value: this.low.texture }, uL: U.uL });
    this.wet = new Pass(WET, { ...world(), ...s.skyU, tNoise: U.tNoise, tH: { value: heightMap() }, uVP: { value: this.vp }, uWetness: U.uWetV, uRain: { value: 0 }, uSeats: { value: new THREE.Color(d.kits[0].shirt).multiplyScalar(0.5) }, uSeats2: { value: new THREE.Color(d.kits[1].shirt).multiplyScalar(0.5) } });
    this.main = hdr({ depthBuffer: true, samples: d.low ? 0 : 4 });
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.resize();
    // der übrige Zufall (Konfetti, Regen) läuft weiter, als gäbe es diese Welt nicht
    seed(before);
  }

  setLevel(n: number) {
    this.level = n;
    U.uL.value = n;
    this.built.group.visible = this.ball.visible = n > 0;
    this.d.ball.visible = n === 0;
    if (n === 0) this.d.figures.forEach((f, i) => (f.mesh.geometry = this.full[i]));
    const own = n < 3;
    this.d.legacyLights.forEach((l) => (l.visible = own));
    this.d.sky.visible = own;
    U.uIblDiff.value = own ? 1 : 0;
    this.sky.show(!own);
    this.d.air.replaced = !own;
    this.d.air.stale();
  }

  /** calm: weniger Bewegung gewünscht, dann kein Rauch */
  event(e: SoccerEvent, s: SoccerState, calm = false) {
    if (e.type === 'goal' && this.level >= 4 && !calm) this.dust.cheer(this.built.smoke, e.team, PITCH.L / 2 - s.ball.x);
    if (this.level >= 7) this.dust.event(e, s, U.uWetV.value);
  }

  /** Zu langsam: erst Bildpunkte bis 70 %, dann Schattengröße, Zuschauer und Wolken, zuletzt bis 50 % */
  slower(): boolean {
    const before = this.scale;
    if (before > 0.7) this.zoom(Math.max(0.7, before * 0.88));
    else if (this.reduce()) return true;
    else this.zoom(Math.max(0.5, before * 0.88));
    return this.scale < before; // false = nichts mehr zu holen
  }
  /** Luft nach oben: wieder mehr Bildpunkte, aber nicht über limit */
  faster(limit: number): boolean {
    const before = this.scale;
    this.zoom(Math.max(before, Math.min(limit, this.most, before * 1.1)));
    return this.scale > before;
  }
  private zoom(to: number) {
    if (Math.abs(to - this.scale) < 0.01) return;
    this.scale = to;
    this.fit();
  }

  /** erst Schattengröße, dann Zahl der Zuschauer, dann Wolkenschritte. false = nichts mehr übrig */
  private reduce(): boolean {
    for (;;) {
      const g = this.gear++;
      if (g > 6) return false;
      if ((g === 0 || g === 3) && this.level >= 3 && this.sky.smallerShadows()) return true;
      if (g === 1 || g === 4) {
        for (const m of this.built.crowd) m.count = Math.floor(m.count * 0.6);
        return true;
      }
      if ((g === 2 || g === 5) && this.level >= 5 && this.sky.fewerSteps()) return true;
    }
  }

  resize() {
    this.d.renderer.getDrawingBufferSize(this.size);
    const mio = (this.size.x * this.size.y) / 1e6;
    const [first, top] = this.d.budget.map((b) => Math.min(1, Math.sqrt(b / mio)));
    this.most = top;
    this.scale = first;
    this.fit();
  }
  private fit() {
    const x = Math.max(2, Math.round(this.size.x * this.scale));
    const y = Math.max(2, Math.round(this.size.y * this.scale));
    for (const t of [this.main, this.a, this.b]) t.setSize(x, y);
    this.low.setSize(Math.ceil(x / 2), Math.ceil(y / 2));
    this.sky.resize(x, y);
    this.final.u.uSharp.value = this.scale < 0.98 ? 0.55 : 0;
  }

  /** Netz nach Größe im Bild: Zuschauer, Sitze und Spieler weit weg brauchen nur einen Bruchteil der Dreiecke */
  private detail() {
    const cam = this.d.camera;
    const px = this.main.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    const high = (m: THREE.InstancedMesh, size: number) => {
      if (!m.boundingSphere) m.computeBoundingSphere();
      return (size * px) / Math.max(1, cam.position.distanceTo(m.boundingSphere!.center) - m.boundingSphere!.radius);
    };
    for (const m of this.built.crowd) {
      const h = high(m, 1.75);
      m.geometry = m.userData.lods[h > 190 ? 0 : h > 44 ? 1 : 2];
    }
    for (const m of this.built.photographers) {
      const g = m.userData.lods[1] as THREE.BufferGeometry;
      if (!g.boundingBox) g.computeBoundingBox();
      m.geometry = m.userData.lods[(1.3 * px) / Math.max(1, g.boundingBox!.distanceToPoint(cam.position)) > 70 ? 0 : 1];
    }
    for (const m of this.built.seats) m.geometry = m.userData.lods[high(m, 0.8) > 45 ? 0 : 1];
    this.d.figures.forEach((f, i) => {
      const h = (2.2 * px) / Math.max(1, cam.position.distanceTo(f.root.position));
      f.mesh.geometry = h > 420 ? this.full[i] : coarse(this.full[i], h > 170 ? 0.018 : 0.034);
    });
  }

  /** Puffer, in den die Welt gezeichnet wird: Die Grafikprogramme hängen von ihm ab */
  get target() {
    return this.main;
  }
  /** alle Durchgänge dieser Stufe im Hintergrund übersetzen, auch die gerade nicht gebrauchten (Regen, Spritzer) */
  compilePasses() {
    const { renderer: r, camera } = this.d;
    const l = this.level;
    r.setRenderTarget(this.a);
    for (const p of [...(l >= 3 ? this.sky.passes(l) : []), ...(l >= 4 ? [this.haze, this.mixer] : []), ...(l >= 6 ? [this.wet] : [])]) p.compile(r);
    if (l >= 4) r.compile(this.dust.scene, camera);
    r.setRenderTarget(null);
    this.final.compile(r);
  }

  hitNet(end: number, x: number, y: number) {
    this.hits[end] = { t: 1, x, y };
  }

  render(f: Frame) {
    const { renderer: r, scene, camera } = this.d;
    U.uTime.value = f.t;
    U.uJoy.value = f.joy;
    U.uNight.value = THREE.MathUtils.smoothstep(f.day, 0.9, 1.9);
    U.uSnowV.value = f.cur.cond.cover;
    // Nass ist der Platz nur, wenn es wirklich regnet oder geregnet hat
    U.uWetV.value = f.cur.cond.wet;
    U.uExposure.value = [0.98, 0.98, 1.45, 1.2, 1.15, 1.15, 1.2, 1.2][this.level] * (this.level >= 3 ? 1 - 0.5 * f.cur.cond.cover : 1);
    U.uActive.value.copy(this.d.figures[f.cur.controlled].root.position);
    this.built.nearSide.visible = !f.side;
    this.built.emit.uLamps.value = this.d.air.lamps;
    // Der Ball übernimmt Lage und Drehung; aus der Ferne reicht das gröbere Netz
    this.ball.position.copy(this.d.ball.position);
    this.ball.quaternion.copy(this.d.ball.quaternion);
    (this.ball.material as THREE.MeshStandardMaterial).color.copy(this.d.ball.material.color);
    this.ball.geometry = this.ballLod[camera.position.distanceTo(this.ball.position) * Math.tan((camera.fov * Math.PI) / 360) > 5 ? 1 : 0];
    this.waveNets(f.simDt);
    const fog = scene.fog as THREE.Fog;
    fog.near = 260;
    fog.far = 1500;
    const storm = Math.max(f.cur.cond.rain, f.cur.cond.snow);
    const focus = v1.copy(U.uActive.value).add(this.ball.position).multiplyScalar(0.5);
    if (focus.distanceTo(this.ball.position) > 5) focus.copy(this.ball.position);
    this.sky.update(this.level, f.day, storm, f.cur.cond.cover, f.t, focus, f.look);
    if (this.level >= 4) fog.near = fog.far = 1e6;
    else if (this.level === 3) fog.color.copy(this.sky.amb).multiplyScalar(1.1);
    if (this.level >= 4) this.dust.step(f.simDt, f.cur, U.uWetV.value, this.level >= 7);
    U.uSweat.value = THREE.MathUtils.smoothstep(f.cur.time, 30, 200);

    camera.updateMatrixWorld();
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (f.dt > 0) this.frame++;
    r.setRenderTarget(null);
    if (f.skip) {
      this.idle = true;
      return;
    }
    eye(this.inv, camera);
    this.detail();
    this.sky.castNow(this.frame, this.idle || f.dt === 0);
    this.idle = false;

    r.setRenderTarget(this.main);
    r.clear();
    r.render(scene, camera);
    let cur = this.main;
    const run = (p: Pass) => {
      const to = cur === this.a ? this.b : this.a;
      p.u.tHdr.value = cur.texture;
      if (p.u.tDepth) p.u.tDepth.value = this.main.depthTexture;
      if (p.u.uSeed) p.u.uSeed.value = this.frame % 8;
      p.draw(r, to);
      cur = to;
    };
    if (this.level >= 6 && U.uWetV.value > 0.02) {
      this.wet.u.uRain.value = f.cur.cond.rain;
      run(this.wet);
    }
    if (this.level >= 4) {
      if (this.level >= 5) this.mixer.u.tClouds.value = this.sky.drawClouds(this.main.depthTexture!, this.inv, camera.position, this.frame);
      this.haze.u.tDepth.value = this.main.depthTexture;
      this.haze.draw(r, this.low);
      run(this.mixer);
    }
    if (this.level >= 4 && this.dust.busy) {
      this.dust.flush();
      this.dust.u.tDepth.value = this.main.depthTexture;
      this.dust.u.uEye.value.copy(this.inv);
      this.dust.u.uCam.value.copy(camera.position);
      this.dust.u.uBall.value.copy(this.ball.position);
      const auto = r.autoClear;
      r.autoClear = false;
      r.setRenderTarget(cur);
      r.render(this.dust.scene, camera);
      r.autoClear = auto;
    }
    this.final.u.uPop.value = this.level >= 3 ? 1 : 0;
    this.final.u.tHdr.value = cur.texture;
    this.final.draw(r, null);
  }

  private waveNets(dt: number) {
    for (const n of this.built.nets) {
      const h = this.hits[n.end];
      if (!h || h.t <= 0) continue;
      h.t = Math.max(0, h.t - dt * 0.9);
      const pos = n.mesh.geometry.getAttribute('position');
      const amp = Math.sin(Math.min(1, (1 - h.t) * 5) * Math.PI * 0.5) * h.t * (0.85 + 0.3 * Math.sin(h.t * 22));
      for (let i = 0; i < pos.count; i++) pos.setZ(i, n.base[i * 3 + 2] + n.end * amp * 0.75 * Math.exp(-((n.base[i * 3] - h.x) ** 2 + (n.base[i * 3 + 1] - h.y) ** 2) / 1.4));
      pos.needsUpdate = true;
    }
  }

  dispose() {
    for (const m of [...this.built.crowd, ...this.built.seats, ...this.built.photographers]) for (const g of m.userData.lods) g.dispose();
    this.d.figures.forEach((f, i) => (f.mesh.geometry = this.full[i]));
    for (const t of [this.main, this.a, this.b, this.low]) t.dispose();
    for (const p of [this.final, this.haze, this.mixer, this.wet]) p.dispose();
    this.sky.dispose();
    this.dust.dispose();
    this.ballLod.forEach((g) => g.dispose());
    Object.values(this.mats.detail).forEach((t) => t.value.dispose());
    U.tNoise.value?.dispose();
  }
}

const v1 = new THREE.Vector3();

/** LEVEL 2 für die Spieler: Maschenstoff auf Trikot, Hose und Stutzen, feine Haut, Rasenflecken an Knien und Hose */
function dress(f: Figure, mats: Mats) {
  const m = f.mesh.material;
  if (f.hair) {
    lit(f.hair.material);
    f.hair.material.needsUpdate = true;
  }
  lit(m, {
    uniforms: { tStoff: mats.detail.stoff, tLeder: mats.detail.leder },
    pars: 'uniform sampler2D tStoff, tLeder; uniform float uSweat; varying vec3 vRest;',
    vertexPars: 'varying vec3 vRest;',
    vertex: 'vRest = position;',
    body: /* glsl */ `if (uL > 1.5) {
      vec2 au = vMapUv; bool skin = au.y > 1.5; bool shirt = au.y > 0.5 && !skin; bool cloth = shirt || (!skin && au.x > 0.345 && au.x < 0.655);
      // Hosenfalten flacher: steile Falten fingen sonst das Grün des Rasens als Streifen ein
      if (cloth && !shirt) normal = normalize(mix(nonPerturbedNormal, normal, 0.4));
      vec2 cu = shirt ? au * vec2(26.0, 26.0) : vRest.xy * 34.0;
      float pf = fine(max(length(dFdx(cu)), length(dFdy(cu))), 1.0);
      vec4 w = mix(texture2D(tLeder, cu * 0.6), texture2D(tStoff, cu), cloth ? 1.0 : 0.0); vec4 n1 = texture2D(tNoise, vRest.xy * 1.7 + vRest.z), n2 = texture2D(tNoise, vRest.xy * 0.6 + 0.4);
      vec2 b = (w.rg * 2.0 - 1.0) * pf;
      vec3 tx = normalize(cross(vec3(0.0, 1.0, 0.0), normal) + 1e-4), ty = cross(normal, tx);
      normal = normalize(normal - (tx * b.x + ty * b.y) * (cloth ? 0.42 : 0.16));
      if (cloth) { diffuseColor.rgb *= mix(1.0, 0.74 + w.a * 0.42, pf) * (0.95 + n1.r * 0.1); roughnessFactor = max(roughnessFactor, 0.74) - uWetV * 0.06; lvAO = mix(1.0, w.b, pf * 0.7);
        // eingestricktes Zackenmuster Ton in Ton, nur auf dem Trikot
        if (shirt) { float z = abs(fract(au.y * 15.0 + abs(fract(au.x * 8.0) - 0.5) * 0.9) - 0.5) * 2.0, zf = fwidth(z); z = smoothstep(0.5 - zf - 0.04, 0.5 + zf + 0.04, z); diffuseColor.rgb *= 0.955 + 0.075 * z; roughnessFactor -= 0.06 * z; }
        // Flaum am Rand: Stoff leuchtet flach angesehen auf, Plastik nicht
        float rim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); diffuseColor.rgb *= 1.0 + 0.55 * rim * rim * rim * (1.0 - uWetV);
        // Schweiß: dunklere Stellen an Brust und Rücken
        float sw = uSweat * (1.0 - uWetV) * smoothstep(0.35, 0.7, n2.r * 0.6 + n1.g * 0.4) * smoothstep(0.95, 1.15, vRest.y) * smoothstep(1.5, 1.35, vRest.y); diffuseColor.rgb *= 1.0 - 0.26 * sw; roughnessFactor -= 0.12 * sw;
      } else if (skin) {
        // feuchte Haut glänzt; aus der Nähe einzelne Tropfen
        float wetS = max(uSweat * 0.8, uWetV); roughnessFactor = mix(roughnessFactor, 0.34, wetS * 0.75 * (0.65 + 0.5 * n1.r));
        vec2 dq = vec2(vRest.x + vRest.z * 0.7, vRest.y) * 95.0, di = floor(dq), rn = fract(sin(vec2(dot(di, vec2(127.1, 311.7)), dot(di, vec2(269.5, 183.3)))) * 43758.5453);
        vec2 dv = fract(dq) - 0.3 - 0.4 * rn; float dr = 0.1 + 0.16 * rn.x, dl = length(dv * vec2(1.0, 0.8)), near = fine(max(length(dFdx(dq)), length(dFdy(dq))), 0.08);
        float drop = smoothstep(dr, dr * 0.6, dl) * step(1.0 - wetS * 0.55, rn.y) * near;
        normal = normalize(normal + (tx * dv.x + ty * dv.y) / dr * 0.55 * drop); roughnessFactor = mix(roughnessFactor, 0.12, drop);
      }
      float soil = smoothstep(0.55, 0.75, n1.g * 0.6 + n2.r * 0.4) * smoothstep(1.05, 0.35, vRest.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.07, 0.03), soil * 0.45);
    }`,
  });
  m.needsUpdate = true;
}
