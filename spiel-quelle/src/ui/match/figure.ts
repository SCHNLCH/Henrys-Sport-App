// Spielfigur: Menschenmodell mit Skelett, eigenem Trikot als Textur und aufgezeichneten Bewegungen.
import * as THREE from 'three';
import { rand } from './levels/rng';
import type { SPlayer } from '../../game/soccer';
import { ATLAS, BONES, GLOVE, HANG, CLIPS, hairGeometry, humanGeometry, N, PART, type Clip } from './human';
import { type Kit } from './kits';
import { crest, maker, paintParts, pattern, sponsor } from '../trikot';
import { HAIRS, image, picture, TONES } from './looks';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const HAIR = ['#5c4330', '#8d6240', '#dcb478', '#3b332e', '#a0603a'];
/** je Hautbild: Gesichtstyp (0 bis 2) */
const FACE = [0, 2, 1, 1, 0];
const id = (n: string) => BONES.findIndex((b) => b.n === n);
const B = {
  hips: id('hips'), spine: id('spine'), chest: id('chest'), neck: id('neck'), head: id('head'),
  clav: [id('clavL'), id('clavR')], arm: [id('armL'), id('armR')], fore: [id('foreL'), id('foreR')], tw: [id('twL'), id('twR')], hand: [id('handL'), id('handR')],
  thigh: [id('thighL'), id('thighR')], shin: [id('shinL'), id('shinR')], foot: [id('footL'), id('footR')],
};
/** Die Figur steht im Netz mit abgespreizten Armen: Drehung, bis sie herunterhängen */
const hang = (k: 'arm' | 'fore' | 'hand' | 'tw') => HANG.map((h) => new THREE.Quaternion().fromArray(h[k]));
const DOWN = hang('arm');
const DOWN_FORE = hang('fore');
const DOWN_HAND = hang('hand');
const DOWN_TW = hang('tw');
const DOWN_INV = DOWN.map((q) => q.clone().invert());

