// Handballhalle: Boden, Tore, Ränge, Banden, Licht. Alles aus Grundformen und selbst gezeichneten Texturen,
// keine fremden Modelle, keine Logos. Maße des Feldes nach Regel 1.
import { paintParts, sponsor } from '../trikot';
import * as THREE from 'three';
import { COURT } from '../../game/handball';
import { rand } from '../match/levels/rng';
import type { Kit } from '../match/kits';
import { SKIN } from '../match/kits';

const { L, W, goalW, goalH } = COURT;
/** Feld-Meter -> 3D: y nach rechts, x nach hinten (−Z) */
export const wx = (y: number) => y - W / 2;
export const wz = (x: number) => L / 2 - x;
export const REFLECT = 1; // Ebene für alles, was sich im Boden spiegelt

const font = (px: number, italic = true) => `${italic ? 'italic ' : ''}900 ${px}px 'Saira Condensed', 'Arial Narrow', sans-serif`;
export function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Rand der Halle um das Feld */
const EDGE = 3;

/** Holzboden mit Linien: Torraum 6 m, Freiwurf 9 m gestrichelt, 7 m, 4 m, Anwurfkreis (1:3 bis 1:9) */
function floorTexture(px: number) {
  const w = (W + EDGE * 2) * px;
  const h = (L + EDGE * 2) * px;
  return paint(w, h, (g) => {
    const X = (y: number) => (y + EDGE) * px;
    const Y = (x: number) => (L - x + EDGE) * px;
    // Parkett: schmale Stäbe längs, jeder mit eigenem Ton
    const plank = 0.11 * px;
    for (let i = 0; i * plank < w; i++) {
      let y = -rand() * px * 2;
      while (y < h) {
        const len = (1.1 + rand() * 1.4) * px;
        const v = rand();
        g.fillStyle = `hsl(${29 + v * 7}, ${46 + v * 9}%, ${55 + (rand() - 0.5) * 9}%)`;
        g.fillRect(i * plank, y, plank + 1, len);
        g.fillStyle = 'rgba(70,38,12,0.32)';
        g.fillRect(i * plank, y + len - 1, plank, 1);
        for (let k = 0; k < 3; k++) {
          g.fillStyle = `rgba(90,52,20,${0.05 + rand() * 0.07})`;
          g.fillRect(i * plank + rand() * plank, y, 1, len);
        }
        y += len;
      }
      g.fillStyle = 'rgba(70,38,12,0.24)';
      g.fillRect(i * plank, 0, 1, h);
    }
    const ring = (end: number, r: number) => {
      // Viertelkreise um die Pfosten, dazwischen drei Meter gerade
      const s = end ? 1 : -1;
      g.beginPath();
      const y0 = W / 2 - goalW / 2;
      const y1 = W / 2 + goalW / 2;
      if (s > 0) {
        g.arc(X(y0), Y(L), r * px, Math.PI, Math.PI / 2, true);
        g.arc(X(y1), Y(L), r * px, Math.PI / 2, 0, true);
      } else {
        g.arc(X(y0), Y(0), r * px, Math.PI, Math.PI * 1.5);
        g.arc(X(y1), Y(0), r * px, Math.PI * 1.5, Math.PI * 2);
      }
    };
    // Rand außerhalb des Feldes und Torräume farbig lackiert, das Holz schimmert durch
    g.fillStyle = 'rgba(16,46,92,0.9)';
    g.beginPath();
    g.rect(0, 0, w, h);
    g.rect(X(0), Y(L), W * px, L * px);
    g.fill('evenodd');
    for (const end of [0, 1]) {
      ring(end, COURT.area);
      g.closePath();
      g.fillStyle = 'rgba(16,64,128,0.88)';
      g.fill();
    }
    g.beginPath();
    g.arc(X(W / 2), Y(L / 2), COURT.center * px, 0, 7);
    g.fillStyle = 'rgba(16,64,128,0.88)';
    g.fill();

    g.strokeStyle = '#f7f8f4';
    g.lineWidth = Math.max(2, 0.06 * px);
    g.strokeRect(X(0), Y(L), W * px, L * px);
    const line = (y0: number, x0: number, y1: number, x1: number) => {
      g.beginPath();
      g.moveTo(X(y0), Y(x0));
      g.lineTo(X(y1), Y(x1));
      g.stroke();
    };
    line(0, L / 2, W, L / 2);
    g.beginPath();
    g.arc(X(W / 2), Y(L / 2), COURT.center * px, 0, 7);
    g.stroke();
    g.save();
    g.beginPath();
    g.rect(X(0), Y(L), W * px, L * px);
    g.clip();
    for (const end of [0, 1]) {
      ring(end, COURT.area);
      g.stroke();
      g.setLineDash([0.3 * px, 0.2 * px]);
      ring(end, COURT.free);
      g.stroke();
      g.setLineDash([]);
      const at = (d: number) => (end ? L - d : d);
      line(W / 2 - 0.5, at(COURT.seven), W / 2 + 0.5, at(COURT.seven));
      line(W / 2 - 0.1, at(4), W / 2 + 0.1, at(4));
    }
    g.restore();
    g.font = font(1.5 * px);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(247,248,244,0.88)';
    g.fillText('HANDBALL', X(W / 2), Y(L + 1.6));
    g.save();
    g.translate(X(W / 2), Y(-1.6));
    g.fillText('HANDBALL', 0, 0);
    g.restore();
  });
}

