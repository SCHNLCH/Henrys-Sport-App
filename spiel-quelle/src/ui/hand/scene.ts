// 3D-Ansicht des Handballspiels: zeigt nur, was src/game/handball.ts ausrechnet.
import * as THREE from 'three';
import { clockOf, COURT, JUMP_S, type HandState, type HEvent } from '../../game/handball';
import type { Quality } from '../../storage';
import { Figure } from '../match/figure';
import { FOCUS, type Kit } from '../match/kits';
import { rand, seed } from '../match/levels/rng';
import { buildHall, hallLight, paint, REFLECT, wx, wz, type Hall } from './court';

const { L, goalH } = COURT;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** [ANNAHME] So hoch springen sie beim Sprungwurf */
const LEAP = 0.82;
const TRAIL = 12;
const CONFETTI = 160;
/** [ANNAHME] Ballradius etwas größer als echt (9,5 cm), damit man ihn auf dem Handy sieht */
const BALL = 0.125;

const UP = new THREE.Vector3(0, 1, 0);

export type HandView = 'flyover' | 'play';

export class HandScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.3, 140);
  private twin = new THREE.PerspectiveCamera(50, 1, 0.3, 140);
  private rt: THREE.WebGLRenderTarget;
  private env: THREE.WebGLRenderTarget;
  private hall: Hall;
  private figures: Figure[] = [];
  private referee: Figure;
  private ref = { x: 14, y: 2, arm: 0 };
  private sun: THREE.DirectionalLight;
  private ball: THREE.Mesh;
  private trail: THREE.InstancedMesh;
  private trailPos: THREE.Vector3[] = [];
  private ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private target: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private blobs: THREE.InstancedMesh;
  private bits: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; life: number }[] = [];
  private confetti: THREE.InstancedMesh;
  private pos = new THREE.Vector3(0, 9, 26);
  private aim = new THREE.Vector3();
  private cut = true;
  private ratio: number;
  private shake = 0;
  private joy = 0;
  private slow = 0;
  private frames = 0;
  private thin = 0;
  private t = 0;
  private tmp = new THREE.Object3D();
  private v = new THREE.Vector3();
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private ro: ResizeObserver;
  private low: boolean;
  view: HandView = 'flyover';
  /** Siebenmeter-Duell: feste Kamera hinter dem Werfer, beide Seiten werden gefeiert */
  duel = false;
  /** Mitspieler, den ein Pass jetzt träfe */
  hint: number | null = null;

  constructor(private canvas: HTMLCanvasElement, kits: [Kit, Kit], private names: [string, string], first: HandState, quality: Quality = 'auto') {
    seed(20261230);
    const low = (this.low = quality === 'sparsam');
    this.ratio = Math.min(low ? 1 : quality === 'hoch' ? 2.5 : 2, window.devicePixelRatio || 1);
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color('#141a24');
    this.scene.fog = new THREE.Fog('#1a2130', 34, 95);
    this.env = hallLight(r);
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.75;

    this.scene.add(new THREE.HemisphereLight('#e9f1ff', '#7a5a38', 0.75));
    const sun = (this.sun = new THREE.DirectionalLight('#fff6e6', 2.5));
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(low ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 2, far: 40 });
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 3;
    const rim = new THREE.DirectionalLight('#a9c6ff', 0.7);
    rim.position.set(-14, 9, -16);
    this.scene.add(sun, sun.target, rim);

    this.hall = buildHall(kits, low);
    this.scene.add(this.hall.group);
    this.rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 0 });
    this.hall.mirror.tex.value = this.rt.texture;
    this.hall.mirror.on.value = low ? 0 : 1;
    // Lampen müssen auch im Spiegelbild scheinen, sonst übersetzt die Grafikkarte jedes Bild neu
    this.scene.traverse((o) => o instanceof THREE.Light && o.layers.enable(REFLECT));

    const make = (kit: Kit, p: { id: number; team: 0 | 1; num: number; gk: boolean; shirt?: number }) => {
      const f = new Figure(kit, { ...p, name: undefined }, 1.09, false);
      f.hand = { carry: 0, beat: 0, wind: 0, guard: 0, keeper: p.gk, air: -1, up: 0 };
      f.root.traverse((o) => o.layers.enable(REFLECT));
      this.scene.add(f.root);
      return f;
    };
    this.figures = first.players.map((p) => make(kits[p.team], { id: p.id, team: p.team, num: p.shirt, shirt: p.shirt, gk: p.gk }));
    this.referee = make({ shirt: '#23c7a5', sleeve: '#15171c', shorts: '#15171c', text: '#15171c', keeper: '#15171c', sponsor: '' }, { id: 23, team: 0, num: 0, gk: false });

    const blob = paint(64, 64, (g) => {
      const s = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      s.addColorStop(0, 'rgba(20,8,0,0.7)');
      s.addColorStop(0.5, 'rgba(20,8,0,0.25)');
      s.addColorStop(1, 'rgba(20,8,0,0)');
      g.fillStyle = s;
      g.fillRect(0, 0, 64, 64);
    });
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.7 }), 16);
    this.blobs.frustumCulled = false;
    this.blobs.position.y = 0.012;
    this.scene.add(this.blobs);
    const circle = (a: number, b: number, color: string, opacity: number) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
      m.position.y = 0.02;
      this.scene.add(m);
      return m;
    };
    this.ring = circle(0.46, 0.58, FOCUS, 0.95);
    this.target = circle(0.42, 0.5, '#ffffff', 0.75);

    const skin = paint(256, 128, (g) => {
      // acht Felder in zwei Farben, dünne dunkle Nähte
      g.fillStyle = '#f3c522';
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = '#1b5fc1';
      for (let i = 0; i < 4; i++) g.fillRect(i * 64 + (i % 2) * 0, i % 2 ? 64 : 0, 64, 64);
      g.strokeStyle = '#142036';
      g.lineWidth = 3;
      for (let i = 0; i <= 4; i++) g.strokeRect(i * 64 - 64, 0, 64, 64), g.strokeRect(i * 64 - 64, 64, 64, 64);
    });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL, 24, 16), new THREE.MeshStandardMaterial({ map: skin, roughness: 0.6 }));
    this.ball.castShadow = true;
    this.ball.layers.enable(REFLECT);
    this.scene.add(this.ball);
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }), TRAIL);
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);
    this.confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.12, 0.2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CONFETTI);
    this.confetti.frustumCulled = false;
    this.confetti.visible = false;
    const cols = ['#ffbf02', '#ffffff', kits[0].shirt, kits[0].sleeve];
    for (let i = 0; i < CONFETTI; i++) this.confetti.setColorAt(i, new THREE.Color(cols[i % 4]));
    this.scene.add(this.confetti);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
  }

  get angle(): 'tor' | 'seite' {
    return this.camera.aspect > 1 ? 'seite' : 'tor';
  }

  /** Alles vor dem Anpfiff übersetzen und hochladen, damit die ersten Sekunden nicht ruckeln */
  async prepare(s: HandState, done: (k: number) => void) {
    const rest = () => new Promise<void>((ok) => setTimeout(ok));
    done(0.35);
    await rest();
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
    done(0.75);
    await rest();
    this.view = 'play';
    this.render(s, s, 1, 0.016);
    this.view = 'flyover';
    this.render(s, s, 1, 0.016);
    done(1);
  }

  private resize() {
    const w = this.canvas.clientWidth || 390;
    const h = this.canvas.clientHeight || 844;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.rt.setSize(Math.round((w * this.ratio) / 2), Math.round((h * this.ratio) / 2));
    const before = this.angle;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (before !== this.angle) this.cut = true;
  }

  setView(v: HandView) {
    if (v !== this.view) this.cut = true;
    this.view = v;
  }

  event(e: HEvent, s: HandState) {
    const f = 'by' in e && e.by !== undefined ? this.figures[e.by] : null;
    if (e.type === 'throw') f!.play('throw', e.style === 'pass' ? 0.36 : 0.46);
    else if (e.type === 'raise') f!.play('raise', 0.7);
    else if (e.type === 'grab') f!.play('grab', 0.5);
    else if (e.type === 'reach') {
      // Seite aus Sicht der Figur: Sie schaut ins Feld, links von ihr ist +x ihres eigenen Raums
      const k = Math.cos(f!.angle) >= 0 ? 1 : -1;
      f!.play('save', 0.75, (e.side || (rand() < 0.5 ? 1 : -1)) * k * (e.high ? 2 : 1));
    } else if (e.type === 'post') this.shake = 0.2;
    else if (e.type === 'call' && e.key === 'arm') this.ref.arm = 3;
    else if (e.type === 'call' && (e.key === 'zwei' || e.key === 'sieben' || e.key === 'rot')) this.ref.arm = Math.max(this.ref.arm, 1.6);
    else if (e.type === 'goal') {
      const net = this.hall.nets[s.ball.x > L / 2 ? 1 : 0];
      Object.assign(net, { hit: 1, x: wx(s.ball.y), y: s.ball.z - goalH / 2 });
      this.joy = e.team === 0 ? 1 : 0.5;
      this.shake = 0.25;
      f!.play('cheer', 1.7);
      const scorer = s.players[e.by];
      if ((e.team === 0 || this.duel) && !this.calm) this.burst(wx(scorer.y), wz(scorer.x));
      for (const p of s.players) if (p.team !== e.team && p.gk) this.figures[p.id].play('sad', 1.6);
    }
  }

  private burst(x: number, z: number) {
    this.bits = Array.from({ length: CONFETTI }, (_, i) => ({
      p: new THREE.Vector3(x + (i % 2 ? 3 : -3), 0.3, z + (rand() - 0.5) * 2),
      v: new THREE.Vector3((i % 2 ? -1 : 1) * rand() * 3.4, 5 + rand() * 5, (rand() - 0.5) * 4),
      r: new THREE.Euler(rand() * 6, rand() * 6, 0),
      life: 1,
    }));
    this.confetti.visible = true;
  }

  /** Bildschirmort über dem Kopf einer Figur, 0 bis 1 */
  headOf(id: number): { x: number; y: number } {
    const v = this.v.copy(this.figures[id].root.position);
    v.y += 2.25;
    v.project(this.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  render(a: HandState, s: HandState, k: number, dt: number) {
    this.t += dt;
    const u = this.hall.joy;
    u.uTime.value = this.t;
    this.joy = Math.max(0, this.joy - dt * 0.35);
    u.uJoy.value = lerp(u.uJoy.value, 0.07 + this.joy, Math.min(1, dt * 5));
    this.hall.boards.offset.x = (this.t * 0.02) % 1;
    this.hall.drawScore(s.score, clockOf(s), this.names);

    // --- Figuren ---
    const o = s.ball.owner;
    s.players.forEach((p, i) => {
      const q = a.players[i];
      const f = this.figures[i];
      const jumped = Math.hypot(p.x - q.x, p.y - q.y) > 1.5;
      const x = jumped ? p.x : lerp(q.x, p.x, k);
      const y = jumped ? p.y : lerp(q.y, p.y, k);
      const h = f.hand!;
      const air = p.jump >= 0 ? clamp(lerp(Math.max(0, q.jump), p.jump, k) / JUMP_S, 0, 1) : -1;
      h.air = air;
      h.up = air >= 0 ? 4 * air * (1 - air) * LEAP : 0;
      h.carry = o === p.id ? (s.grip.dribbling ? 2 : 1) : 0;
      h.beat = Math.abs(Math.cos(s.t * 7.2));
      h.wind = o === p.id && (p.jump >= 0 || s.charge !== null || (s.phase === 'seven' && s.phaseT > 1.5)) ? 1 : 0;
      const danger = this.duel ? p.gk && p.x > L / 2 : p.team !== s.side && Math.abs(s.ball.x - (p.team ? L : 0)) < 15;
      h.guard = p.out > 0 ? 0 : p.gk ? (danger ? 1 : 0.35) : danger && s.phase !== 'goal' && p.jump < 0 ? clamp(1.2 - Math.hypot(p.vx, p.vy) / 5, 0, 1) : 0;
      // Beim Rückwärts- und Seitwärtslaufen zählt das Tempo nur zum Teil als Schritt nach vorn
      const v = Math.hypot(p.vx, p.vy) * (p.jump >= 0 ? 0.1 : 1);
      f.update(wx(y), wz(x), v, Math.atan2(p.fy, -p.fx), dt);
      this.tmp.position.set(wx(y), 0, wz(x));
      this.tmp.rotation.set(0, 0, 0);
      this.tmp.scale.setScalar(1 - h.up * 0.4);
      this.tmp.updateMatrix();
      this.blobs.setMatrixAt(i, this.tmp.matrix);
    });
    // Schiedsrichter läuft auf der fernen Seite mit
    const rx = this.duel ? 35 : clamp(s.ball.x + (s.side ? 7 : -7), 5, 35);
    const vx = clamp((rx - this.ref.x) * 1.5, -5, 5);
    this.ref.x += vx * dt;
    this.ref.arm = Math.max(s.warned && s.phase === 'play' ? 0.3 : 0, this.ref.arm - dt);
    this.referee.hand!.wind = 0;
    if (this.ref.arm > 0) this.referee.play('raise', 1.2);
    this.referee.update(wx(1.2), wz(this.ref.x), Math.abs(vx), Math.atan2(s.ball.y - 1.2, -(s.ball.x - this.ref.x)), dt);
    this.tmp.position.set(wx(1.2), 0, wz(this.ref.x));
    this.tmp.scale.setScalar(1);
    this.tmp.updateMatrix();
    this.blobs.setMatrixAt(14, this.tmp.matrix);

    // --- Ball ---
    const b = this.ball.position;
    const bx = wx(lerp(a.ball.y, s.ball.y, k));
    const bz = wz(lerp(a.ball.x, s.ball.x, k));
    if (o !== null) {
      const palm = this.figures[o].palm(this.v);
      if (s.grip.dribbling) {
        // zwischen Hand und Boden
        const h = Math.abs(Math.cos(s.t * 7.2));
        b.set(palm.x, lerp(BALL, Math.max(0.5, palm.y - 0.08), h), palm.z);
      } else b.copy(palm);
    } else b.set(bx, lerp(a.ball.z, s.ball.z, k) + 0.02, bz);
    this.ball.rotation.x -= Math.hypot(s.ball.vx, s.ball.vy) * dt * 2.2;
    this.ball.rotation.y += dt * 1.5;
    this.tmp.position.set(b.x, 0, b.z);
    this.tmp.scale.setScalar(clamp(0.42 - b.y * 0.06, 0.1, 0.42));
    this.tmp.updateMatrix();
    this.blobs.setMatrixAt(15, this.tmp.matrix);
    this.blobs.instanceMatrix.needsUpdate = true;
    const fast = s.ball.kind === 'shot' && o === null;
    this.trailPos.unshift(b.clone());
    this.trailPos.length = Math.min(TRAIL, this.trailPos.length);
    for (let i = 0; i < TRAIL; i++) {
      const p = this.trailPos[i];
      this.tmp.position.copy(p ?? b);
      this.tmp.scale.setScalar(fast && p ? 1 - i / TRAIL : 0);
      this.tmp.updateMatrix();
      this.trail.setMatrixAt(i, this.tmp.matrix);
    }
    this.trail.instanceMatrix.needsUpdate = true;

    // --- Ringe ---
    const show = this.view === 'play' && s.phase !== 'goal' && s.phase !== 'half';
    const me = this.figures[s.controlled].root.position;
    this.ring.visible = show;
    this.ring.position.set(me.x, 0.02, me.z);
    this.target.visible = show && this.hint !== null;
    if (this.hint !== null) this.target.position.set(this.figures[this.hint].root.position.x, 0.02, this.figures[this.hint].root.position.z);

    // --- Netze, Konfetti ---
    for (const n of this.hall.nets) {
      if (n.hit <= 0.001) continue;
      n.hit *= Math.exp(-dt * 3);
      const at = n.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const wave = n.hit * Math.cos((1 - n.hit) * 12) * 0.55 * (n.end ? -1 : 1);
      for (let i = 0; i < at.count; i++) {
        const d = Math.hypot(n.base[i * 3] - n.x, n.base[i * 3 + 1] - n.y);
        at.setZ(i, n.base[i * 3 + 2] + wave * Math.exp(-d * d * 1.6));
      }
      at.needsUpdate = true;
    }
    if (this.confetti.visible) {
      let any = false;
      this.bits.forEach((c, i) => {
        c.life -= dt * 0.45;
        c.v.y -= 6 * dt;
        c.v.multiplyScalar(1 - dt * 0.9);
        c.p.addScaledVector(c.v, dt);
        c.r.x += dt * 7;
        any ||= c.life > 0;
        this.tmp.position.copy(c.p);
        this.tmp.rotation.copy(c.r);
        this.tmp.scale.setScalar(c.life > 0 && c.p.y > 0 ? 1 : 0);
        this.tmp.updateMatrix();
        this.confetti.setMatrixAt(i, this.tmp.matrix);
      });
      this.confetti.instanceMatrix.needsUpdate = true;
      this.confetti.visible = any;
    }

    this.shoot(s, bx, bz, dt);
    this.draw(dt);
  }

  /** Kamera: hochkant hinter dem Angriff, quer von der Seite */
  private shoot(s: HandState, bx: number, bz: number, dt: number) {
    const side = this.angle === 'seite';
    this.hall.nearSide.visible = !side;
    this.hall.behind.visible = side && this.view === 'play';
    const p = this.v;
    const l = this.tmp.position;
    let fov: number;
    if (this.view === 'flyover') {
      const a = this.t * 0.12;
      this.hall.nearSide.visible = this.hall.behind.visible = false;
      p.set(7 + Math.sin(a) * 4, 4.6, side ? 9 : 15 + Math.cos(a) * 2);
      l.set(-1, side ? 0.6 : 1.4, side ? -2 : -8);
      fov = side ? 42 : 58;
    } else if (this.duel) {
      this.hall.nearSide.visible = this.hall.behind.visible = false;
      p.set(0.35, 4.1, -7.6);
      l.set(0, side ? 0.1 : -0.9, -20);
      fov = side ? 39 : 56;
    } else if (side) {
      const z = clamp(bz, -11, 11);
      // ein Stück voraus in Angriffsrichtung
      const ahead = z + (s.side === 0 ? -2.4 : 2.4);
      p.set(19.5, 9.2, ahead * 0.93);
      l.set(-1.2, 0, ahead);
      fov = 37;
    } else {
      // Der Ball bleibt im mittleren Drittel; beim Angriff rückt das gegnerische Tor ins Bild
      const own = s.side === 1 && this.view === 'play';
      const lead = own ? -0.8 : 5.5;
      const z = clamp(bz, -13, 18);
      // In der Abwehr weiter zurück: Das eigene Tor bleibt über den Knöpfen sichtbar
      p.set(bx * 0.55, own ? 9.2 : 7.8, z + (own ? 12.6 : 10.2));
      l.set(bx * 0.72, 0.4, z - lead + 1.5);
      fov = 60;
    }
    const f = this.cut ? 1 : 1 - Math.exp(-dt * (this.view === 'play' ? 4.2 : 2));
    this.pos.lerp(p, f);
    this.aim.lerp(l, f);
    this.cut = false;
    this.shake = Math.max(0, this.shake - dt);
    const w = this.calm ? 0 : this.shake * 0.22;
    this.camera.position.set(this.pos.x + (rand() - 0.5) * w, this.pos.y + (rand() - 0.5) * w, this.pos.z);
    this.camera.lookAt(this.aim);
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    // Schattenlicht folgt dem Geschehen, in groben Schritten, damit die Ränder nicht wandern
    const [cx, cz] = [0, Math.round((this.view === 'play' ? bz : -4) / 2) * 2];
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(cx + 6, 19, cz + 5);
  }

  private draw(dt: number) {
    const r = this.renderer;
    const m = this.hall.mirror;
    this.camera.updateMatrixWorld();
    if (m.on.value) {
      // Spiegelbild im Boden: gleiche Kamera, an der Bodenebene gespiegelt
      const t = this.twin;
      t.position.set(this.camera.position.x, -this.camera.position.y, this.camera.position.z);
      t.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion).reflect(UP);
      t.lookAt(this.aim.x, -this.aim.y, this.aim.z);
      t.updateMatrixWorld();
      t.projectionMatrix.copy(this.camera.projectionMatrix);
      t.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);
      t.layers.set(REFLECT);
      m.mat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(t.projectionMatrix).multiply(t.matrixWorldInverse);
      const bg = this.scene.background;
      this.scene.background = null;
      r.shadowMap.autoUpdate = false;
      r.setRenderTarget(this.rt);
      r.setClearColor(0, 0);
      r.clear();
      r.render(this.scene, t);
      r.setRenderTarget(null);
      r.shadowMap.autoUpdate = true;
      this.scene.background = bg;
    }
    r.render(this.scene, this.camera);

    // Zu langsam: erst weniger Bildpunkte, dann ohne Spiegelung, dann weniger Publikum
    if (dt <= 0) return;
    this.frames++;
    this.slow += dt;
    if (this.frames < 60) return;
    const ms = (this.slow / this.frames) * 1000;
    this.frames = this.slow = 0;
    if (ms < 21 || document.hidden) return;
    if (this.ratio > 1.1) {
      this.ratio = Math.max(1, this.ratio * 0.84);
      this.resize();
    } else if (m.on.value) m.on.value = 0;
    else if (this.thin < 2) {
      this.thin++;
      this.hall.crowd.forEach((c) => (c.count = Math.floor(c.count * 0.7)));
    }
    else if (this.ratio > 0.62) {
      this.ratio *= 0.85;
      this.resize();
    }
  }

  dispose() {
    this.ro.disconnect();
    this.figures.forEach((f) => f.dispose());
    this.referee.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
          m.map?.dispose();
          m.dispose();
        }
      }
    });
    this.env.dispose();
    this.rt.dispose();
    this.renderer.dispose();
  }
}
