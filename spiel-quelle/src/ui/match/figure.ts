// Spielfigur: Menschenmodell mit Skelett, eigenem Trikot als Textur und aufgezeichneten Bewegungen.
import * as THREE from 'three';
import { rand } from './levels/rng';
import type { SPlayer } from '../../game/soccer';
import { ATLAS, BONES, CLIPS, HAIRS, humanGeometry, N, PART, type Clip } from './human';
import { SKIN, type Kit } from './kits';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const HAIR = ['#20150d', '#4a2c14', '#a87a35', '#0e0d0d', '#5e2a14'];
/** passend zu SKIN: Gesichtstyp (0 bis 2) */
const FACE = [0, 2, 1, 1, 0];
const id = (n: string) => BONES.findIndex((b) => b.n === n);
const B = {
  hips: id('hips'), spine: id('spine'), chest: id('chest'), neck: id('neck'), head: id('head'),
  clav: [id('clavL'), id('clavR')], arm: [id('armL'), id('armR')], fore: [id('foreL'), id('foreR')],
  thigh: [id('thighL'), id('thighR')], shin: [id('shinL'), id('shinR')], foot: [id('footL'), id('footR')],
};
/** Die Figur steht im Netz mit abgespreizten Armen: Drehung, bis sie herunterhängen */
const DOWN = [0, 1].map((s) => {
  const v = (b: number) => new THREE.Vector3(...BONES[b].j);
  return new THREE.Quaternion().setFromUnitVectors(v(B.fore[s]).sub(v(B.arm[s])).normalize(), new THREE.Vector3(0, -1, 0));
});
const DOWN_INV = DOWN.map((q) => q.clone().invert());

const shade = (c: string, f: number) => `#${new THREE.Color(c).multiplyScalar(f).getHexString()}`;