const net = (rx: number, ry: number, opacity: number) => {
  const t = paint(64, 64, (g) => {
    g.strokeStyle = '#fff';
    g.lineWidth = 6;
    g.strokeRect(0, 0, 64, 64);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return new THREE.MeshBasicMaterial({ map: t, alphaMap: t, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
};

export interface Net { mesh: THREE.Mesh; base: Float32Array; end: number; hit: number; x: number; y: number }
/** Tor: 3 mal 2 m, Pfosten 8 cm im Quadrat, zwei Farben im Wechsel (1:2) */
function goal(end: number, nets: Net[]) {
  const g = new THREE.Group();
  g.position.z = wz(end ? L : 0);
  const s = end ? -1 : 1;
  const stripes = (n: number) => {
    const t = paint(8, n * 8, (c) => {
      for (let i = 0; i < n; i++) {
        c.fillStyle = i % 2 ? '#f4f4f0' : '#c4161c';
        c.fillRect(0, i * 8, 8, 8);
      }
    });
    t.magFilter = THREE.NearestFilter;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 });
  };
  const bar = (len: number, n: number) => new THREE.Mesh(new THREE.BoxGeometry(0.08, len, 0.08), stripes(n));
  for (const x of [-1, 1]) {
    const p = bar(goalH + 0.08, 11);
    p.position.set(x * (goalW / 2 + 0.04), goalH / 2 + 0.04, 0);
    g.add(p);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(1, goalH), net(9, 18, 0.55));
    side.rotation.y = Math.PI / 2;
    side.position.set(x * (goalW / 2 + 0.02), goalH / 2, s * 0.5);
    g.add(side);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1), new THREE.MeshStandardMaterial({ color: '#8b9099', metalness: 0.6, roughness: 0.4 }));
    foot.position.set(x * (goalW / 2 + 0.04), 0.03, s * 0.5);
    g.add(foot);
  }
  const top = bar(goalW, 15);
  top.rotation.z = Math.PI / 2;
  top.position.y = goalH + 0.04;
  g.add(top);
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(goalW, 0.85).rotateX(Math.PI / 2), net(27, 8, 0.55));
  roof.position.set(0, goalH, s * 0.42);
  g.add(roof);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(goalW, goalH, 18, 12), net(27, 18, 0.65));
  back.position.set(0, goalH / 2, s * 0.95);
  g.add(back);
  g.traverse((o) => {
    o.layers.enable(REFLECT);
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) o.castShadow = true;
  });
  nets.push({ mesh: back, base: (back.geometry.getAttribute('position').array as Float32Array).slice(), end, hit: 0, x: 0, y: 0 });
  // Fangnetz hinter dem Tor
  const safety = new THREE.Mesh(new THREE.PlaneGeometry(W + 4, 7), net(90, 26, 0.09));
  safety.position.set(0, 4.4, s * 2.6);
  g.add(safety);
  return g;
}

