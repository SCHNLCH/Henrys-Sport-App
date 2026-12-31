// 3D-Szene des Finales (Three.js): Stadion, Publikum, Spielfiguren, Ball, Kamera, Effekte.
// Zeigt nur an, was src/game/soccer.ts ausrechnet. Alles wird aus Grundformen und selbst gezeichneten
// Texturen gebaut: keine fremden Modelle, keine Logos.
import { paintParts, sponsor } from '../trikot';
import * as THREE from 'three';
import { rand, seed } from './levels/rng';
import { PITCH, type SoccerEvent, type SoccerState } from '../../game/soccer';
import { levelChosen, loadLevel, MAX_LEVEL, saveAutoLevel, saveLevel, type Quality } from '../../storage';
import { Atmosphere } from './atmosphere';
import { Figure } from './figure';
import { FOCUS, SKIN, type Kit } from './kits';
import { World } from './levels/world';
import { glowing, lit } from './levels/shading';

const { L, W, goalW, goalH } = PITCH;
/** Spielfeld-Meter -> 3D: rechts = +X, vorwärts (Richtung gegnerisches Tor) = -Z */
const wx = (y: number) => y - W / 2;
const wz = (x: number) => L / 2 - x;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const FONT = "900 %px 'Saira Condensed', 'Arial Narrow', sans-serif";
const font = (px: number, italic = false) => (italic ? 'italic ' : '') + FONT.replace('%', String(px));

/** 'tor' = Blick von Tor zu Tor (hochkant), 'seite' = Blick von der Seitentribüne (quer) */
export type Angle = 'tor' | 'seite';
export type View = 'flyover' | 'play' | 'celebrate' | 'replay';
/** Übungsspiele: feste oder mitlaufende Kamera, Hütchen und Zielkreis (Feldkoordinaten, Höhe) */
export interface DrillView {
  pos: [number, number, number];
  look: [number, number, number];
  fov: [number, number];
  cones: { x: number; y: number; on: boolean }[];
  target: { y: number; z: number; color: string } | null;
  /** Zielrichtung am Boden */
  aim: { x: number; y: number; fx: number; fy: number } | null;
}

function canvasTexture(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------------- Texturen ----------------

function pitchTexture(PX: number) {
  const Z = PX / 20; // Zeichnung ist auf 20 Pixel je Meter ausgelegt
  const mX = 6; // Rand neben dem Feld in Metern
  const mZ = 8;
  const t = canvasTexture((W + mX * 2) * PX, (L + mZ * 2) * PX, (g) => {
    const w = g.canvas.width;
    const h = g.canvas.height;
    g.fillStyle = '#3d6428';
    g.fillRect(0, 0, w, h);
    const X = (y: number) => (y + mX) * PX;
    const Y = (x: number) => (L - x + mZ) * PX;
    // Mähmuster: breite Bahnen quer zum Feld, leicht unregelmäßig wie von einem echten Mäher
    const N = 14;
    for (let i = -1; i <= N; i++) {
      g.fillStyle = i % 2 ? '#4a752f' : '#3f6829';
      g.fillRect(0, Y(((i + 1) * L) / N), w, (L / N) * PX + 1);
    }
    // Fleckiges Grün: große weiche Unterschiede in Farbe und Dichte
    const blot = (x: number, y: number, rad: number, col: string, a: number) => {
      const s = g.createRadialGradient(x, y, 0, x, y, rad);
      s.addColorStop(0, `rgba(${col},${a})`);
      s.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = s;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    };
    for (let i = 0; i < 420; i++) blot(rand() * w, rand() * h, (20 + rand() * 90) * Z, ['150,160,60', '30,60,20', '96,130,52'][i % 3], 0.05 + rand() * 0.07);
    // abgespielte Stellen: Mitte, Strafräume, Seitenlinie der Linienrichter
    const worn = (cx: number, cy: number, sx: number, sy: number, n: number) => {
      for (let i = 0; i < n; i++) blot(X(cy + (rand() + rand() - 1) * sy), Y(cx + (rand() + rand() - 1) * sx), (3 + rand() * 14) * Z, '128,112,66', 0.1 + rand() * 0.14);
    };
    worn(L / 2, W / 2, 5, 6, 90);
    for (const x of [7, L - 7]) worn(x, W / 2, 7, 9, 150);
    for (let i = 0; i < 60000; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(200,220,120,0.07)' : 'rgba(10,30,5,0.09)';
      g.fillRect(rand() * w, rand() * h, 1, 2 + rand() * 2);
    }
    for (const x of [1.5, L - 1.5]) {
      const r = g.createRadialGradient(X(W / 2), Y(x), 5, X(W / 2), Y(x), 70 * Z);
      r.addColorStop(0, 'rgba(120,96,50,0.35)');
      r.addColorStop(1, 'rgba(120,96,50,0)');
      g.fillStyle = r;
      g.fillRect(X(W / 2) - 80 * Z, Y(x) - 80 * Z, 160 * Z, 160 * Z);
    }
    g.strokeStyle = 'rgba(244,247,238,0.86)';
    g.fillStyle = 'rgba(244,247,238,0.86)';
    g.lineWidth = 2.7 * Z;
    const rect = (x0: number, y0: number, x1: number, y1: number) => g.strokeRect(X(y0), Y(x1), (y1 - y0) * PX, (x1 - x0) * PX);
    rect(0, 0, L, W);
    g.beginPath();
    g.moveTo(X(0), Y(L / 2));
    g.lineTo(X(W), Y(L / 2));
    g.stroke();
    g.beginPath();
    g.arc(X(W / 2), Y(L / 2), 7 * PX, 0, Math.PI * 2);
    g.stroke();
    const spots = [L / 2, 9, L - 9];
    for (const x of spots) {
      g.beginPath();
      g.arc(X(W / 2), Y(x), 4.5 * Z, 0, Math.PI * 2);
      g.fill();
    }
    const y0 = (W - PITCH.boxW) / 2;
    rect(0, y0, PITCH.boxDepth, W - y0);
    rect(L - PITCH.boxDepth, y0, L, W - y0);
    const s0 = (W - 15) / 2;
    rect(0, s0, 4.5, W - s0);
    rect(L - 4.5, s0, L, W - s0);
    // Halbkreise am Strafraum und Eckbögen
    for (const [x, from, to] of [[9, -0.93, 0.93], [L - 9, Math.PI - 0.93, Math.PI + 0.93]]) {
      g.beginPath();
      g.arc(X(W / 2), Y(x), 6.7 * PX, from - Math.PI / 2, to - Math.PI / 2);
      g.stroke();
    }
    for (const x of [0, L])
      for (const y of [0, W]) {
        const start = x ? (y ? Math.PI / 2 : 0) : y ? Math.PI : -Math.PI / 2;
        g.beginPath();
        g.arc(X(y), Y(x), PX, start, start + Math.PI / 2);
        g.stroke();
      }
  });
  t.anisotropy = 16;
  return { t, w: W + mX * 2, h: L + mZ * 2 };
}

function ballTexture() {
  const verts: THREE.Vector3[] = [];
  const pos = new THREE.IcosahedronGeometry(1).getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i).normalize();
    if (!verts.some((o) => o.distanceTo(v) < 0.01)) verts.push(v);
  }
  return canvasTexture(256, 128, (g) => {
    const img = g.createImageData(256, 128);
    const v = new THREE.Vector3();
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 256; x++) {
        v.setFromSphericalCoords(1, ((y + 0.5) / 128) * Math.PI, (x / 256) * Math.PI * 2);
        const d = verts.map((o) => v.angleTo(o)).sort((a, b) => a - b);
        const col = d[0] < 0.33 ? [20, 26, 48] : d[1] - d[0] < 0.05 ? [170, 178, 196] : [250, 252, 255];
        img.data.set([...col, 255], (y * 256 + x) * 4);
      }
    g.putImageData(img, 0, 0);
  });
}