function atlas(kit: Kit, p: Pick<SPlayer, 'id' | 'team' | 'num' | 'gk' | 'name' | 'shirt'>) {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const font = (px: number, it = false) => `${it ? 'italic ' : ''}900 ${px}px 'Saira Condensed', 'Arial Narrow', sans-serif`;
  const main = p.gk ? kit.keeper : kit.shirt;
  const second = p.gk ? '#1a2032' : kit.sleeve;
  const shorts = p.gk ? '#1a2032' : kit.shorts;
  const text = p.gk ? '#111111' : kit.text;
  const area = (part: number, draw: (w: number, h: number) => void) => {
    const [x, y, w, h] = ATLAS[part];
    g.save();
    g.beginPath();
    g.rect(x - 4, y - 2, w + 8, h + 4);
    g.clip();
    g.translate(x, y);
    draw(w, h);
    g.restore();
  };
  area(PART.shirt, (w, h) => {
    g.fillStyle = main;
    g.fillRect(0, 0, w, h);
    // Brust liegt bei u = 0 (Bildrand), Rücken in der Mitte. Das Muster läuft vorn und hinten gleich
    const muster = p.gk ? '' : kit.muster;
    if (muster)
      for (const x of [0, w / 2, w]) {
        g.save();
        g.beginPath();
        g.rect(x - 256, 0, 512, h);
        g.clip();
        g.translate(x - 256, 0);
        g.scale(5.12, 5.12);
        paintParts(g, pattern(muster, main, second, shorts), 0, 0);
        g.restore();
      }
    g.fillStyle = second;
    for (const x of [256, 768]) g.fillRect(x - 24, 190, 48, h);
    g.fillRect(0, 0, w, 16); // Kragen
    g.fillRect(0, h - 26, w, 12);
    g.fillStyle = text;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fit = (s: string, px: number, max: number, it = false) => {
      do g.font = font(px, it);
      while (g.measureText(s).width > max && --px > 18);
    };
    const num = String(p.shirt ?? p.num);
    const spon = !!kit.sponsor;
    /** ruhiges Feld unter Schrift, wenn das Muster stört */
    const calm = (x: number, y: number, bw: number, bh: number) => {
      if (!muster || ['nadel', 'punkte', 'verlauf', 'zacken'].includes(muster)) return;
      g.fillStyle = main;
      g.beginPath();
      g.roundRect(x - bw / 2, y - bh / 2, bw, bh, 14);
      g.fill();
    };
    for (const x of [0, w]) {
      if (spon) {
        paintParts(g, sponsor(kit.sponsor, 236, text, main, muster), x, 252);
      }
      if (kit.look) paintParts(g, crest(kit.look), x + 48, 120, 0.72);
      if (kit.maker) paintParts(g, maker(kit.maker, 78, text), x - 84, 166);
      g.fillStyle = text;
      g.font = font(spon ? 64 : 130);
      if (spon) calm(x, 344, 84, 64);
      g.fillStyle = text;
      g.fillText(num, x, spon ? 346 : 245);
    }
    calm(w / 2, p.name ? 232 : 240, 290, p.name ? 250 : 200);
    g.fillStyle = text;
    if (p.name) {
      const last = p.name.split(' ').slice(-1)[0];
      fit(last, 50, 260);
      g.fillText(last, w / 2, 140);
    }
    g.font = font(210);
    g.fillText(num, w / 2, p.name ? 275 : 240);
  });
  area(PART.sleeve, (w, h) => {
    // oben = Handseite des Ärmels (v läuft von der Schulter nach unten)
    g.fillStyle = p.gk ? main : kit.sleeve;
    g.fillRect(-4, -2, w + 8, h + 4);
    g.fillStyle = p.gk ? second : main;
    g.fillRect(-4, -2, w + 8, 46);
  });
  area(PART.shorts, (w, h) => {
    g.fillStyle = shorts;
    g.fillRect(-4, -2, w + 8, h + 4);
    g.fillStyle = p.gk ? kit.keeper : main === shorts ? kit.sleeve : main;
    g.fillRect(w - 16, 0, 24, h);
  });
  area(PART.sock, (w, h) => {
    g.fillStyle = main;
    g.fillRect(-4, -2, w + 8, h + 4);
    g.fillStyle = second;
    g.fillRect(-4, 60, w + 8, 46);
    g.fillRect(-4, 126, w + 8, 14);
  });
  area(PART.boot, (w, h) => {
    const col = ['#f25a24', '#eef1f6', '#1b1d24', '#d7f03c'][p.id % 4];
    g.fillStyle = col;
    g.fillRect(-4, -2, w + 8, h + 4);
    g.fillStyle = '#15171d';
    g.fillRect(-4, h * 0.82, w + 8, h);
    g.fillStyle = col === '#1b1d24' ? '#ffffff' : '#1b1d24';
    g.beginPath();
    g.moveTo(w * 0.3, h * 0.75);
    g.lineTo(w * 0.42, h * 0.2);
    g.lineTo(w * 0.5, h * 0.2);
    g.lineTo(w * 0.4, h * 0.75);
    g.fill();
  });
  if (p.gk) {
    // Handschuhe: Bund, heller Handrücken, Farbe des Torwarttrikots an den Fingern
    const [x, y, w, h] = GLOVE;
    for (const [c, a, b] of [['#1a2032', 0, 0.24], ['#f4f6fa', 0.24, 0.62], [kit.keeper, 0.62, 0.7], ['#f4f6fa', 0.7, 1]] as const) {
      g.fillStyle = c;
      g.fillRect(x, y + h * a, w, h * (b - a) + 1);
    }
  }
  // Schatten in den Falten
  g.globalCompositeOperation = 'multiply';
  g.drawImage(image('schatten'), 0, 0, 1024, 1024);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Haut und Augen aus dem Hautbild, Stofffalten als Neigung, Glanz je nach Stoff */
const SURFACE = /* glsl */ `
uniform sampler2D tSkin, tFold;
vec3 creased(vec3 n, vec2 uv, float k){
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 a = cross(q1, n), b = cross(n, q0);
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float d = max(dot(T, T), dot(B, B));
  vec2 f = (texture2D(tFold, uv).xy * 2.0 - 1.0) * k;
  return d == 0.0 ? n : normalize(n * sqrt(max(0.05, 1.0 - dot(f, f))) + (T * f.x + B * f.y) * inversesqrt(d));
}`;
function dressed(map: THREE.Texture, skin: THREE.Texture, fold: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.68 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tSkin: { value: skin }, tFold: { value: fold } });
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n#define SKINNED ( vMapUv.y > 1.5 )`)
      .replace('void main() {', `${SURFACE}\nvoid main() {`)
      .replace(
        '#include <map_fragment>',
        `vec4 clothC = texture2D(map, vMapUv), skinC = texture2D(tSkin, vMapUv);
        diffuseColor *= SKINNED ? skinC : clothC;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec2 at = fract(vMapUv);
        if (SKINNED) roughnessFactor = at.x > 0.56 && at.x < 0.78 && at.y > 0.17 && at.y < 0.38 ? 0.12 : 0.5;
        else roughnessFactor = at.x > 0.66 && at.x < 0.83 && at.y < 0.5 ? 0.34 : 0.78;`,
      )
      .replace('#include <normal_fragment_maps>', `if (!SKINNED) normal = creased(normal, vMapUv, 1.0);\n#include <normal_fragment_maps>`);
  };
  return m;
}

