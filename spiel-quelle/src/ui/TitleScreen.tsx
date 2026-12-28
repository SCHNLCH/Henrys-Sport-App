import { useEffect, useRef, useState } from 'react';
import { loadSettings } from '../storage';
import { createSoccer } from '../game/soccer';
import { kitsFor } from './match/kits';
import { sfx, unlockSound } from './sound';

/** Titelbild: Kamerafahrt durch das Stadion. Das erste Tippen schaltet auch den Ton frei. */
export function TitleScreen({ onStart }: { onStart: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let raf = 0;
    let dead = false;
    let dispose = () => {};
    void Promise.all([import('./match/scene'), import('./match/looks').then((m) => m.loadLooks())])
      .then(([{ MatchScene }]) => {
        if (dead || !canvasRef.current) return;
        const s = createSoccer();
        const scene = new MatchScene(canvasRef.current, kitsFor({}, {}).kits, ['Du', 'KI'], s, 2, loadSettings().quality);
        dispose = () => scene.dispose();
        let last = performance.now();
        const loop = (now: number) => {
          const dt = Math.min(0.1, (now - last) / 1000);
          last = now;
          scene.render(s, s, 1, dt, dt);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
        setReady(true);
      })
      .catch(() => {}); // ohne WebGL bleibt der Farbverlauf stehen
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      dispose();
    };
  }, []);

  const go = () => {
    if (leaving) return;
    unlockSound();
    sfx.deal();
    setLeaving(true);
    setTimeout(onStart, 420);
  };

  return (
    <div className={`title${leaving ? ' leaving' : ''}`} onClick={go}>
      <canvas ref={canvasRef} className={`titlescene${ready ? ' ready' : ''}`} aria-hidden="true" />
      <div className="titletext">
        <h1 className="logo display">
          <span>Fußball</span>
          <span className="logodeal">Deal</span>
        </h1>
        <p>Elf gegen elf. Fünf Tore zum Sieg.</p>
      </div>
      <button className="btn primary big titlebtn">Spielen</button>
    </div>
  );
}
