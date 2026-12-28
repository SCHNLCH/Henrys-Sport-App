// Einfache 2D-Ansicht des Finales: Rückfall, wenn das Gerät kein WebGL kann.
import { PITCH, type SoccerState } from '../../game/soccer';
import { FOCUS, SKIN, type Kit } from './kits';

// ---------------- Zeichnen ----------------

export interface Cam { x: number; y: number }

export function draw2d(canvas: HTMLCanvasElement | null, s: SoccerState, kits: Kit[], cam: Cam, dt: number) {
  if (!canvas) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Kamera folgt dem Ball von hinten (Team 0 spielt "nach oben")
  const b = s.ball;
  const tx = Math.max(-9, Math.min(PITCH.L - 16, b.x - 12));
  const ty = PITCH.W / 2 + (b.y - PITCH.W / 2) * 0.55;
  const k = Math.min(1, dt * 3.5);
  cam.x += (tx - cam.x) * k;
  cam.y += (ty - cam.y) * k;
  const f = w * 1.2;
  const horizon = h * 0.11;
  const camH = 9.5;
  const NEAR = 1;
  const P = (x: number, y: number, z: number): [number, number, number] | null => {
    const d = x - cam.x;
    if (d < NEAR) return null;
    return [w / 2 + (f * (y - cam.y)) / d, horizon + (f * (camH - z)) / d, d];
  };
  const clipX = (x: number) => Math.max(x, cam.x + NEAR);

  // Himmel und Flutlicht
  const sky = g.createLinearGradient(0, 0, 0, horizon + 40);
  sky.addColorStop(0, '#0b1020');
  sky.addColorStop(1, '#1c2a4d');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  for (const lx of [0.12, 0.88]) {
    const glow = g.createRadialGradient(w * lx, horizon * 0.35, 2, w * lx, horizon * 0.35, w * 0.35);
    glow.addColorStop(0, 'rgba(255,255,255,0.55)');
    glow.addColorStop(0.08, 'rgba(200,225,255,0.25)');
    glow.addColorStop(1, 'rgba(200,225,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);
  }

  const quad = (pts: [number, number, number][], fill: string) => {
    const pp = pts.map(([x, y, z]) => P(x, y, z));
    if (pp.some((p) => !p)) return;
    g.beginPath();
    pp.forEach((p, i) => (i ? g.lineTo(p![0], p![1]) : g.moveTo(p![0], p![1])));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };

  // Tribüne hinter dem Feld
  quad([[PITCH.L + 9, -14, 0], [PITCH.L + 9, PITCH.W + 14, 0], [PITCH.L + 14, PITCH.W + 14, 10], [PITCH.L + 14, -14, 10]], '#141c33');
  // Rand und Rasen
  const x0 = clipX(-8);
  quad([[x0, -6, 0], [x0, PITCH.W + 6, 0], [PITCH.L + 9, PITCH.W + 6, 0], [PITCH.L + 9, -6, 0]], '#0f3b26');
  for (let x = 0; x < PITCH.L; x += 5) {
    const a = clipX(x);
    const c = x + 5;
    if (c <= a) continue;
    quad([[a, 0, 0], [a, PITCH.W, 0], [c, PITCH.W, 0], [c, 0, 0]], (x / 5) % 2 ? '#1f7a45' : '#238a4e');
  }

  // Linien
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineCap = 'round';
  const line = (pts: [number, number, number][], width = 1.6) => {
    g.beginPath();
    let pen = false;
    for (let i = 0; i < pts.length; i++) {
      const p = P(...pts[i]);
      if (!p) { pen = false; continue; }
      if (!pen) { g.moveTo(p[0], p[1]); pen = true; } else g.lineTo(p[0], p[1]);
    }
    g.lineWidth = width;
    g.stroke();
  };
  const seg = (a: [number, number, number], c: [number, number, number], n = 12) =>
    Array.from({ length: n + 1 }, (_, i) => [a[0] + ((c[0] - a[0]) * i) / n, a[1] + ((c[1] - a[1]) * i) / n, a[2] + ((c[2] - a[2]) * i) / n] as [number, number, number]);
  line([...seg([0, 0, 0], [PITCH.L, 0, 0], 30)]);
  line([...seg([0, PITCH.W, 0], [PITCH.L, PITCH.W, 0], 30)]);
  line(seg([0, 0, 0], [0, PITCH.W, 0]));
  line(seg([PITCH.L, 0, 0], [PITCH.L, PITCH.W, 0]));
  line(seg([PITCH.L / 2, 0, 0], [PITCH.L / 2, PITCH.W, 0]));
  line(Array.from({ length: 41 }, (_, i) => [PITCH.L / 2 + Math.cos((i / 40) * Math.PI * 2) * 5, PITCH.W / 2 + Math.sin((i / 40) * Math.PI * 2) * 5, 0] as [number, number, number]));
  for (const gx of [0, PITCH.L]) {
    const dx = gx === 0 ? PITCH.boxDepth : -PITCH.boxDepth;
    const y1 = PITCH.W / 2 - PITCH.boxW / 2;
    const y2 = PITCH.W / 2 + PITCH.boxW / 2;
    line([...seg([gx, y1, 0], [gx + dx, y1, 0], 6), ...seg([gx + dx, y1, 0], [gx + dx, y2, 0], 8), ...seg([gx + dx, y2, 0], [gx, y2, 0], 6)]);
  }

  // Banden mit Leuchtstreifen
  for (const [by, col] of [[-0.6, '#21e6ff'], [PITCH.W + 0.6, '#ff2d95']] as const) {
    for (let x = 0; x < PITCH.L + 6; x += 6) {
      const a = clipX(x - 3);
      const c = x + 3;
      if (c <= a) continue;
      quad([[a, by, 0], [c, by, 0], [c, by, 0.9], [a, by, 0.9]], '#0b1124');
      quad([[a, by, 0.55], [c, by, 0.55], [c, by, 0.7], [a, by, 0.7]], col);
    }
  }

  // Tore (hinten zuerst)
  const goals = [PITCH.L, 0].filter((gx) => gx - cam.x > NEAR);
  const drawGoal = (gx: number) => {
    const back = gx === 0 ? -1.6 : PITCH.L + 1.6;
    const yl = PITCH.W / 2 - PITCH.goalW / 2;
    const yr = PITCH.W / 2 + PITCH.goalW / 2;
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    for (let i = 0; i <= 8; i++) {
      const y = yl + ((yr - yl) * i) / 8;
      line([[back, y, 0], [back, y, PITCH.goalH * 0.8], [gx, y, PITCH.goalH]], 1);
    }
    for (let i = 0; i <= 4; i++) {
      const z = (PITCH.goalH * 0.8 * i) / 4;
      line([[back, yl, z], [back, yr, z]], 1);
    }
    g.strokeStyle = '#ffffff';
    line([[gx, yl, 0], [gx, yl, PITCH.goalH], [gx, yr, PITCH.goalH], [gx, yr, 0]], 4);
  };
  goals.forEach(drawGoal);

  // Spieler und Ball nach Tiefe sortieren
  type Item = { d: number; draw: () => void };
  const items: Item[] = [];
  const t = performance.now() / 1000;
  for (const p of s.players) {
    const base = P(p.x, p.y, 0);
    if (!base) continue;
    const kit = kits[p.team];
    const sc = f / base[2];
    items.push({
      d: base[2],
      draw: () => {
        const [sx, sy] = base;
        const run = Math.hypot(p.vx, p.vy) > 1 ? Math.sin(t * 12 + p.id) : 0;
        const ctrl = p.team === 0 && p.id === s.controlled;
        // Schatten, Ring nur unter der gesteuerten Figur
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.beginPath(); g.ellipse(sx, sy, 0.5 * sc, 0.16 * sc, 0, 0, Math.PI * 2); g.fill();
        if (ctrl) {
          g.strokeStyle = FOCUS;
          g.lineWidth = Math.max(2.5, 0.1 * sc);
          g.beginPath(); g.ellipse(sx, sy, 0.6 * sc, 0.2 * sc, 0, 0, Math.PI * 2); g.stroke();
        }
        const shirt = p.gk ? kit.keeper : kit.shirt;
        const sleeve = p.gk ? kit.keeper : kit.sleeve;
        const Z = (z: number) => sy - z * sc;
        // Beine
        g.fillStyle = '#e9eef8';
        g.fillRect(sx - 0.17 * sc + run * 0.06 * sc, Z(0.8), 0.12 * sc, 0.8 * sc);
        g.fillRect(sx + 0.05 * sc - run * 0.06 * sc, Z(0.8), 0.12 * sc, 0.8 * sc);
        // Hose
        g.fillStyle = p.gk ? '#222' : kit.shorts;
        g.fillRect(sx - 0.24 * sc, Z(1.0), 0.48 * sc, 0.28 * sc);
        // Ärmel
        g.fillStyle = sleeve;
        g.fillRect(sx - 0.38 * sc, Z(1.55) + run * 0.03 * sc, 0.14 * sc, 0.3 * sc);
        g.fillRect(sx + 0.24 * sc, Z(1.55) - run * 0.03 * sc, 0.14 * sc, 0.3 * sc);
        // Trikot mit Schattierung
        g.fillStyle = shirt;
        g.beginPath();
        g.moveTo(sx - 0.27 * sc, Z(1.58));
        g.lineTo(sx + 0.27 * sc, Z(1.58));
        g.lineTo(sx + 0.24 * sc, Z(0.98));
        g.lineTo(sx - 0.24 * sc, Z(0.98));
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.fillRect(sx + 0.05 * sc, Z(1.58), 0.22 * sc, 0.6 * sc);
        if (sc > 16) {
          g.fillStyle = p.gk ? '#111' : kit.text;
          g.font = `800 ${Math.round(0.3 * sc)}px Saira Condensed, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(String(p.num), sx, Z(1.28));
        }
        // Kopf
        g.fillStyle = SKIN[p.id % SKIN.length];
        g.beginPath(); g.arc(sx, Z(1.74), 0.15 * sc, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#2a1c12';
        g.beginPath(); g.arc(sx, Z(1.79), 0.15 * sc, Math.PI, 0); g.fill();
        if (ctrl) {
          const bob = Math.sin(t * 6) * 0.06 * sc;
          g.fillStyle = FOCUS;
          g.beginPath();
          g.moveTo(sx, Z(2.05) + bob);
          g.lineTo(sx - 0.16 * sc, Z(2.3) + bob);
          g.lineTo(sx + 0.16 * sc, Z(2.3) + bob);
          g.closePath();
          g.fill();
        }
      },
    });
  }
  const bb = P(b.x, b.y, 0);
  if (bb) {
    items.push({
      d: bb[2] - 0.7, // Ball vor den Beinen zeichnen
      draw: () => {
        const sc = f / bb[2];
        const r = Math.max(3, 0.2 * sc);
        g.fillStyle = 'rgba(0,0,0,0.4)';
        g.beginPath(); g.ellipse(bb[0], bb[1], r, r * 0.35, 0, 0, Math.PI * 2); g.fill();
        const top = P(b.x, b.y, b.z + 0.2)!;
        const grad = g.createRadialGradient(top[0] - r * 0.35, top[1] - r * 0.35, r * 0.1, top[0], top[1], r);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(1, '#b9c2d6');
        g.fillStyle = grad;
        g.beginPath(); g.arc(top[0], top[1], r, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#111';
        const spin = (b.x + b.y) * 2;
        g.beginPath(); g.arc(top[0] + Math.cos(spin) * r * 0.35, top[1] + Math.sin(spin) * r * 0.35, r * 0.3, 0, Math.PI * 2); g.fill();
      },
    });
  }
  items.sort((a, c) => c.d - a.d).forEach((i) => i.draw());
}