export type Act = { kind: 'kick' | 'pass' | 'slide' | 'dive' | 'cheer' | 'sad' | 'spin' | 'throw' | 'raise' | 'grab' | 'save'; t: number; dur: number; side: number };

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const eu = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const va = new THREE.Vector3();
const euler = (x: number, y = 0, z = 0) => qb.setFromEuler(eu.set(x, y, z));

/** Mischt einen Zeitpunkt eines Clips mit Anteil w in die Pose */
function mixClip(pose: Float32Array, c: Clip, t: number, w: number, loop: boolean): number {
  const f = (loop ? ((t % 1) + 1) % 1 * c.n : clamp(t, 0, 1) * (c.n - 1));
  const i = Math.min(c.n - 1, Math.floor(f));
  const j = loop ? (i + 1) % c.n : Math.min(c.n - 1, i + 1);
  const k = f - i;
  for (let b = 0; b < N; b++) {
    const a = (i * N + b) * 4;
    const e = (j * N + b) * 4;
    const o = b * 4;
    const s = c.q[a] * c.q[e] + c.q[a + 1] * c.q[e + 1] + c.q[a + 2] * c.q[e + 2] + c.q[a + 3] * c.q[e + 3] < 0 ? -1 : 1;
    let d = 0;
    for (let m = 0; m < 4; m++) d += pose[o + m] * c.q[a + m];
    const r = d < 0 ? -1 : 1;
    let len = 0;
    for (let m = 0; m < 4; m++) {
      const v = pose[o + m] * (1 - w) + r * (c.q[a + m] * (1 - k) + s * c.q[e + m] * k) * w;
      pose[o + m] = v;
      len += v * v;
    }
    len = Math.sqrt(len) || 1;
    for (let m = 0; m < 4; m++) pose[o + m] /= len;
  }
  return lerp(c.y[i], c.y[j], k);
}

export class Figure {
  root = new THREE.Group();
  private bones: THREE.Bone[];
  private pose = new Float32Array(N * 4);
  private phase = rand();
  private rest = rand();
  private yaw = 0;
  private lean = 0;
  private speed = 0;
  private act: Act | null = null;
  private scale: number;
  mesh: THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  hair: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  private own: THREE.Texture[];

  /** Handball: Ball in der Hand (0 nein, 1 halten, 2 prellen), Ausholen, Abwehrhaltung, Sprung (0 bis 1, -1 am Boden) und Sprunghöhe */
  hand: { carry: 0 | 1 | 2; beat: number; wind: number; guard: number; keeper: boolean; air: number; up: number } | null = null;
  private soft = { carry: 0, dribble: 0, wind: 0, guard: 0, air: 0 };