export interface Hall {
  group: THREE.Group;
  floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  mirror: { tex: THREE.IUniform<THREE.Texture | null>; mat: THREE.IUniform<THREE.Matrix4>; on: THREE.IUniform<number> };
  nets: Net[];
  boards: THREE.Texture;
  joy: { uTime: THREE.IUniform<number>; uJoy: THREE.IUniform<number> };
  /** Teile, die der Kamera im Weg stehen */
  nearSide: THREE.Group;
  behind: THREE.Group;
  lamps: THREE.Mesh[];
  crowd: THREE.InstancedMesh[];
  drawScore: (score: [number, number], clock: string, names: [string, string]) => void;
}

export function buildHall(kits: [Kit, Kit], low: boolean): Hall {
  const group = new THREE.Group();
  const nearSide = new THREE.Group();
  const behind = new THREE.Group();
  group.add(nearSide, behind);
  const mirror: Hall['mirror'] = { tex: { value: null }, mat: { value: new THREE.Matrix4() }, on: { value: 0 } };

  // Boden: lackiertes Holz. Figuren, Tore und Banden spiegeln sich darin, unscharf und flach angesehen stärker
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTexture(low ? 28 : 56), roughness: 0.34, metalness: 0, envMapIntensity: 0.8 });
  floorMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tMirror: mirror.tex, uMirror: mirror.mat, uOn: mirror.on });
    sh.vertexShader = 'uniform mat4 uMirror; varying vec4 vMir;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMir = uMirror * modelMatrix * vec4(position, 1.0);');
    sh.fragmentShader = 'uniform sampler2D tMirror; uniform float uOn; varying vec4 vMir;\n' + sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `if (uOn > 0.5) {
        vec2 mu = vMir.xy / vMir.w; vec4 m = vec4(0.0);
        for (int i = 0; i < 9; i++) { vec2 o = vec2(float(i / 3) - 1.0, float(i - (i / 3) * 3) - 1.0); m += texture2D(tMirror, mu + o * vec2(0.003, 0.006)); }
        m /= 9.0;
        float fr = 0.035 + 0.55 * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
        outgoingLight = mix(outgoingLight, m.rgb / max(m.a, 0.001), clamp(m.a, 0.0, 1.0) * fr);
      }
      #include <opaque_fragment>`,
    );
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W + EDGE * 2, L + EDGE * 2).rotateX(-Math.PI / 2), floorMat);
  floor.receiveShadow = true;
  group.add(floor);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 110).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#1d2430', roughness: 0.85 }));
  ground.position.y = -0.03;
  group.add(ground);

  const nets: Net[] = [];
  group.add(goal(0, nets), goal(1, nets));

  // LED-Banden: hinten längs und hinter den Toren
  const boards = paint(2048, 96, (g) => {
    g.fillStyle = '#081022';
    g.fillRect(0, 0, 2048, 96);
    g.textBaseline = 'middle';
    g.font = font(74);
    // die erfundenen Sponsoren beider Teams und die Liga
    ([[kits[0].sponsor, '#ffc83d', '#081022'], ['Henry Magic League', '#ffffff', '#143a7a'], [kits[1].sponsor, '#7dffb0', '#10231c'], ['Fair Play', '#081022', '#5fd0ff']] as const).forEach(([name, ink, paper], i) => {
      g.fillStyle = paper;
      g.fillRect(i * 512, 0, 512, 96);
      if (name) paintParts(g, sponsor(name, 400, ink, paper), i * 512 + 256, 48, 0.8);
    });
  });
  boards.wrapS = THREE.RepeatWrapping;
  const led = (len: number, x: number, z: number, rot: number, to: THREE.Object3D = group) => {
    const geo = new THREE.PlaneGeometry(len, 0.8);
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 17);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: boards, color: '#d8d8d8' }));
    m.position.set(x, 0.42, z);
    m.rotation.y = rot;
    m.layers.enable(REFLECT);
    const box = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.9, 0.12), new THREE.MeshStandardMaterial({ color: '#12151c', roughness: 0.6 }));
    box.position.set(0, 0, -0.08);
    m.add(box);
    to.add(m);
  };
  const back = L / 2 + EDGE;
  led(L + 2, -(W / 2 + EDGE), 0, Math.PI / 2);
  led(L + 2, W / 2 + EDGE, 0, -Math.PI / 2, nearSide);
  led(W + 4, 0, -back, 0);
  led(W + 4, 0, back, Math.PI, behind);

  // Ränge und Publikum
  const seats: { x: number; y: number; z: number; rot: number; g: THREE.Group }[] = [];
  const ROWS = 11;
  const step = new THREE.MeshStandardMaterial({ color: '#3b4250', roughness: 0.9 });
  const sides = [
    { len: L + 14, off: W / 2 + EDGE + 1.2, side: -1, rot: Math.PI / 2, end: false, g: group },
    { len: L + 14, off: W / 2 + EDGE + 1.2, side: 1, rot: -Math.PI / 2, end: false, g: nearSide },
    { len: W + 8, off: back + 1.2, side: -1, rot: 0, end: true, g: group },
    { len: W + 8, off: back + 1.2, side: 1, rot: Math.PI, end: true, g: behind },
  ];
  for (const s of sides)
    for (let r = 0; r < ROWS; r++) {
      const h = 0.75 + r * 0.52;
      const d = s.off + r * 0.86;
      const m = new THREE.Mesh(new THREE.BoxGeometry(s.end ? s.len : 0.86, h, s.end ? 0.86 : s.len), step);
      m.position.set(s.end ? 0 : s.side * d, h / 2, s.end ? s.side * d : 0);
      m.receiveShadow = true;
      s.g.add(m);
      const n = Math.floor(s.len / 0.56);
      for (let i = 0; i < n; i++) {
        if (i % 24 < 2 || rand() < 0.07) continue;
        const a = (i - n / 2 + 0.5) * 0.56 + (rand() - 0.5) * 0.12;
        seats.push({ x: s.end ? a : s.side * d, y: h, z: s.end ? s.side * d : a, rot: s.rot, g: s.g });
      }
    }
  const joy = { uTime: { value: 0 }, uJoy: { value: 0.1 } };
  const person = (paintTone: (y: number, z: number) => number, geo: THREE.BufferGeometry) => {
    const p = geo.getAttribute('position');
    const c: number[] = [];
    for (let i = 0; i < p.count; i++) c.push(...Array(3).fill(paintTone(p.getY(i), p.getZ(i))));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    return geo;
  };
  const torso = [[0.15, 0], [0.17, 0.18], [0.18, 0.22], [0.225, 0.5], [0.17, 0.6], [0.055, 0.66]].map(([x, y]) => new THREE.Vector2(x, y));
  const bodyGeo = person((y) => (y < 0.2 ? 0.25 : 0.75 + y * 0.4), new THREE.LatheGeometry(torso, 8).scale(1, 1, 0.66));
  const armGeo = person(() => 0.95, new THREE.CapsuleGeometry(0.045, 0.34, 2, 5).translate(0, -0.2, 0));
  const headGeo = person((y, z) => (y > 0.84 || z < -0.05 ? 0.2 : 1), new THREE.SphereGeometry(0.108, 9, 7).scale(0.9, 1.18, 1).translate(0, 0.78, 0));
  const jump = (arm: number) => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, joy);
      sh.vertexShader = 'uniform float uTime, uJoy;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float ph = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 43758.5);
        ${arm ? `float lift = clamp(uJoy * 1.6 - ph * 0.5, 0.0, 1.0) * 2.6 + 0.25, wob = sin(uTime * 7.0 + ph * 20.0) * 0.25 * uJoy; float ca = cos(lift + wob), sa = sin(lift + wob);
        transformed = vec3(${arm.toFixed(1)} * (0.2 - transformed.y * sa), 0.53 + transformed.y * ca, transformed.z + 0.03);` : ''}
        transformed.y += abs(sin(uTime * (4.0 + ph * 3.0) + ph * 6.28)) * uJoy * (0.25 + ph * 0.4);`,
      );
    };
    return m;
  };
  const crowd: THREE.InstancedMesh[] = [];
  const o = new THREE.Object3D();
  const col = new THREE.Color();
  for (const g of new Set(seats.map((s) => s.g))) {
    const list = seats.filter((s) => s.g === g && (!low || rand() < 0.45));
    // gemischt: Zeigt ein langsames Handy weniger Leute, bleibt die Tribüne gleichmäßig besetzt
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    const parts: [THREE.BufferGeometry, number, boolean][] = [[bodyGeo, 0, true], [headGeo, 0, false], ...(low ? [] : ([[armGeo, 1, true], [armGeo, -1, true]] as [THREE.BufferGeometry, number, boolean][]))];
    const meshes = parts.map(([geo, arm]) => new THREE.InstancedMesh(geo, jump(arm), list.length));
    list.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, p.rot + (rand() - 0.5) * 0.5, 0);
      o.scale.setScalar(0.94 + rand() * 0.14);
      o.updateMatrix();
      const k = kits[p.z > 0 === rand() < 0.86 ? 0 : 1];
      const r = rand();
      const shirt = r < 0.44 ? k.shirt : r < 0.58 ? k.sleeve : ['#39456f', '#cfd5e2', '#6a6f7d', '#262c3a', '#8a7a63', '#4d6b86', '#e4ded2'][i % 7];
      const skin = SKIN[Math.floor(rand() * SKIN.length)];
      meshes.forEach((m, j) => {
        m.setMatrixAt(i, o.matrix);
        m.setColorAt(i, col.set(parts[j][2] ? shirt : skin));
      });
    });
    meshes.forEach((m) => {
      m.frustumCulled = false;
      g.add(m);
      crowd.push(m);
    });
  }

  // Wände, Decke mit Trägern und Lichtbändern
  const wall = new THREE.MeshStandardMaterial({ color: '#27303f', roughness: 0.95, side: THREE.BackSide });
  const room = new THREE.Mesh(new THREE.BoxGeometry(W + 32, 17, L + 32), wall);
  room.position.y = 8.4;
  group.add(room);
  const steel = new THREE.MeshStandardMaterial({ color: '#5c6675', roughness: 0.6, metalness: 0.3 });
  const lamps: THREE.Mesh[] = [];
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.3, 3.5) });
  for (let i = -3; i <= 3; i++) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W + 30, 0.5, 0.35), steel);
    beam.position.set(0, 14.6, i * 7.4);
    group.add(beam);
    for (const x of [-7.5, -2.5, 2.5, 7.5]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.5), glow);
      lamp.position.set(x, 14.1, i * 7.4);
      lamps.push(lamp);
      group.add(lamp);
    }
  }

  // Anzeigetafel an der Stirnwand und über der langen Seite
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 256;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  for (const [x, z, r] of [[0, -(L / 2 + 14.9), 0], [-(W / 2 + 14.9), 0, Math.PI / 2]] as const) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 4), new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(x, 11.6, z);
    m.rotation.y = r;
    group.add(m);
  }
  let key = '';
  const drawScore: Hall['drawScore'] = (score, clock, names) => {
    const k = score.join() + clock;
    if (k === key) return;
    key = k;
    const g = c.getContext('2d')!;
    g.fillStyle = '#060a14';
    g.fillRect(0, 0, 640, 256);
    g.strokeStyle = '#33415f';
    g.lineWidth = 8;
    g.strokeRect(4, 4, 632, 248);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.font = font(130, false);
    g.fillText(`${score[0]} : ${score[1]}`, 320, 168);
    g.font = font(48, false);
    g.fillText(names[0], 110, 50);
    g.fillText(names[1], 530, 50);
    g.fillStyle = '#ffc83d';
    g.fillText(clock, 320, 50);
    tex.needsUpdate = true;
  };

  // Zeitnehmertisch und Bänke auf der fernen Seite
  const dark = new THREE.MeshStandardMaterial({ color: '#1a1f2a', roughness: 0.7 });
  const table = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.75, 3.4), dark);
  table.position.set(-(W / 2 + 2.3), 0.38, 0);
  table.castShadow = true;
  group.add(table);
  for (const s of [-1, 1]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 7), dark);
    bench.position.set(-(W / 2 + 2.45), 0.21, s * 8);
    group.add(bench);
  }
  return { group, floor, mirror, nets, boards, joy, nearSide, behind, lamps, crowd, drawScore };
}

/** Umgebungslicht: ein heller Raum mit Lampenreihen. Daraus kommen Glanz auf Boden, Haut und Stoff */
export function hallLight(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const s = new THREE.Scene();
  const box = new THREE.Mesh(new THREE.BoxGeometry(30, 12, 50), new THREE.MeshBasicMaterial({ color: '#39404c', side: THREE.BackSide }));
  box.position.y = 5;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 50).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8a6238' }));
  floor.position.y = -0.9;
  s.add(box, floor);
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 16.5, 17.5) });
  for (let i = -2; i <= 2; i++)
    for (const x of [-8, 0, 8]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, 1), lamp);
      m.position.set(x, 10, i * 8);
      s.add(m);
    }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.02);
  pm.dispose();
  s.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return rt;
}