const netTexture = () => {
  const t = canvasTexture(64, 64, (g) => {
    g.strokeStyle = '#fff';
    g.lineWidth = 5;
    g.strokeRect(0, 0, 64, 64);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

const glowTexture = () =>
  canvasTexture(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.15, 'rgba(215,232,255,0.55)');
    r.addColorStop(0.5, 'rgba(150,190,255,0.12)');
    r.addColorStop(1, 'rgba(150,190,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });

// ---------------- Szene ----------------

const CONFETTI = 220;
const TRAIL = 16;
const ORANGE = new THREE.Color('#ff7a1a');

const WHITE = new THREE.Color('#ffffff');
/** So lange wartet die Vorbereitung höchstens auf einen Schritt der Grafikkarte [ANNAHME] */
const WAIT_MS = 15000;
/** Seite kurz zeichnen lassen, damit die Ladeanzeige weiterläuft; im Hintergrund steht requestAnimationFrame still */
const breathe = () => new Promise<void>((ok) => {
  requestAnimationFrame(() => setTimeout(ok));
  setTimeout(ok, 200);
});

export class MatchScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.5, 400);
  private figures: Figure[] = [];
  private rings: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];
  private marker: THREE.Mesh;
  private ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private trail: THREE.InstancedMesh;
  private trailPos: THREE.Vector3[] = [];
  private confetti: THREE.InstancedMesh;
  private bits: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; life: number }[] = [];
  private sun: THREE.DirectionalLight;
  /** Teile, die der Kamera im Weg stehen: Seitentribüne oben, Rang hinter dem eigenen Tor */
  private nearSide = new THREE.Group();
  private behindCam = new THREE.Group();
  private crowd: THREE.InstancedMesh[] = [];
  /** Spieler, den ein Pass jetzt treffen würde */
  hint: number | null = null;
  private nets: { mesh: THREE.Mesh; base: Float32Array; end: number; hit: number; hx: number; hy: number }[] = [];
  private boards!: THREE.Texture;
  private screen!: { ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; key: string };
  private uniforms = { uTime: { value: 0 }, uJoy: { value: 0.12 } };
  private view: View = 'flyover';
  private camPos = new THREE.Vector3(0, 14, 48);
  private camLook = new THREE.Vector3();
  private shake = 0;
  private t = 0;
  private star = 5; // Spieler im Mittelpunkt des Jubels
  private goalEnd = 1;
  private joy = 0;
  private ratio: number;
  /** ?qualitaet=hoch: volle Grafik erzwingen (zum Testen) */
  private forced = new URLSearchParams(location.search).get('qualitaet') === 'hoch';
  private fixed = this.forced;
  private low = false;
  private air: Atmosphere;
  private halos: THREE.Sprite[] = [];
  private blobs!: THREE.InstancedMesh;
  private referee: Figure;
  private ref = { x: L / 2 - 8, y: W / 2 + 8, vx: 0, vy: 0 };
  private slow = 0;
  private frames = 0;
  private ro: ResizeObserver;
  private tmp = new THREE.Object3D();
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(
    private canvas: HTMLCanvasElement,
    private kits: [Kit, Kit],
    private names: [string, string],
    first: SoccerState,
    /** 0 Tag, 1 Abend, 2 Nacht; darf sich während der Partie ändern */
    public daylight = 2,
    quality: Quality = 'auto',
    /** true: Die Grafikstufe baut erst prepare() auf, mit Ladeanzeige */
    later = false,
  ) {
    seed(20261227);
    if (quality !== 'auto') this.fixed = true;
    const low = (this.low = quality === 'sparsam' && !this.forced);
    this.ratio = Math.min(low ? 1 : quality === 'hoch' ? 3 : 2, window.devicePixelRatio || 1);
    this.renderer = new THREE.WebGLRenderer({ canvas, // ab Stufe 1 glättet der eigene Puffer, auf dem Handy wäre die zweite Glättung verschenkt
      antialias: !low && !(loadLevel(low) && matchMedia('(pointer: coarse)').matches), powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.sun = new THREE.DirectionalLight('#ffffff', 3);
    this.air = new Atmosphere(this.scene, this.renderer, this.sun, low);
    this.sun.castShadow = !low;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -34;
    sc.right = 34;
    sc.top = 34;
    sc.bottom = -34;
    sc.far = 110;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun, this.sun.target);
    const rim = (this.rim = new THREE.DirectionalLight('#9fc0ff', 0.7));
    rim.position.set(20, 18, -30);
    this.scene.add(rim);

    const lights = this.scene.children.slice();
    this.buildPitch();
    this.buildGoals();
    this.buildStadium();
    this.scene.add(this.nearSide, this.behindCam);
    // alles Gebaute von LEVEL 0 in eine Gruppe: Die höheren Stufen blenden es aus
    this.classic.add(...this.scene.children.filter((o) => !lights.includes(o)));
    this.scene.add(this.classic);

    for (const p of first.players) {
      const f = new Figure(kits[p.team], p);
      this.figures.push(f);
      this.scene.add(f.root);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 0.74, 28).rotateX(-Math.PI / 2),
        glowing(new THREE.MeshBasicMaterial({ color: FOCUS, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }), 1, 0.7),
      );
      ring.position.y = 0.03;
      this.rings.push(ring);
      this.scene.add(ring);
    }
    const dark = kits.some((k) => new THREE.Color(k.shirt).getHSL({ h: 0, s: 0, l: 0 }).l < 0.12);
    const ref: Kit = { shirt: dark ? '#e4ff3a' : '#15171c', sleeve: dark ? '#15171c' : '#2a2e36', shorts: '#15171c', text: dark ? '#e4ff3a' : '#15171c', keeper: '#15171c', sponsor: '' };
    this.referee = new Figure(ref, { ...first.players[6], id: 23, name: undefined, shirt: undefined, gk: false });
    this.scene.add(this.referee.root);
    // weicher Kontaktschatten unter den Füßen, damit niemand schwebt
    const blob = canvasTexture(64, 64, (g) => {
      const s = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      s.addColorStop(0, 'rgba(0,0,0,0.75)');
      s.addColorStop(0.45, 'rgba(0,0,0,0.32)');
      s.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = s;
      g.fillRect(0, 0, 64, 64);
    });
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.25, 1.25).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.6 }), 24);
    this.blobs.frustumCulled = false;
    this.blobs.position.y = 0.02;
    this.scene.add(this.blobs);
    this.marker = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.42, 4).rotateX(Math.PI),
      glowing(new THREE.MeshBasicMaterial({ color: FOCUS, toneMapped: false }), 1, 0.7),
    );
    this.scene.add(this.marker);
    // Weißer Pfeil: Dort ist der Ball. Goldene Scheibe: Gleich verlierst du ihn
    this.carrier = new THREE.Mesh(
      new THREE.CircleGeometry(0.98, 36).rotateX(-Math.PI / 2),
      glowing(new THREE.MeshBasicMaterial({ color: FOCUS, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }), 1, 0.7),
    );
    this.carrier.renderOrder = 1;
    this.scene.add(this.carrier);
    this.pointer = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.62, 4).rotateX(Math.PI), glowing(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), 1, 0.7));
    this.scene.add(this.pointer);
    // Kleiner Pfeil am Ring: dorthin läuft und passt deine Figur
    this.aim = new THREE.Mesh(
      new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.42, 0), new THREE.Vector2(0.42, 0), new THREE.Vector2(0, 0.72)])).rotateX(-Math.PI / 2),
      glowing(new THREE.MeshBasicMaterial({ color: FOCUS, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), 1, 0.7),
    );
    this.scene.add(this.aim);

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.21, 24, 18), new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.45 }));
    this.ball.castShadow = true;
    this.scene.add(this.ball);

    this.trail = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.19, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
      TRAIL,
    );
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);

    this.confetti = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.2, 0.32),
      glowing(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false })),
      CONFETTI,
    );
    this.confetti.frustumCulled = false;
    this.confetti.visible = false;
    this.scene.add(this.confetti);

    if (low) this.thinCrowd();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.setScore([0, 0], '');
    window.addEventListener('keydown', this.onKey);
    if (!later) this.level = loadLevel(low);
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !/^[0-7]$/.test(e.key)) return;
    this.level = Number(e.key);
    saveLevel(this.level);
  };

  get angle(): Angle {
    return this.camera.aspect > 1 ? 'seite' : 'tor';
  }

  private resize() {
    const w = this.canvas.clientWidth || 390;
    const h = this.canvas.clientHeight || 844;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.world?.resize();
    const before = this.angle;
    this.camera.aspect = w / h;
    if (before !== this.angle) this.cut = true;
    this.camera.updateProjectionMatrix();
  }

  /** Rasen: Übersichtstextur mal feine Halmstruktur, damit er auch aus der Nähe echt wirkt */
  private grass(map: THREE.Texture, w: number, h: number) {
    const detail = canvasTexture(256, 256, (g) => {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 9000; i++) {
        const v = 70 + rand() * 130;
        g.strokeStyle = `rgba(${v},${v},${v * 0.8},0.5)`;
        const x = rand() * 256;
        const y = rand() * 256;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (rand() - 0.5) * 4, y - 3 - rand() * 5);
        g.stroke();
      }
    });
    detail.colorSpace = THREE.NoColorSpace;
    detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
    detail.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, envMapIntensity: 0.55 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.air.ground, { uDetail: { value: detail } });
      sh.fragmentShader = 'uniform sampler2D uDetail; uniform float uWet, uSnow; float gWet, gSnow, gH;\n' + sh.fragmentShader
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 duv = vMapUv * vec2(${w.toFixed(1)}, ${h.toFixed(1)});
          float d1 = texture2D(uDetail, duv * 0.42).r;
          float d2 = texture2D(uDetail, duv * 0.071 + 0.3).r;
          float d3 = texture2D(uDetail, duv * 0.019 + 0.7).r;
          gH = d1;
          float line = smoothstep(0.07, 0.24, diffuseColor.b);
          diffuseColor.rgb *= 0.34 + d1 * 0.86 + d2 * 0.42;
          // Pfützen sammeln sich in flachen Stellen, Schnee legt sich ungleichmäßig
          gWet = uWet * smoothstep(0.62 - uWet * 0.1, 0.42, d3 * 0.6 + d2 * 0.4);
          diffuseColor.rgb *= 1.0 - uWet * 0.3 - gWet * 0.08;
          gSnow = smoothstep(0.0, 0.3, uSnow * 1.25 - (d1 * 0.45 + d2 * 0.35 + d3 * 0.3));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.85, 0.93) * (0.82 + d1 * 0.3), gSnow * 0.88);
          // im Schnee werden die Linien freigeräumt und rot nachgezogen
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.09, 0.07), line * smoothstep(0.35, 0.7, uSnow) * 0.95);`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(mix(roughnessFactor, 0.62, uWet * 0.6), 0.5, gWet * 0.25);')
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          // Halme fangen das Licht: Neigung aus der Halmstruktur
          vec3 gx = dFdx(vViewPosition), gy = dFdy(vViewPosition);
          vec3 r1 = cross(gy, normal), r2 = cross(normal, gx);
          float det = dot(gx, r1);
          vec3 grad = sign(det) * (dFdx(gH) * r1 + dFdy(gH) * r2);
          normal = normalize(abs(det) * normal - grad * 0.045 * (1.0 - uWet * 0.75));`,
        );
    };
    return m;
  }

  private buildPitch() {
    const { t, w, h } = pitchTexture(this.low ? 16 : 28);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), this.grass(t, w, h));
    ground.receiveShadow = true;
    this.scene.add(ground);
    const around = new THREE.Mesh(new THREE.PlaneGeometry(300, 320).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#4a4f58' }));
    around.position.y = -0.05;
    this.scene.add(around);

    // LED-Banden: die erfundenen Sponsoren beider Teams und die Liga
    this.boards = canvasTexture(1024, 64, (g) => {
      g.fillStyle = '#0a1128';
      g.fillRect(0, 0, 1024, 64);
      g.textBaseline = 'middle';
      g.font = font(48, true);
      const names = [...new Set([this.kits[0].sponsor, this.kits[1].sponsor, 'Schlickburger', 'Zapfenschleck'].filter(Boolean))].slice(0, 3);
      const ads = [...names, 'Henry Magic League'];
      ads.forEach((name, i) => {
        g.fillStyle = ['#0a1128', '#f4f6fa', '#1d1147', '#ffc83d'][i];
        g.fillRect(i * 256, 0, 256, 64);
        const [ink, paper] = [['#ffffff', '#0a1128'], ['#0a1128', '#ffffff'], ['#7dffb0', '#1d1147'], ['#15171c', '#ffc83d']][i];
        paintParts(g, sponsor(name, 220, ink, paper), i * 256 + 128, name === 'Henry Magic League' ? 34 : 32, name === 'Henry Magic League' ? 1 : 0.85);
      });
    });
    this.boards.wrapS = THREE.RepeatWrapping;
    const led = (len: number) => {
      const m = new THREE.MeshBasicMaterial({ map: this.boards, toneMapped: false });
      const geo = new THREE.BoxGeometry(len, 1, 0.16);
      const uv = geo.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / 16));
      return new THREE.Mesh(geo, m);
    };
    for (const side of [-1, 1]) {
      const long = led(L + 1);
      long.position.set(side * (W / 2 + 0.35), 0.5, 0);
      long.rotation.y = -side * Math.PI / 2;
      this.scene.add(long);
      const len = (W - goalW) / 2 - 0.1;
      for (const half of [-1, 1]) {
        const end = led(len);
        end.position.set(half * (goalW / 2 + 0.1 + len / 2), 0.5, side * (L / 2 + 0.25));
        end.rotation.y = side > 0 ? Math.PI : 0;
        this.scene.add(end);
      }
    }
  }

  private buildGoals() {
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 });
    const bar = (len: number) => new THREE.CylinderGeometry(0.075, 0.075, len, 12);
    const net = netTexture();
    const netMat = (rx: number, ry: number, opacity: number) => {
      const t = net.clone();
      t.repeat.set(rx, ry);
      return new THREE.MeshBasicMaterial({ map: t, alphaMap: t, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
    };
    const D = 1.7;
    for (const side of [-1, 1]) {
      const g = new THREE.Group();
      g.position.z = side * (L / 2);
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(bar(goalH), white);
        post.position.set(sx * (goalW / 2 + 0.05), goalH / 2, 0);
        post.castShadow = true;
        g.add(post);
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(D, goalH), netMat(8, 11, 0.5));
        wall.rotation.y = Math.PI / 2;
        wall.position.set(sx * (goalW / 2 + 0.03), goalH / 2, (side * D) / 2);
        g.add(wall);
      }
      const top = new THREE.Mesh(bar(goalW + 0.25), white);
      top.rotation.z = Math.PI / 2;
      top.position.y = goalH;
      top.castShadow = true;
      g.add(top);
      const roof = new THREE.Mesh(new THREE.PlaneGeometry(goalW, D).rotateX(Math.PI / 2), netMat(30, 8, 0.5));
      roof.position.set(0, goalH, (side * D) / 2);
      g.add(roof);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(goalW, goalH, 24, 10), netMat(30, 11, 0.6));
      back.position.set(0, goalH / 2, side * D);
      g.add(back);
      const base = (back.geometry.getAttribute('position').array as Float32Array).slice();
      this.nets.push({ mesh: back, base, end: side, hit: 0, hx: 0, hy: 0 });
      // Fangnetz über der Bande: deshalb prallen hohe Bälle hier ab
      const safety = new THREE.Mesh(new THREE.PlaneGeometry(W + 1, 6), netMat(60, 10, 0.07));
      safety.position.set(0, goalH + 3.1, side * 0.3);
      g.add(safety);
      this.scene.add(g);
    }
  }

  private buildStadium() {
    const ROWS = 12;
    const RISE = 0.78;
    const DEPTH = 1.0;
    const step = new THREE.BoxGeometry(1, 1, 1);
    const concrete = new THREE.MeshLambertMaterial({ color: '#7d828c' });
    const people: { x: number; y: number; z: number; home: boolean }[] = [];
    const steps: THREE.Matrix4[] = [];
    const seats: { x: number; y: number; z: number; rot: number }[] = [];
    const sides = [
      { len: L + 22, off: W / 2 + 4, rot: 0, sx: 1 },
      { len: L + 22, off: W / 2 + 4, rot: 0, sx: -1 },
      { len: W + 16, off: L / 2 + 5.5, rot: 1, sx: 1 },
      { len: W + 16, off: L / 2 + 5.5, rot: 1, sx: -1 },
    ];
    for (const s of sides)
      for (let r = 0; r < ROWS; r++) {
        const h = 1 + r * RISE;
        const d = s.off + r * DEPTH;
        const m = new THREE.Matrix4();
        if (s.rot) m.makeScale(s.len + r * 1.6, h, DEPTH).setPosition(0, h / 2, s.sx * d);
        else m.makeScale(DEPTH, h, s.len + r * 1.6).setPosition(s.sx * d, h / 2, 0);
        steps.push(m);
        const n = Math.floor(s.len / 0.74);
        for (let i = 0; i < n; i++) {
          // Aufgänge frei lassen
          if (i % 26 < 2) continue;
          const a = (i - n / 2 + 0.5) * 0.74 + (rand() - 0.5) * 0.2;
          const x = s.rot ? a : s.sx * d;
          const z = s.rot ? s.sx * d : a;
          seats.push({ x: s.rot ? (i - n / 2 + 0.5) * 0.74 : s.sx * (d + 0.32), y: h, z: s.rot ? s.sx * (d + 0.32) : (i - n / 2 + 0.5) * 0.74, rot: s.rot });
          if (rand() < 0.09) continue;
          // Hinter dem eigenen Tor stehen deine Fans, gegenüber die der KI
          people.push({ x, y: h, z, home: rand() < clamp(0.5 + z / 40, 0.06, 0.94) });
        }
      }
    // mischen, damit beim Ausdünnen keine ganze Tribüne leer wird
    for (let i = people.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [people[i], people[j]] = [people[j], people[i]];
    }
    const stepMesh = new THREE.InstancedMesh(step, concrete, steps.length);
    steps.forEach((m, i) => stepMesh.setMatrixAt(i, m));
    this.scene.add(stepMesh);
    // Sitzschalen in den Farben des Heimteams, dazwischen graue Blöcke
    const seatMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.5, 0.09).translate(0, 0.3, 0), new THREE.MeshLambertMaterial(), seats.length);
    const seatCol = new THREE.Color();
    seats.forEach((p, i) => {
      this.tmp.position.set(p.x, p.y, p.z);
      this.tmp.rotation.set(0, p.rot ? 0 : Math.PI / 2, 0);
      this.tmp.scale.setScalar(1);
      this.tmp.updateMatrix();
      seatMesh.setMatrixAt(i, this.tmp.matrix);
      seatMesh.setColorAt(i, seatCol.set(Math.floor((p.x + p.z + 200) / 19) % 4 ? this.kits[0].shirt : '#9aa1ad').multiplyScalar(0.6));
    });
    this.scene.add(seatMesh);
    this.buildSidelines();

    // Publikum hüpft im Shader: kostet fast nichts, auch auf dem Handy
    const jump = (m: THREE.MeshLambertMaterial) => {
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, this.uniforms);
        sh.vertexShader = 'uniform float uTime; uniform float uJoy;\n' + sh.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float ph = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 43758.5);
          transformed.y += abs(sin(uTime * (4.0 + ph * 3.0) + ph * 6.28)) * uJoy * (0.5 + ph);`,
        );
      };
      return m;
    };
    // Oberkörper mit Schultern; Punktfarben: Hose dunkel, Haare dunkel, Rest nimmt die Farbe der Person an
    const paint = (g: THREE.BufferGeometry, tone: (y: number, z: number) => number) => {
      const p = g.getAttribute('position');
      const c: number[] = [];
      for (let i = 0; i < p.count; i++) c.push(...Array(3).fill(tone(p.getY(i), p.getZ(i))));
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      return g;
    };
    const torso = [[0.17, 0], [0.18, 0.2], [0.2, 0.22], [0.25, 0.52], [0.2, 0.63], [0.06, 0.69]].map(([x, y]) => new THREE.Vector2(x, y));
    const bodyGeo = paint(new THREE.LatheGeometry(torso, 7).scale(1, 1, 0.68), (y) => (y < 0.21 ? 0.22 : 0.8 + y * 0.35));
    const headGeo = paint(new THREE.SphereGeometry(0.118, 7, 6).scale(0.9, 1.15, 1).translate(0, 0.82, 0), (y, z) => (y > 0.87 || z < -0.05 ? 0.16 : 1));
    const body = new THREE.InstancedMesh(bodyGeo, jump(new THREE.MeshLambertMaterial({ vertexColors: true })), people.length);
    const heads = new THREE.InstancedMesh(headGeo, jump(new THREE.MeshLambertMaterial({ vertexColors: true })), people.length);
    const col = new THREE.Color();
    people.forEach((p, i) => {
      this.tmp.position.set(p.x, p.y, p.z);
      // Blick zum Spielfeld
      this.tmp.rotation.set(0, (Math.abs(p.x) > W / 2 + 3.5 ? -Math.sign(p.x) * (Math.PI / 2) : p.z > 0 ? Math.PI : 0) + (rand() - 0.5) * 0.7, 0);
      this.tmp.scale.set(1, 0.92 + rand() * 0.2, 1);
      this.tmp.updateMatrix();
      body.setMatrixAt(i, this.tmp.matrix);
      heads.setMatrixAt(i, this.tmp.matrix);
      const k = this.kits[p.home ? 0 : 1];
      const r = rand();
      body.setColorAt(i, col.set(r < 0.4 ? k.shirt : r < 0.55 ? k.sleeve : ['#39456f', '#d5dbe8', '#6a6f7d', '#1f2430', '#8a7a63', '#4d6b86', '#efe9dc'][i % 7]).multiplyScalar(0.85));
      heads.setColorAt(i, col.set(SKIN[i % SKIN.length]).multiplyScalar(0.8));
    });
    this.scene.add(body, heads);
    this.crowd = [body, heads];
    this.buildUpperTier(sides, ROWS);

    // Dach mit Lichtkante
    const roofMat = new THREE.MeshLambertMaterial({ color: '#c3c9d2', emissive: '#10141d' });
    const steel = new THREE.MeshLambertMaterial({ color: '#8e96a3' });
    const beams: THREE.Matrix4[] = [];
    const strip = new THREE.MeshBasicMaterial({ color: '#cfe4ff', toneMapped: false });
    for (const s of sides) {
      if (s.rot && s.sx > 0) continue; // hinter der Kamera offen
      const len = s.rot ? 2 * (W / 2 + 14) : s.len + 34;
      const roof = new THREE.Mesh(step, roofMat);
      const edge = new THREE.Mesh(step, strip);
      const d = s.off + 17;
      const group = !s.rot && s.sx > 0 ? this.nearSide : this.scene;
      if (s.rot) {
        roof.scale.set(len, 0.5, 14);
        roof.position.set(0, 25.4, s.sx * d);
        edge.scale.set(len, 0.22, 0.2);
        edge.position.set(0, 25.2, s.sx * (d - 7));
      } else {
        roof.scale.set(14, 0.5, len);
        roof.position.set(s.sx * d, 25.4, 0);
        edge.scale.set(0.2, 0.22, len);
        edge.position.set(s.sx * (d - 7), 25.2, 0);
      }
      group.add(roof, edge);
      // Stahlträger unter dem Dach
      if (group === this.scene)
        for (let a = -len / 2 + 3; a < len / 2; a += 6.5) {
          const m = new THREE.Matrix4();
          if (s.rot) m.makeScale(0.22, 0.9, 13.6).setPosition(a, 24.7, s.sx * d);
          else m.makeScale(13.6, 0.9, 0.22).setPosition(s.sx * d, 24.7, a);
          beams.push(m);
        }
    }
    const beamMesh = new THREE.InstancedMesh(step, steel, beams.length);
    beams.forEach((m, i) => beamMesh.setMatrixAt(i, m));
    this.scene.add(beamMesh);

    // Flutlichtmasten
    const glow = glowTexture();
    const lampTex = canvasTexture(128, 96, (g) => {
      g.fillStyle = '#26324f';
      g.fillRect(0, 0, 128, 96);
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 12; i++) {
        g.beginPath();
        g.arc(18 + (i % 4) * 31, 18 + Math.floor(i / 4) * 30, 12, 0, Math.PI * 2);
        g.fill();
      }
    });
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 36, 8), concrete);
        mast.position.set(sx * (W / 2 + 24), 18, sz * (L / 2 + 24));
        const lamp = new THREE.Mesh(new THREE.PlaneGeometry(10, 7), new THREE.MeshBasicMaterial({ map: lampTex, toneMapped: false, fog: false, side: THREE.DoubleSide }));
        lamp.position.set(sx * (W / 2 + 24), 37, sz * (L / 2 + 24));
        lamp.lookAt(0, 0, 0);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.85 }));
        halo.position.set(sx * (W / 2 + 23.5), 37, sz * (L / 2 + 23));
        halo.scale.setScalar(38);
        this.halos.push(halo);
        this.scene.add(mast, lamp, halo);
      }

    // Anzeigetafel über der Gegentribüne
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.screen = { ctx: c.getContext('2d')!, tex, key: '' };
    const board = new THREE.Mesh(new THREE.PlaneGeometry(22, 8.25), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }));
    board.position.set(0, 30.5, -(L / 2 + 15));
    this.scene.add(board);
  }

  /** Eckfahnen und Trainerbänke auf der Gegenseite */
  private buildSidelines() {
    const pole = new THREE.MeshStandardMaterial({ color: '#f4f4f0', roughness: 0.5 });
    const cloth = new THREE.MeshLambertMaterial({ color: '#ffd23d', side: THREE.DoubleSide });
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), pole);
        p.position.set((sx * W) / 2, 0.75, (sz * L) / 2);
        const f = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.32), cloth);
        f.position.set((sx * W) / 2 + 0.23, 1.32, (sz * L) / 2);
        p.castShadow = f.castShadow = true;
        this.scene.add(p, f);
      }
    const glass = new THREE.MeshStandardMaterial({ color: '#bcd6ea', transparent: true, opacity: 0.32, roughness: 0.08, side: THREE.DoubleSide });
    const seat = new THREE.MeshLambertMaterial({ color: '#23262e' });
    for (const sz of [-1, 1]) {
      const g = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 9, 12, 1, true, Math.PI, Math.PI * 0.55).rotateX(Math.PI / 2), glass);
      shell.position.y = 0.95;
      g.add(shell);
      for (let i = 0; i < 8; i++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1, 0.7), seat);
        c.position.set(-0.35, 0.5, (i - 3.5) * 1.05);
        const k = this.kits[sz > 0 ? 0 : 1];
        const man = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.5, 3, 8), new THREE.MeshLambertMaterial({ color: k.shirt }));
        man.position.set(-0.2, 1.25, (i - 3.5) * 1.05);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshLambertMaterial({ color: SKIN[(i * 2 + 1) % SKIN.length] }));
        head.position.set(-0.17, 1.8, (i - 3.5) * 1.05);
        g.add(c, man, head);
      }
      g.position.set(-(W / 2 + 2.2), 0.35, sz * 11);
      this.scene.add(g);
    }
  }

  /** Oberrang: schräge Fläche mit gemaltem Publikum, dazu wehende Fahnen */
  private buildUpperTier(sides: { len: number; off: number; rot: number; sx: number }[], rows: number) {
    const cols = [this.kits[0].shirt, this.kits[0].sleeve, this.kits[1].shirt, '#2b3a66', '#c9d2e6', '#7a2440'];
    const tex = canvasTexture(1024, 256, (g) => {
      g.fillStyle = '#3a404d';
      g.fillRect(0, 0, 1024, 256);
      for (let r = 0; r < 16; r++) {
        g.fillStyle = '#565d6b';
        g.fillRect(0, r * 16 + 13, 1024, 3);
        for (let x = 0; x < 1024; x += 9) {
          if (x % 256 < 14 || rand() < 0.08) continue;
          const j = rand() * 3;
          g.fillStyle = cols[Math.floor(rand() ** 1.5 * cols.length)];
          g.globalAlpha = 0.8;
          g.fillRect(x + j, r * 16 + 6, 7, 8);
          g.fillStyle = SKIN[Math.floor(rand() * SKIN.length)];
          g.fillRect(x + j + 1.8, r * 16 + 1, 3.6, 5);
          g.globalAlpha = 1;
        }
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    const face = new THREE.MeshLambertMaterial({ color: '#dfe3e9' });
    for (const s of sides) {
      const group = s.rot ? (s.sx > 0 ? this.behindCam : this.scene) : s.sx > 0 ? this.nearSide : this.scene;
      const t = tex.clone();
      const len = s.len + rows * 1.6 + 6;
      t.repeat.set(len / 40, 1);
      const w = 13.5;
      const tilt = 0.66;
      const pivot = new THREE.Group();
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(len, w), new THREE.MeshLambertMaterial({ map: t }));
      plane.rotation.x = -Math.PI / 2 + tilt;
      plane.position.set(0, 13 + (Math.sin(tilt) * w) / 2, -(Math.cos(tilt) * w) / 2);
      const front = new THREE.Mesh(new THREE.BoxGeometry(len, 1.7, 0.4), face);
      front.position.set(0, 12.4, 0.1);
      const led = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.1), new THREE.MeshBasicMaterial({ color: '#8fd8ff', toneMapped: false }));
      led.position.set(0, 13.2, 0.32);
      pivot.add(plane, front, led);
      const d = s.off + rows - 1.5;
      if (s.rot) {
        pivot.position.z = s.sx * d;
        pivot.rotation.y = s.sx > 0 ? Math.PI : 0;
      } else {
        pivot.position.x = s.sx * d;
        pivot.rotation.y = -s.sx * Math.PI / 2;
      }
      group.add(pivot);
    }
    // Fahnen in den Unterrängen
    const N = 46;
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float fp = instanceMatrix[3].x + instanceMatrix[3].z;
        transformed.z += sin(position.x * 2.6 - uTime * 6.0 + fp) * 0.28 * (position.x + 0.0);
        transformed.y += sin(uTime * 2.2 + fp) * 0.4;`);
    };
    const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 1.6, 8, 2).translate(1.3, 0, 0), mat, N);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const s = sides[[1, 3, 2, 0][i % 4]];
      const row = 2 + Math.floor(rand() * (rows - 4));
      const a = (rand() - 0.5) * (s.len - 8);
      const d = s.off + row;
      this.tmp.position.set(s.rot ? a : s.sx * d, 3.4 + row * 0.78, s.rot ? s.sx * d : a);
      this.tmp.rotation.set(0, s.rot ? 0 : Math.PI / 2, 0);
      this.tmp.scale.setScalar(1);
      this.tmp.updateMatrix();
      flags.setMatrixAt(i, this.tmp.matrix);
      const k = this.kits[rand() < clamp(0.5 + this.tmp.position.z / 40, 0.06, 0.94) ? 0 : 1];
      flags.setColorAt(i, c.set(i % 3 ? k.shirt : k.sleeve));
    }
    flags.frustumCulled = false;
    this.scene.add(flags);
  }

  setScore(score: [number, number], clock: string) {
    const key = score.join(':') + clock;
    if (key === this.screen.key) return;
    this.screen.key = key;
    const g = this.screen.ctx;
    g.fillStyle = '#050a1c';
    g.fillRect(0, 0, 512, 192);
    g.strokeStyle = '#3c5290';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 504, 184);
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.font = font(112);
    g.fillStyle = '#fff';
    g.fillText(`${score[0]} : ${score[1]}`, 256, 112);
    g.font = font(36);
    g.fillStyle = '#ffffff';
    g.fillText(this.names[0].slice(0, 10), 90, 38);
    g.fillStyle = '#ffffff';
    g.fillText(this.names[1], 430, 38);
    g.fillStyle = '#ffc83d';
    g.fillText(clock, 256, 38);
    this.screen.tex.needsUpdate = true;
  }

  setView(v: View) {
    this.view = v;
    if (v === 'play' || v === 'replay') this.confetti.visible = false;
    if (v === 'play' || v === 'replay') this.figures.forEach((f) => f.clear());
    this.cut = true;
  }
  private cut = true;

  /** Fortschritt der Wiederholung 0..1, steuert die Kamerafahrt */
  film = 0;
  drill: DrillView | null = null;
  /** Grafikstufe 0 (wie bisher) bis 7; Tasten 0 bis 7 schalten live um, siehe levels/world.ts */
  private stage = 0;
  private world: World | null = null;
  private classic = new THREE.Group();
  private rim!: THREE.DirectionalLight;
  /** nur für Aufnahmen: Zustand fortschreiben, ohne zu zeichnen */
  skip = false;
  get level() {
    return this.stage;
  }
  set level(n: number) {
    this.stage = clamp(Math.round(n), 0, MAX_LEVEL);
    if (this.stage && !this.world)
      this.world = new World({
        renderer: this.renderer, scene: this.scene, camera: this.camera, kits: this.kits, boards: this.boards, screen: this.screen.tex, low: this.low, budget: this.low ? [0.45, 0.6] : this.fixed ? [1.6, 1.6] : [1, 1.6],
        legacyLights: [this.sun, this.rim, this.air.hemi], sky: this.air.sky, ball: this.ball, figures: [...this.figures, this.referee], air: this.air,
      });
    this.classic.visible = !this.stage;
    this.world?.setLevel(this.stage);
    this.camera.far = this.stage ? 4000 : 400;
    this.camera.updateProjectionMatrix();
  }
  private cones: THREE.Mesh<THREE.ConeGeometry, THREE.MeshStandardMaterial>[] = [];
  private bull: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
  private arrow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private showDrill(d: DrillView) {
    const geo = this.cones[0]?.geometry ?? new THREE.ConeGeometry(0.24, 0.62, 14).translate(0, 0.31, 0);
    while (this.cones.length < d.cones.length) {
      const c = new THREE.Mesh(geo, lit(new THREE.MeshStandardMaterial({ roughness: 0.6 })));
      c.castShadow = true;
      this.cones.push(c);
      this.scene.add(c);
    }
    d.cones.forEach((c, i) => {
      this.cones[i].position.set(wx(c.y), 0, wz(c.x));
      this.cones[i].scale.setScalar(c.on ? 1.5 : 1);
      this.cones[i].material.color.set(c.on ? '#ffd23d' : '#ff6a1f');
      this.cones[i].material.emissive.set(c.on ? '#8a6200' : '#000000');
    });
    if (!this.bull) {
      this.bull = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.36, 32), glowing(new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false, transparent: true, side: THREE.DoubleSide })));
      this.bull.renderOrder = 9;
      this.arrow = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 9).rotateX(-Math.PI / 2).translate(0, 0, -5.2), glowing(new THREE.MeshBasicMaterial({ color: '#ffd23d', toneMapped: false, transparent: true, opacity: 0.75, depthWrite: false }), 1, 0.7));
      this.scene.add(this.bull, this.arrow);
    }
    this.bull.visible = !!d.target;
    if (d.target) {
      this.bull.position.set(wx(d.target.y), d.target.z, wz(L) + 0.06);
      this.bull.material.color.set(d.target.color);
    }
    this.arrow!.visible = !!d.aim;
    if (d.aim) {
      this.arrow!.position.set(wx(d.aim.y), 0.05, wz(d.aim.x));
      this.arrow!.rotation.y = Math.atan2(-d.aim.fy, d.aim.fx);
    }
  }
  /** Punkt auf der Torebene unter dem Finger */
  goalPoint(clientX: number, clientY: number): { y: number; z: number } {
    const r = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    const { origin: o, direction: v } = ray.ray;
    const k = (wz(L) - o.z) / v.z;
    return { y: o.x + v.x * k + W / 2, z: Math.max(0.1, o.y + v.y * k) };
  }
  dive(id: number, side: number) {
    this.figures[id].play('dive', 0.95, side * (Math.cos(this.figures[id].angle) < 0 ? -1 : 1));
  }

  /** Animationen auslösen. quiet = Wiederholung (ohne Konfetti und Wackeln) */
  event(e: SoccerEvent, s: SoccerState, quiet = false) {
    if (!quiet) this.world?.event(e, s, this.calm);
    if (e.type === 'kick') this.figures[e.by].play(e.kind === 'pass' ? 'pass' : 'kick', e.kind === 'pass' ? 0.42 : 0.55);
    else if (e.type === 'skill') this.figures[e.by].play('spin', 0.42);
    else if (e.type === 'tackle') this.figures[e.by].play('slide', 0.55);
    else if (e.type === 'post' && !quiet) this.shake = 0.35;
    else if (e.type === 'goal') {
      const end = s.ball.x > L / 2 ? -1 : 1;
      this.goalEnd = end;
      const net = this.nets.find((n) => n.end === end)!;
      net.hit = 1;
      net.hx = wx(s.ball.y);
      net.hy = s.ball.z - goalH / 2;
      this.world?.hitNet(end, net.hx, s.ball.z);
      if (quiet) return;
      const scorer = e.by !== null && s.players[e.by].team === e.team ? s.players[e.by] : s.players.find((p) => p.team === e.team && p.num === 9)!;
      this.star = scorer.id;
      for (const p of s.players) this.figures[p.id].play(p.team === e.team ? 'cheer' : 'sad', 6);
      this.joy = e.team === 0 ? 1 : 0.55;
      this.shake = 0.5;
      if (e.team === 0 && !this.calm) this.burst(wx(scorer.y), wz(scorer.x));
    }
  }

  private burst(x: number, z: number) {
    const cols = ['#21e6ff', '#ffc83d', '#ffffff', this.kits[0].shirt, this.kits[0].sleeve];
    const col = new THREE.Color();
    this.bits = Array.from({ length: CONFETTI }, (_, i) => {
      this.confetti.setColorAt(i, col.set(cols[i % cols.length]));
      const side = i % 2 ? 1 : -1;
      return {
        p: new THREE.Vector3(x + side * 5, 0.3, z + (rand() - 0.5) * 3),
        v: new THREE.Vector3(-side * rand() * 5, 8 + rand() * 8, (rand() - 0.5) * 7),
        r: new THREE.Euler(rand() * 6, rand() * 6, 0),
        life: 1,
      };
    });
    this.confetti.instanceColor!.needsUpdate = true;
    this.confetti.visible = true;
  }

  /** Ein Bild. dt = echte Zeit, simDt = Spielzeit (0 bei Pause, kleiner in der Zeitlupe) */
  render(prev: SoccerState, cur: SoccerState, alpha: number, dt: number, simDt: number) {
    this.t += dt;
    this.uniforms.uTime.value = this.t;
    this.joy = Math.max(0, this.joy - dt * 0.28);
    const b = cur.ball;
    const danger = clamp(1 - Math.min(L - b.x, b.x) / 16, 0, 1);
    this.uniforms.uJoy.value = this.calm ? 0 : 0.05 + danger * 0.1 + this.joy * 0.45;
    this.boards.offset.x = this.calm ? 0 : this.t * 0.05;

    cur.players.forEach((p, i) => {
      const f = this.figures[i];
      const q = prev.players[i];
      // nach dem Tor springen alle auf ihre Position: nicht dorthin gleiten
      const from = Math.hypot(p.x - q.x, p.y - q.y) > 2 ? p : q;
      const x = wx(lerp(from.y, p.y, alpha));
      const z = wz(lerp(from.x, p.x, alpha));
      const toCam = this.view === 'celebrate' && i === this.star;
      // Jubel gehört dem Schützen: wer ihm im Bild steht, wird kurz ausgeblendet
      const s = this.figures[this.star]?.root.position;
      f.root.visible = this.view === 'replay' ? Math.hypot(x - this.camPos.x, z - this.camPos.z) > 1.7 : this.view !== 'celebrate' || i === this.star || !s || Math.hypot(x - s.x, z - s.z) > 6.5;
      f.update(x, z, Math.hypot(p.vx, p.vy), toCam ? Math.atan2(this.camPos.x - x, this.camPos.z - z) : Math.atan2(p.fy, -p.fx), simDt);
      const ring = this.rings[i];
      ring.position.set(f.root.position.x, 0.03, f.root.position.z);
      const ctrl = p.id === cur.controlled && this.view === 'play';
      const mat = ring.material;
      const hint = this.hint === p.id;
      mat.opacity = ctrl ? 1 : 0.9;
      ring.scale.setScalar(ctrl ? 1.45 + Math.sin(this.t * 6) * 0.05 : 1);
      ring.visible = this.view === 'play' && (ctrl || hint);
      if (ctrl) this.marker.position.set(f.root.position.x, 2.75 + Math.sin(this.t * 5) * 0.1, f.root.position.z);
    });
    this.moveReferee(cur, simDt);
    if (this.drill) {
      this.showDrill(this.drill);
      this.referee.root.visible = false;
    }
    this.showCarrier(cur);
    const me = cur.players[cur.controlled];
    const at = this.figures[cur.controlled].root.position;
    this.aim.visible = !this.drill && this.view === 'play' && cur.phase !== 'over';
    this.aim.position.set(at.x + me.fy * 1.25, 0.04, at.z - me.fx * 1.25);
    this.aim.rotation.y = Math.atan2(-me.fy, me.fx);
    this.aim.material.opacity = this.pressing ? 1 : 0.8;
    this.marker.visible = !this.drill && this.view === 'play' && cur.phase !== 'over' && cur.ball.owner !== cur.controlled;
    this.marker.rotation.y = this.t * 2;
    if (!this.drill) this.keeperDives(cur);

    const jump = Math.hypot(prev.ball.x - b.x, prev.ball.y - b.y) > 3;
    const o = jump ? b : prev.ball;
    const bx = wx(lerp(o.y, b.y, alpha));
    const bz = wz(lerp(o.x, b.x, alpha));
    this.ball.position.set(bx, lerp(o.z, b.z, alpha) + 0.21, bz);
    const v = Math.hypot(b.vx, b.vy);
    if (v > 0.1 && simDt > 0) {
      const axis = new THREE.Vector3(-b.vx, 0, -b.vy).normalize();
      this.ball.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, (v * simDt) / 0.21));
    }
    this.updateTrail(v > 15 && b.owner === null && simDt > 0);
    this.updateNets(simDt);
    this.updateConfetti(dt);
    this.updateCamera(cur, dt);

    this.sun.target.position.set(this.camLook.x * 0.6, 0, this.camLook.z);
    this.air.update(this.daylight, cur.cond, this.t, this.camera.position, this.camLook, this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
    for (const h of this.halos) h.material.opacity = this.air.lamps * 0.9;
    // im Schnee wird mit dem orangen Ball gespielt
    this.ball.material.color.set('#ffffff').lerp(ORANGE, clamp(cur.cond.cover * 4 - 0.6, 0, 1));
    this.figures.forEach((f) => f.wet(cur.cond.wet));
    this.adapt(dt); // vor dem Zeichnen: Größe ändern löscht das Bild
    if (this.stage) this.world!.render({ dt, simDt, day: this.daylight, cur, t: this.t, joy: this.uniforms.uJoy.value, look: this.camLook, skip: this.skip, side: this.view === 'play' && this.camera.aspect >= 1 && !this.drill });
    else if (!this.skip) this.renderer.render(this.scene, this.camera);
  }

  /**
   * Alles vor dem Anpfiff vorbereiten: Welt bauen, sämtliche Grafikprogramme im Hintergrund übersetzen, ein volles Bild zeichnen.
   * Sonst entstehen sie erst, wenn etwas zum ersten Mal zu sehen ist, und das Spiel hängt mitten im Pass.
   */
  async prepare(s: SoccerState, step: (done: number) => void) {
    const r = this.renderer;
    step(0.15);
    await breathe();
    if (this.gone) return;
    this.level = loadLevel(this.low);
    const world = this.stage ? this.world : null;
    // Farben gleich anlegen: Mit ihnen braucht das Konfetti ein anderes Programm als ohne
    for (let i = 0; i < CONFETTI; i++) this.confetti.setColorAt(i, WHITE);
    step(0.35);
    await breathe();
    if (this.gone) return;
    world?.compilePasses();
    await this.compiled((k) => step(0.35 + k * 0.15));
    if (this.gone) return;
    this.skip = true;
    this.render(s, s, 1, 0, 0); // stellt alles auf, rechnet Himmel und Umgebungslicht
    this.skip = false;
    step(0.55);
    await breathe();
    if (this.gone) return;
    // das alte Stadion ist ab Stufe 1 ausgeblendet und braucht keine Programme
    if (world) this.scene.remove(this.classic);
    r.setRenderTarget(world?.target ?? null);
    r.compile(this.scene, this.camera);
    r.setRenderTarget(null);
    if (world) this.scene.add(this.classic);
    await this.compiled((k) => step(0.55 + k * 0.3));
    if (this.gone) return;
    // ein Bild mit allem, auch hinter der Kamera: lädt Netze und Texturen auf die Grafikkarte
    const culled: THREE.Object3D[] = [];
    this.scene.traverseVisible((o) => {
      if (!o.frustumCulled) return;
      culled.push(o);
      o.frustumCulled = false;
    });
    this.confetti.visible = true;
    this.render(s, s, 1, 0, 0);
    this.confetti.visible = false;
    for (const o of culled) o.frustumCulled = true;
    step(0.9);
    await this.drawn();
    step(1);
  }
  private gone = false;
  /** wartet, bis alle Programme fertig sind, ohne die Seite anzuhalten */
  private async compiled(step: (done: number) => void) {
    const end = performance.now() + WAIT_MS;
    while (!this.gone && performance.now() < end) {
      const all = (this.renderer.info.programs ?? []) as unknown as { isReady(): boolean }[];
      const ready = all.filter((p) => p.isReady()).length;
      step(all.length ? ready / all.length : 1);
      if (ready === all.length) return;
      await new Promise((ok) => setTimeout(ok, 30));
    }
  }
  /** wartet, bis die Grafikkarte das letzte Bild fertig hat */
  private async drawn() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return;
    gl.flush();
    const end = performance.now() + WAIT_MS;
    do await new Promise((ok) => setTimeout(ok, 16));
    while (!this.gone && performance.now() < end && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED);
    gl.deleteSync(sync);
  }

  private gpu = '';
  /** für die Messanzeige */
  stats() {
    const gl = this.renderer.getContext();
    if (!this.gpu) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      this.gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).slice(0, 60);
    }
    const share = this.stage ? this.world!.scale : 1;
    return { level: this.stage, w: Math.round(gl.drawingBufferWidth * share), h: Math.round(gl.drawingBufferHeight * share), share, gpu: this.gpu };
  }

  /** Schiedsrichter: läuft mit Abstand mit dem Ball mit. Nur Bild, ohne Einfluss auf das Spiel. */
  private moveReferee(s: SoccerState, dt: number) {
    const r = this.ref;
    const side = s.ball.y > W / 2 ? -1 : 1;
    const tx = clamp(s.ball.x - 6, 8, L - 8);
    const ty = clamp(s.ball.y + side * 9, 5, W - 5);
    const d = Math.hypot(tx - r.x, ty - r.y);
    const v = d < 1.2 ? 0 : Math.min(6.2, d * 0.9);
    const k = Math.min(1, dt * 3);
    r.vx += ((d ? (tx - r.x) / d : 0) * v - r.vx) * k;
    r.vy += ((d ? (ty - r.y) / d : 0) * v - r.vy) * k;
    r.x += r.vx * dt;
    r.y += r.vy * dt;
    this.referee.root.visible = this.view !== 'celebrate';
    const look = d > 2.5 ? Math.atan2(r.vy, -r.vx) : Math.atan2(s.ball.y - r.y, -(s.ball.x - r.x));
    this.referee.update(wx(r.y), wz(r.x), Math.hypot(r.vx, r.vy), look, dt);
    [...this.figures, this.referee].forEach((f, i) => {
      const p = f.root.position;
      this.tmp.position.set(p.x, 0, p.z);
      this.tmp.rotation.set(0, 0, 0);
      this.tmp.scale.setScalar(f.root.visible ? 1 : 0);
      this.tmp.updateMatrix();
      this.blobs.setMatrixAt(i, this.tmp.matrix);
    });
    const b = this.ball.position;
    this.tmp.position.set(b.x, 0, b.z);
    this.tmp.scale.setScalar(clamp(0.5 - b.y * 0.05, 0.15, 0.5));
    this.tmp.updateMatrix();
    this.blobs.setMatrixAt(23, this.tmp.matrix);
    this.blobs.instanceMatrix.needsUpdate = true;
  }

  /** Torwart hechtet, sobald ein harter Schuss gleich ankommt */
  private keeperDives(s: SoccerState) {
    const b = s.ball;
    if (b.owner !== null || Math.abs(b.vx) < 11 || s.phase === 'kickoff') return;
    for (const p of s.players) {
      if (!p.gk) continue;
      const time = (p.x - b.x) / b.vx;
      const hitsEnd = p.team === 0 ? b.vx < 0 : b.vx > 0;
      if (!hitsEnd || time < 0 || time > 0.3) continue;
      const dy = b.y + b.vy * time - p.y;
      if (Math.abs(dy) > 0.45 && Math.abs(dy) < 4) this.figures[p.id].play('dive', 0.95, Math.sign(dy) * (Math.cos(this.figures[p.id].angle) < 0 ? -1 : 1));
    }
  }

  private updateTrail(active: boolean) {
    if (active) this.trailPos.unshift(this.ball.position.clone());
    else this.trailPos.pop();
    this.trailPos.length = Math.min(this.trailPos.length, TRAIL);
    for (let i = 0; i < TRAIL; i++) {
      const p = this.trailPos[i];
      this.tmp.rotation.set(0, 0, 0);
      this.tmp.position.copy(p ?? this.ball.position);
      this.tmp.scale.setScalar(p ? 1 - i / TRAIL : 0);
      this.tmp.updateMatrix();
      this.trail.setMatrixAt(i, this.tmp.matrix);
    }
    this.trail.instanceMatrix.needsUpdate = true;
  }

  private updateNets(dt: number) {
    for (const n of this.nets) {
      if (n.hit <= 0) continue;
      n.hit = Math.max(0, n.hit - dt * 0.9);
      const pos = n.mesh.geometry.getAttribute('position');
      const amp = Math.sin(Math.min(1, (1 - n.hit) * 5) * Math.PI * 0.5) * n.hit * (0.85 + 0.3 * Math.sin(n.hit * 22));
      for (let i = 0; i < pos.count; i++) {
        const x = n.base[i * 3];
        const y = n.base[i * 3 + 1];
        const d2 = (x - n.hx) ** 2 + (y - n.hy) ** 2;
        pos.setZ(i, n.end * amp * 0.9 * Math.exp(-d2 / 1.4));
      }
      pos.needsUpdate = true;
    }
  }

  private updateConfetti(dt: number) {
    if (!this.confetti.visible) return;
    this.bits.forEach((b, i) => {
      b.v.y -= 9 * dt;
      b.v.multiplyScalar(1 - 1.1 * dt);
      b.p.addScaledVector(b.v, dt);
      b.r.x += dt * 7;
      b.r.y += dt * 5;
      if (b.p.y < 0.05) b.p.y = 0.05;
      this.tmp.position.copy(b.p);
      this.tmp.rotation.copy(b.r);
      this.tmp.scale.setScalar(1);
      this.tmp.updateMatrix();
      this.confetti.setMatrixAt(i, this.tmp.matrix);
    });
    this.confetti.instanceMatrix.needsUpdate = true;
  }

  private aim!: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  /** Der Mensch hält den Knopf und stellt den Gegner */
  pressing = false;
  private carrier!: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private pointer!: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  /** Ballführer kennzeichnen. Wird der Ball knapp, blinkt eine Scheibe unter deiner Figur. */
  private showCarrier(s: SoccerState) {
    const o = s.ball.owner;
    const on = o !== null && !this.drill && this.view === 'play' && s.phase !== 'over';
    // Deine eigene Figur trägt schon den goldenen Pfeil
    this.pointer.visible = on && o !== s.controlled;
    this.carrier.visible = false;
    if (!on) return;
    const at = this.figures[o].root.position;
    const team = s.players[o].team;
    const risk = team === 0 ? clamp(s.duel * 1.6, 0, 1) : 0;
    this.carrier.position.set(at.x, 0.025, at.z);
    this.carrier.visible = risk > 0.05;
    this.carrier.material.opacity = risk * 0.8 * (0.5 + 0.5 * Math.sin(this.t * 22));
    this.pointer.position.set(at.x, 2.85 + Math.sin(this.t * 5) * 0.1, at.z);
    this.pointer.rotation.y = this.t * 2;
  }

  /** Bildposition unter den Füßen eines Spielers (Anteile 0 bis 1), für das Namensschild */
  footOf(id: number): { x: number; y: number } {
    const v = this.figures[id].root.position.clone().project(this.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  /** nur für Aufnahmen: feste Kamera */
  still: number[] | null = null;
  private updateCamera(s: SoccerState, dt: number) {
    const portrait = this.camera.aspect < 1;
    const side = this.view === 'play' && !portrait;
    this.nearSide.visible = !side;
    this.behindCam.visible = this.view !== 'play' || side;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = portrait ? 56 : 40;
    let speed = 3.2;
    const b = this.ball.position;
    if (this.drill) {
      const { pos: p, look: l, fov: f } = this.drill;
      pos.set(wx(p[1]), p[2], wz(p[0]));
      look.set(wx(l[1]), l[2], wz(l[0]));
      fov = portrait ? f[0] : f[1];
      speed = 6;
      this.nearSide.visible = true;
      this.behindCam.visible = false;
    } else if (this.view === 'flyover') {
      const a = this.calm ? 0.5 : this.t * 0.11 + 0.5;
      pos.set(Math.sin(a) * 15, 7.5 + Math.sin(this.t * 0.2) * (this.calm ? 0 : 2), Math.cos(a) * 24);
      look.set(0, 5.5, 0);
      fov = portrait ? 74 : 50;
    } else if (this.view === 'celebrate') {
      const f = this.figures[this.star].root.position;
      const a = this.t * 0.35;
      pos.set(f.x + Math.sin(a) * 1.6 - f.x * 0.12, 1.7, f.z + (this.goalEnd < 0 ? -1 : 1) * 5.2);
      // nicht hinter die Torlinie in Bande oder Netz fahren
      if (Math.abs(pos.z) > L / 2 - 0.8) pos.set(f.x - Math.sign(f.x || 1) * 5.2, 1.7, f.z - Math.sign(f.z));
      look.set(f.x, 1.7, f.z);
      fov = portrait ? 56 : 40;
      speed = 8;
    } else if (this.view === 'replay') {
      // Kamerafahrt durchs Geschehen: seitlich hinter dem Ball los, tief zwischen den Spielern hindurch, am Tor herumschwenken
      const k = this.film * this.film * (3 - 2 * this.film);
      const a = lerp(-1.15, 1.1, k) * (this.star % 2 ? 1 : -1);
      const r = lerp(11, 6, k);
      pos.set(b.x + Math.sin(a) * r, lerp(4.6, 1.5, k), b.z - this.goalEnd * Math.cos(a) * r);
      pos.z = clamp(pos.z, -L / 2 + 1.5, L / 2 - 1.5);
      look.set(b.x, 1 + b.y * 0.5, b.z + this.goalEnd * lerp(3, 0, k));
      fov = portrait ? 66 : 46;
      speed = 7;
    } else {
      if (side) {
        // Seitentribüne: Angriff nach rechts, Kamera fährt mit und schaut leicht voraus
        // Beim Angriff liegt der Ball links der Mitte und höher im Bild: So bleibt der Raum vor ihm frei von den Knöpfen
        const lead = clamp(-s.ball.vx * 0.2, -3, 3) + (s.ball.lastTouch === 0 ? -4.5 : s.ball.lastTouch === 1 ? 2 : 0);
        const z = clamp(b.z + lead, -L / 2 + 5, L / 2 - 8);
        pos.set(b.x * 0.66 + 37, 16.5, z);
        look.set(b.x * 0.84 + 0.6, 0, z);
        fov = 28;
      } else {
        pos.set(b.x * 0.78, 16, Math.min(b.z + 17.5, L / 2 + 13));
        look.set(b.x * 0.86, 0, b.z - 4);
        look.z = Math.min(look.z, pos.z - 13);
        // vor dem gegnerischen Tor tiefer schauen: mehr Rasen, weniger Tribüne
        look.z = Math.max(look.z, -L / 2 + 7);
        pos.z = Math.max(pos.z, -L / 2 + 20);
        fov = 54;
      }
      speed = 4.2;
    }
    const k = this.cut || this.view === 'flyover' ? 1 : 1 - Math.exp(-dt * speed);
    this.cut = false;
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    if (this.shake > 0 && !this.calm) {
      this.shake = Math.max(0, this.shake - dt);
      this.camera.position.x += Math.sin(this.t * 71) * this.shake * 0.35;
      this.camera.position.y += Math.sin(this.t * 83) * this.shake * 0.35;
    }
    this.camera.lookAt(this.camLook);
    if (this.still) {
      this.camera.position.fromArray(this.still);
      this.camera.lookAt(this.still[3], this.still[4], this.still[5]);
      fov = this.still[6];
    }
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private thinCrowd() {
    this.crowd.forEach((m) => (m.count = Math.floor(m.count / 2)));
  }

  /** Läuft es ruckelig, erst Auflösung senken, dann Schatten abschalten */
  private adapt(dt: number) {
    if (this.stage) return this.pace(dt);
    if (this.fixed || ++this.frames < 20) return; // Start zählt nicht
    this.slow = this.slow * 0.96 + (dt > 1 / 40 ? 0.04 : 0);
    if (this.slow < 0.6) return;
    this.slow = 0;
    this.frames = 0;
    if (this.ratio > 1) {
      this.ratio = Math.max(1, this.ratio - 0.5);
      this.resize();
    } else if (!this.stage && this.crowd[0].count === this.crowd[0].instanceMatrix.count) {
      this.thinCrowd();
    } else if (!this.stage && this.sun.castShadow) this.sun.castShadow = false;
    else if (this.ratio > 0.7) {
      this.ratio = 0.7;
      this.resize();
    }
  }

  private avg = 1 / 60;
  private calmFor = 0;
  private since = 99;
  private limit = 1;
  /** Ab Stufe 1: Auflösung laufend so regeln, dass 60 Bilder je Sekunde gehalten werden, nach unten wie nach oben */
  /** wie oft hintereinander Sparen nicht gereicht hat */
  private heavy = 0;
  /** gemessene Bildzeit ohne Neustart nach jedem Sparen */
  private real = 1 / 60;
  private pace(dt: number) {
    if (dt <= 0 || ++this.frames < 30) return; // Start und Umbau zählen nicht
    this.avg += (Math.min(dt, 0.035) - this.avg) * 0.05;
    this.real += (Math.min(dt, 0.05) - this.real) * 0.04;
    this.since += dt;
    this.calmFor = this.avg < 0.0176 ? this.calmFor + dt : 0;
    if (this.avg > 0.0192) {
      // gerade erst erhöht und schon zu langsam: Das war die Grenze dieses Geräts
      if (this.since < 5) this.limit = Math.max(0.5, this.world!.scale * 0.93);
      // Fünfmal gespart (oder nichts mehr zu sparen) und trotzdem unter 36 Bildern: schlichtere Stufe, außer jemand hat sie selbst gewählt
      const spent = !this.world!.slower();
      this.heavy = this.real > 0.028 ? this.heavy + 1 : 0;
      if ((spent || this.heavy >= 5) && this.heavy && !this.fixed && !levelChosen()) {
        this.heavy = 0;
        this.real = 1 / 60;
        this.level = Math.max(0, this.stage - 2);
        saveAutoLevel(this.stage);
      }
      this.avg = 1 / 60;
      this.frames = this.calmFor = 0;
    } else if (this.calmFor > 5) {
      // nach einer ruhigen Minute darf es die alte Grenze noch einmal versuchen
      if (this.since > 60) this.limit = 1;
      if (this.world!.faster(this.limit)) this.frames = this.since = 0;
      this.calmFor = 0;
    }
  }

  dispose() {
    this.gone = true;
    window.removeEventListener('keydown', this.onKey);
    this.world?.dispose();
    this.ro.disconnect();
    this.figures.forEach((f) => f.dispose());
    this.referee.dispose();
    this.air.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        (mat as THREE.MeshBasicMaterial).map?.dispose();
        mat.dispose();
      }
    });
    this.renderer.dispose();
  }
}