  /** size: Maßstab der Figur; beim Handball stehen echte Körpergrößen neben einem 2 m hohen Tor. gloves nur für Fußballtorwarte */
  constructor(kit: Kit, p: Pick<SPlayer, 'id' | 'team' | 'num' | 'gk' | 'name' | 'shirt'>, size = 1.24, gloves = p.gk) {
    this.bones = BONES.map(() => new THREE.Bone());
    BONES.forEach((b, i) => {
      const o = b.p < 0 ? [0, 0, 0] : BONES[b.p].j;
      this.bones[i].position.set(b.j[0] - o[0], b.j[1] - o[1], b.j[2] - o[2]);
      if (b.p >= 0) this.bones[b.p].add(this.bones[i]);
    });
    const tone = (p.id * 2 + p.team) % TONES;
    const face = FACE[tone];
    // dunkle Hauttypen: kurz geschoren oder Locken; helle: vier Schnitte und kurz geschoren
    const style = face === 1 ? [4, 3, 4, 1][(p.id + p.team) % 4] : [0, 1, 2, 0, 4, 2, 1][(p.id * 3 + p.team * 2) % 7];
    this.own = [atlas(kit, p), picture(`haut${tone}`), picture('falten', false)];
    this.mesh = new THREE.SkinnedMesh(humanGeometry(face, gloves), dressed(this.own[0], this.own[1], this.own[2]));
    if (style < HAIRS - 1) {
      const map = picture(`haar${style}`);
      this.own.push(map);
      const color = face === 0 ? HAIR[(p.id * 3 + p.team) % HAIR.length] : HAIR[3];
      this.hair = new THREE.Mesh(hairGeometry(face, style), new THREE.MeshStandardMaterial({ map, color, alphaTest: 0.35, bumpMap: map, bumpScale: 2.5, side: THREE.DoubleSide, roughness: 0.62 }));
      this.hair.receiveShadow = true;
      this.bones[B.head].add(this.hair);
    }
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.9);
    this.mesh.add(this.bones[0]);
    this.root.add(this.mesh);
    this.root.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.scale = size * (0.97 + ((p.id * 7) % 5) * 0.015);
    this.root.scale.setScalar(this.scale);
  }

  get angle() {
    return this.yaw;
  }
  play(kind: Act['kind'], dur: number, side = 1) {
    if (this.act?.kind === kind && this.act.t < this.act.dur) return;
    this.act = { kind, t: 0, dur, side };
  }
  clear() {
    this.act = null;
  }
  /** nasse Trikots glänzen und werden dunkler */
  wet(w: number) {
    this.mesh.material.roughness = 0.74 - w * 0.36;
    this.mesh.material.color.setScalar(1 - w * 0.14);
  }

  /** face: Blickrichtung als Winkel; pos ist schon in 3D-Koordinaten */
  update(x: number, z: number, speed: number, face: number, dt: number) {
    this.root.position.set(x, 0, z);
    const diff = Math.atan2(Math.sin(face - this.yaw), Math.cos(face - this.yaw));
    this.yaw += diff * Math.min(1, dt * 13);
    this.root.rotation.set(0, this.yaw, 0);
    this.lean += (clamp(-diff * 0.8, -0.28, 0.28) - this.lean) * Math.min(1, dt * 8);
    // weiche Übergänge zwischen Stehen, Traben und Sprint
    this.speed += (speed - this.speed) * Math.min(1, dt * 10);
    const v = this.speed;

    const { idle, walk, jog, run } = CLIPS;
    this.rest += dt / idle.dur;
    this.pose.fill(0);
    let y = mixClip(this.pose, idle, this.rest, 1, true);
    if (v > 0.15) {
      const wWalk = clamp(v / 1.1, 0, 1);
      const wJog = clamp((v - 1.6) / 1.6, 0, 1);
      const wRun = clamp((v - 3.6) / 2.2, 0, 1);
      // bei Tempo werden die Schritte länger und schneller
      const stride = lerp(lerp(walk.stride, jog.stride, wJog), run.stride, wRun) * this.scale * (1 + Math.max(0, v - 5) * 0.09);
      this.phase += (dt * v) / stride;
      y = lerp(y, mixClip(this.pose, walk, this.phase, wWalk, true), wWalk);
      if (wJog) y = lerp(y, mixClip(this.pose, jog, this.phase, wJog, true), wJog);
      if (wRun) y = lerp(y, mixClip(this.pose, run, this.phase, wRun, true), wRun);
    }
    const a = this.act;
    let w = 0;
    if (a) {
      a.t += dt;
      const k = a.t / a.dur;
      if (k >= 1) this.act = null;
      else {
        w = Math.min(1, k * 7, (1 - k) * 4);
        if (a.kind === 'kick' || a.kind === 'pass') {
          // Der Ball ist schon weg: kurz vor dem Treffpunkt einsteigen
          const c = CLIPS[a.kind === 'kick' ? 'shot' : 'pass'];
          const at = (c.hit - 0.07 + a.t * 1.15) / c.dur;
          y = lerp(y, mixClip(this.pose, c, at, w, false), w);
        }
      }
    }
    for (let b = 0; b < N; b++) this.bones[b].quaternion.set(this.pose[b * 4], this.pose[b * 4 + 1], this.pose[b * 4 + 2], this.pose[b * 4 + 3]);
    this.bones[0].position.y = BONES[0].j[1] + y;
    // in Kurven und beim Sprint in die Richtung legen
    const sprint = clamp((v - 5) / 4, 0, 1);
    this.bones[B.hips].quaternion.premultiply(euler(sprint * 0.12, 0, this.lean * clamp(v / 6, 0, 1)));
    this.bones[B.head].quaternion.multiply(euler(-sprint * 0.1));
    if (this.hand) this.handPose(this.hand, dt);
    if (this.act && w && a && a.kind !== 'kick' && a.kind !== 'pass') this.applyAct(a, w);
    if (this.hand) this.plant(Math.max(this.soft.guard, a?.kind === 'save' ? w : 0) * (1 - this.soft.air));
  }

  /** Gespreizte Beine sind kürzer: Körper absenken, bis der tiefere Fuß wieder auf dem Boden steht */
  private plant(w: number) {
    if (w < 0.01) return;
    const lift = this.root.position.y;
    this.root.updateMatrixWorld(true);
    const low = Math.min(...B.foot.map((b) => va.setFromMatrixPosition(this.bones[b].matrixWorld).y));
    this.root.position.y -= (low - lift - BONES[B.foot[0]].j[1] * this.root.scale.y) * w;
  }

  /** Knochen zu einer Drehung hinblenden; Arme und Beine gerechnet ab „hängt gerade herunter“ */
  private to(b: number, w: number, x: number, y = 0, z = 0) {
    this.bones[b].quaternion.slerp(euler(x, y, z), w);
  }
  private armTo(s: number, w: number, x: number, z: number, elbow: number) {
    this.bones[B.arm[s]].quaternion.slerp(euler(x, 0, z).multiply(DOWN[s]), w);
    qa.copy(DOWN_INV[s]).multiply(euler(elbow)).multiply(DOWN_FORE[s]);
    this.bones[B.fore[s]].quaternion.slerp(qa, w);
    this.bones[B.tw[s]].quaternion.slerp(DOWN_TW[s], w);
    this.bones[B.hand[s]].quaternion.slerp(DOWN_HAND[s], w);
  }

  /** Ort des Balls in der rechten Hand (Welt) */
  palm(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateWorldMatrix(true, true);
    const el = va.setFromMatrixPosition(this.bones[B.fore[1]].matrixWorld);
    out.setFromMatrixPosition(this.bones[B.hand[1]].matrixWorld);
    return out.addScaledVector(el.sub(out).normalize(), -0.17 * this.scale);
  }

  /** Haltungen beim Handball, über die Laufbewegung gelegt */
  private handPose(h: NonNullable<Figure['hand']>, dt: number) {
    const s = this.soft;
    const go = (k: keyof typeof s, v: number, speed: number) => (s[k] += (v - s[k]) * Math.min(1, dt * speed));
    go('carry', h.carry ? 1 : 0, 12);
    go('dribble', h.carry === 2 ? 1 : 0, 9);
    go('wind', h.wind, 16);
    go('guard', h.guard, 7);
    go('air', h.air >= 0 ? 1 : 0, h.air >= 0 ? 18 : 12);
    const out = [1, -1];
    if (s.guard > 0.01) {
      const g = s.guard;
      const bob = Math.sin(this.rest * 14) * 0.03;
      this.bones[0].position.y -= (h.keeper ? 0.07 : 0.11) * g;
      this.to(B.chest, g * 0.5, 0.1);
      for (const i of [0, 1]) {
        // tiefer Stand, Arme breit: Abwehr nach vorn gestreckt, Torwart seitlich hoch
        this.bones[B.thigh[i]].quaternion.premultiply(euler(-0.42 * g, 0, out[i] * 0.16 * g));
        this.bones[B.shin[i]].quaternion.premultiply(euler(0.62 * g));
        this.bones[B.foot[i]].quaternion.premultiply(euler(-0.2 * g));
        if (h.keeper) this.armTo(i, g * 0.92, -0.55 + bob, out[i] * 1.5, -1.0);
        else this.armTo(i, g * 0.85, -1.05 + bob, out[i] * 0.75, -0.55);
      }
    }
    if (s.carry > 0.01) {
      const hold = s.carry * (1 - s.dribble) * (1 - s.wind);
      if (hold > 0.01) {
        this.armTo(1, hold * 0.95, -0.75, -0.18, -1.35);
        this.armTo(0, hold * 0.7, -0.7, 0.05, -1.25);
      }
      if (s.dribble > 0.01) this.armTo(1, s.dribble * (1 - s.wind), -0.32 - h.beat * 0.28, -0.32, -0.55 - h.beat * 0.65);
    }
    if (s.wind > 0.01) {
      // Ausholen: Ellbogen auf Schulterhöhe, Ball hinter dem Kopf, linke Schulter vorn
      this.bones[B.chest].quaternion.multiply(euler(-0.12 * s.wind, -0.55 * s.wind));
      this.bones[B.head].quaternion.multiply(euler(0, 0.5 * s.wind));
      this.armTo(1, s.wind, -1.95, -1.75, -1.15);
      this.armTo(0, s.wind * 0.9, -1.45, 0.35, -0.25);
    }
    if (s.air > 0.01) {
      const k = h.air < 0 ? 1 : h.air;
      const tuck = s.air * Math.min(1, k * 5) * (k > 0.72 ? Math.max(0, (1 - k) / 0.28) : 1);
      // Absprung links, rechtes Knie hoch
      this.to(B.thigh[1], tuck, -1.15, 0, -0.3);
      this.to(B.shin[1], tuck, 1.5);
      this.to(B.thigh[0], tuck, 0.28, 0, 0.06);
      this.to(B.shin[0], tuck, 0.5);
      this.to(B.foot[0], tuck, 0.5);
      this.to(B.foot[1], tuck, 0.35);
    }
    this.root.position.y = h.up;
  }

  private applyAct(act: Act, w: number) {
    const k = act.t / act.dur;
    const hips = this.bones[0];
    const H = BONES[0].j[1];
    const out = [1, -1]; // links ist +x
    if (act.kind === 'slide') {
      hips.position.y = lerp(hips.position.y, 0.17, w);
      this.to(B.hips, w, -1.0, 0, 0.25);
      this.to(B.spine, w, 0.25);
      this.to(B.chest, w, 0.25);
      this.to(B.head, w, 0.3);
      this.to(B.thigh[1], w, -0.55);
      this.to(B.shin[1], w, 0.08);
      // linkes Bein liegt angewinkelt flach am Boden
      this.bones[B.thigh[0]].quaternion.slerp(euler(-0.6, 0, 0.35).multiply(qa.setFromAxisAngle(UP, -1.35)), w);
      this.to(B.shin[0], w, 1.9);
      this.armTo(0, w, 0.9, 0.7, -0.3);
      this.armTo(1, w, 0.5, -1.1, -0.4);
    } else if (act.kind === 'dive') {
      const up = Math.sin(Math.min(1, k * 1.5) * Math.PI) * 0.75;
      this.root.rotation.z = -act.side * 1.35 * w;
      this.root.position.y = 0.2 * w + up;
      for (const s of [0, 1]) {
        this.to(B.clav[s], w, 0, 0, out[s] * 0.35);
        this.armTo(s, w, -0.25, out[s] * 2.55, -0.15);
        this.to(B.thigh[s], w, s ? -0.7 : 0.1);
        this.to(B.shin[s], w, s ? 1.1 : 0.3);
      }
    } else if (act.kind === 'throw') {
      // Der Ball ist weg: Arm schnellt durch, Oberkörper dreht nach
      const r = Math.min(1, k * 3.2);
      const e = 1 - (1 - r) * (1 - r);
      this.bones[B.chest].quaternion.multiply(euler(lerp(-0.1, 0.32, e) * w, lerp(-0.5, 0.55, e) * w));
      this.bones[B.head].quaternion.multiply(euler(lerp(0, -0.2, e) * w, lerp(0.45, -0.45, e) * w));
      this.armTo(1, w, lerp(-1.8, -0.75, e), lerp(-1.75, -0.35, e), lerp(-1.0, -0.12, Math.min(1, e * 1.4)));
      this.armTo(0, w * 0.85, lerp(-1.3, 0.35, e), 0.45, -0.7);
    } else if (act.kind === 'raise') {
      // Block: beide Arme gestreckt nach oben
      this.root.position.y += Math.sin(Math.min(1, k * 1.25) * Math.PI) * 0.34;
      for (const s of [0, 1]) {
        this.to(B.clav[s], w, 0, 0, out[s] * 0.4);
        this.armTo(s, w, -0.12, out[s] * 2.82, -0.08);
      }
    } else if (act.kind === 'grab') {
      for (const s of [0, 1]) this.armTo(s, w, -1.45, out[s] * -0.05 + (s ? -0.12 : 0.12), -0.35);
      this.bones[B.spine].quaternion.multiply(euler(0.22 * w));
    } else if (act.kind === 'save') {
      // Parade: Arm und Bein derselben Seite schnellen heraus. side: Seite, Betrag über 1 = hoher Ball
      const high = Math.abs(act.side) > 1.5;
      const i = act.side > 0 ? 0 : 1;
      const o = out[i];
      const e = Math.min(1, k * 4);
      this.root.position.y += high ? Math.sin(Math.min(1, k * 1.3) * Math.PI) * 0.22 : 0;
      this.bones[B.hips].quaternion.premultiply(euler(0, 0, -o * 0.24 * w * e));
      this.armTo(i, w, -0.2, o * (high ? 2.35 : 1.05), -0.1);
      this.armTo(1 - i, w, -0.35, -o * (high ? 1.9 : 1.3), -0.4);
      this.bones[B.thigh[i]].quaternion.slerp(euler(-0.35, 0, o * (high ? 0.75 : 1.35)), w * e);
      this.to(B.shin[i], w, 0.12);
      this.to(B.thigh[1 - i], w * 0.7, -0.3, 0, -o * 0.12);
      this.to(B.shin[1 - i], w * 0.7, high ? 0.45 : 0.85);
      hips.position.y -= (high ? 0.1 : 0.2) * w;
    } else if (act.kind === 'spin') {
      // Drehung um den Ball, Arme halten die Balance
      this.root.rotation.y = this.yaw + k * k * (3 - 2 * k) * Math.PI * 2;
      for (const s of [0, 1]) this.armTo(s, w * 0.7, -0.1, out[s] * 0.9, -0.5);
    } else if (act.kind === 'cheer') {
      const beat = act.t * 5.2;
      const hop = Math.max(0, Math.sin(beat));
      const land = Math.max(0, -Math.sin(beat));
      hips.position.y = lerp(hips.position.y, H + hop * 0.26 - land * 0.1, w);
      this.to(B.hips, w, 0.06, Math.sin(act.t * 1.7) * 0.3);
      this.to(B.spine, w, -0.06);
      this.to(B.chest, w, -0.1, 0, Math.sin(beat / 2) * 0.07);
      this.to(B.head, w, -0.14);
      for (const s of [0, 1]) {
        const bend = land * 0.55 + hop * (s ? 0.75 : 0.2);
        this.to(B.thigh[s], w, -bend * 0.8, 0, out[s] * 0.07);
        this.to(B.shin[s], w, bend * 1.6);
        this.to(B.foot[s], w, hop * 0.5 - bend * 0.5);
        this.to(B.clav[s], w, 0, 0, out[s] * 0.3);
        // Fäuste nach oben, Ellbogen leicht gebeugt, abwechselnd pumpend
        this.armTo(s, w, -0.35 + Math.sin(beat + s * Math.PI) * 0.2, out[s] * 2.2, -0.75 + Math.sin(beat + s * 2) * 0.25);
      }
    } else {
      // Enttäuscht: Kopf und Schultern hängen
      this.to(B.chest, w, 0.18);
      this.to(B.neck, w, 0.25);
      this.to(B.head, w, 0.3);
      for (const s of [0, 1]) {
        this.armTo(s, w, 0.05, out[s] * 0.14, -0.18);
      }
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.own.forEach((t) => t.dispose());
    this.hair?.geometry.dispose();
    this.hair?.material.dispose();
    this.mesh.material.dispose();
    this.mesh.skeleton.dispose();
  }
}