function atlas(kit: Kit, p: SPlayer, look: { skin: string; hair: string; style: number }) {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const font = (px: number, it = false) => `${it ? 'italic ' : ''}900 ${px}px 'Saira Condensed', 'Arial Narrow', sans-serif`;
  const main = p.gk ? kit.keeper : kit.shirt;
  const second = p.gk ? '#1a2032' : kit.sleeve;
  const shorts = p.gk ? '#1a2032' : kit.shorts;
  const text = p.gk ? '#111111' : kit.text;
  const rnd = (i: number) => Math.abs(Math.sin(p.id * 91.7 + i * 12.9898) * 43758.5) % 1;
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
  const folds = (n: number, w: number, y0: number, y1: number, k = 1) => {
    for (let i = 0; i < n; i++) {
      const x = rnd(i) * w;
      const y = y0 + rnd(i + 50) * (y1 - y0);
      g.save();
      g.translate(x, y);
      g.rotate(-0.5 + rnd(i + 99));
      const s = g.createLinearGradient(-22, 0, 22, 0);
      const col = i % 2 ? '0,0,0' : '255,255,255';
      s.addColorStop(0, `rgba(${col},0)`);
      s.addColorStop(0.5, `rgba(${col},${0.13 * k})`);
      s.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = s;
      g.beginPath();
      g.ellipse(0, 0, 22, 85, 0, 0, 7);
      g.fill();
      g.restore();
    }
  };

  area(PART.shirt, (w, h) => {
    g.fillStyle = main;
    g.fillRect(0, 0, w, h);
    g.fillStyle = second;
    for (const x of [256, 768]) g.fillRect(x - 24, 190, 48, h);
    g.fillRect(0, 0, w, 30);
    g.fillRect(0, h - 26, w, 12);
    folds(34, w, 150, h);
    g.fillStyle = text;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fit = (s: string, px: number, max: number, it = false) => {
      do g.font = font(px, it);
      while (g.measureText(s).width > max && --px > 18);
    };
    const num = String(p.shirt ?? p.num);
    const spon = kit.sponsor && !p.gk;
    // Brust liegt bei u = 0 (Bildrand), Rücken in der Mitte
    for (const x of [0, w]) {
      if (spon) {
        fit(kit.sponsor, 76, 300, true);
        g.fillText(kit.sponsor, x, 250);
      }
      g.font = font(spon ? 76 : 130);
      g.fillText(num, x, spon ? 335 : 245);
    }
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
    folds(9, w, 40, h - 40, 1.1);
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
  area(PART.hair, (w, h) => {
    g.fillStyle = look.style === 4 ? shade(look.skin, 0.42) : look.hair;
    g.fillRect(-4, -2, w + 8, h + 4);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.2)';
      g.fillRect(rnd(i) * w, 0, 1 + rnd(i + 7) * 2, h);
    }
  });
  area(PART.eye, (w, h) => {
    g.fillStyle = '#e9e7e2';
    g.fillRect(-4, -2, w + 8, h + 4);
    g.fillStyle = ['#3b2413', '#2f4a63', '#3a4a2a'][FACE[(p.id * 2 + p.team) % SKIN.length] ? 0 : p.id % 3];
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.215, 0, 7);
    g.fill();
    g.fillStyle = '#080605';
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.1, 0, 7);
    g.fill();
  });
  area(PART.skin, (w, h) => drawFace(g, w, h, look, rnd));

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Gesicht von vorn. Bildfeld: 17 cm breit, 25 cm hoch */
function drawFace(g: CanvasRenderingContext2D, w: number, h: number, look: { skin: string; hair: string; style: number }, rnd: (i: number) => number) {
  g.fillStyle = look.skin;
  g.fillRect(-4, -2, w + 8, h + 4);
  const m = w / 2;
  const soft = (x: number, y: number, rx: number, ry: number, col: string, a: number) => {
    g.save();
    g.translate(x, y);
    g.scale(rx, ry);
    const s = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    const k = new THREE.Color(col).convertLinearToSRGB();
    const rgb = `${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)}`;
    s.addColorStop(0, `rgba(${rgb},${a})`);
    s.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = s;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  const eye = FACE_Y.eye * h;
  const mouth = FACE_Y.mouth * h;
  const dark = shade(look.skin, 0.45);
  for (const s of [-1, 1]) {
    soft(m + s * 62, eye + 2, 46, 24, dark, 0.45);
    soft(m + s * 74, eye + 78, 44, 36, '#c4523c', 0.13);
    soft(m + s * 17, FACE_Y.nose * h + 6, 11, 8, dark, 0.75);
    // Braue
    g.strokeStyle = look.style === 4 ? '#1c120b' : shade(look.hair, 0.85);
    g.globalAlpha = 0.85;
    g.lineWidth = 9 + rnd(3) * 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(m + s * 32, eye - 35);
    g.quadraticCurveTo(m + s * 64, eye - 46 - rnd(5) * 5, m + s * 94, eye - 29);
    g.stroke();
    g.globalAlpha = 1;
  }
  if (rnd(8) > 0.45) {
    // Bartschatten
    soft(m, mouth + 34, 92, 62, look.hair, 0.42);
    soft(m, mouth - 20, 46, 13, look.hair, 0.38);
  }
  const lip = new THREE.Color(look.skin).lerp(new THREE.Color('#8c2f2b'), 0.42);
  g.fillStyle = `#${lip.getHexString()}`;
  g.beginPath();
  g.ellipse(m, mouth, 40, 13, 0, 0, 7);
  g.fill();
  g.strokeStyle = shade(look.skin, 0.25);
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(m - 38, mouth - 1);
  g.quadraticCurveTo(m, mouth + 4, m + 38, mouth - 1);
  g.stroke();
}
/** Höhen im Bildfeld (0 = oben) */
const FACE_Y = { eye: 0.56, nose: 0.71, mouth: 0.803 };

export type Act = { kind: 'kick' | 'pass' | 'slide' | 'dive' | 'cheer' | 'sad'; t: number; dur: number; side: number };

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const eu = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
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

  constructor(kit: Kit, p: SPlayer) {
    this.bones = BONES.map(() => new THREE.Bone());
    BONES.forEach((b, i) => {
      const o = b.p < 0 ? [0, 0, 0] : BONES[b.p].j;
      this.bones[i].position.set(b.j[0] - o[0], b.j[1] - o[1], b.j[2] - o[2]);
      if (b.p >= 0) this.bones[b.p].add(this.bones[i]);
    });
    const tone = (p.id * 2 + p.team) % SKIN.length;
    const face = FACE[tone];
    const hair = face === 0 ? HAIR[(p.id * 3 + p.team) % HAIR.length] : HAIR[p.id % 2 ? 0 : 3];
    const style = (p.id + p.team * 2) % HAIRS;
    const mat = new THREE.MeshStandardMaterial({ map: atlas(kit, p, { skin: SKIN[tone], hair, style }), roughness: 0.68 });
    this.mesh = new THREE.SkinnedMesh(humanGeometry(face, style), mat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.9);
    this.mesh.add(this.bones[0]);
    this.root.add(this.mesh);
    this.root.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.scale = 1.24 * (0.97 + ((p.id * 7) % 5) * 0.015);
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
    if (this.act && w && a && a.kind !== 'kick' && a.kind !== 'pass') this.applyAct(a, w);
  }

  /** Knochen zu einer Drehung hinblenden; Arme und Beine gerechnet ab „hängt gerade herunter“ */
  private to(b: number, w: number, x: number, y = 0, z = 0) {
    this.bones[b].quaternion.slerp(euler(x, y, z), w);
  }
  private armTo(s: number, w: number, x: number, z: number, elbow: number) {
    this.bones[B.arm[s]].quaternion.slerp(euler(x, 0, z).multiply(DOWN[s]), w);
    qa.copy(DOWN_INV[s]).multiply(euler(elbow)).multiply(DOWN[s]);
    this.bones[B.fore[s]].quaternion.slerp(qa, w);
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
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
    this.mesh.skeleton.dispose();
  }
}
