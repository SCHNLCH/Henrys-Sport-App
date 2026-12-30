import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tellApp } from '../embed';
import type { Jersey } from '../game/points';
import { PITCH } from '../game/soccer';
import { MAX_VALUE, nameOf, skillLabel, squadOf, playerById, valueOf, type Team } from '../game/team';
import { BEAT_WINDOW, createDrill, drillById, GATE, NO_DRILL_INPUT, PAR, parTime, reward, stepDrill, type Drill, type DrillId, type DrillInput } from '../game/training';
import { loadSettings } from '../storage';
import { MatchLoading } from './MatchLoading';
import { kitsFor } from './match/kits';
import type { DrillView, MatchScene } from './match/scene';
import { sfx, unlockSound, warmCrowd } from './sound';

interface Props {
  id: DrillId;
  team: Team;
  slot: number;
  jersey: Jersey;
  /** Sterne gutschreiben */
  onReward: (stars: number) => void;
  onClose: () => void;
}
const DT = 1 / 60;
const FOE: Jersey = { farben: { id: 'farben', slot: 'farben', label: 'Orange', value: 'Orange', colors: ['Orange', 'Schwarz'] } };
const GOAL = PITCH.L;

/** Was die Kamera in jeder Übung zeigt */
function viewOf(d: Drill): DrillView {
  const me = d.s.players[d.me];
  const none = { cones: [], target: null, aim: null };
  if (d.id === 'elfmeter' || d.id === 'parade')
    return {
      ...none,
      pos: d.id === 'elfmeter' ? [GOAL - 16.5, 27.5, 2.9] : [GOAL - 19.5, 28.6, 2.9],
      look: [GOAL, 27, 1.35],
      fov: d.id === 'elfmeter' ? [61, 26] : [52, 23],
      target: d.target && d.phase !== 'result' && !d.tapped ? { ...d.target, color: d.id === 'elfmeter' ? '#ffd23d' : '#ff3b52' } : null,
    };
  if (d.id === 'passen') return { ...none, pos: [7, 27, 17], look: [35, 27, 0], fov: [64, 38], aim: d.phase === 'aim' ? { x: me.x, y: me.y, fx: me.fx, fy: me.fy } : null };
  if (d.id === 'zirkel') {
    const next = d.marks.length;
    return { ...none, pos: [me.x - 10, 27 + (me.y - 27) * 0.7, 7.5], look: [me.x + 6, 27 + (me.y - 27) * 0.7, 0], fov: [58, 42], cones: d.gates.flatMap((g, i) => [-GATE, GATE].map((o) => ({ x: g.x, y: g.y + o, on: i === next }))) };
  }
  const front = d.s.players[0].x;
  return { ...none, pos: [front + 10, 34, 3.2], look: [front - 4, 27, 0.9], fov: [52, 34] };
}

/** Ein Übungsspiel im 3D-Stadion */
export function TrainingGame({ id, team, slot, jersey, onReward, onClose }: Props) {
  const info = drillById(id);
  const [loaded, setLoaded] = useState(0);
  const player = team.lineup[slot];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<MatchScene | null>(null);
  const staminaRef = useRef<HTMLSpanElement>(null);
  const beatRef = useRef<HTMLSpanElement>(null);
  const [squad] = useState(() => squadOf(team));
  const drill = useRef<Drill>(null!);
  drill.current ??= createDrill(id, squad, slot, Math.random);
  const input = useRef<DrillInput>({ ...NO_DRILL_INPUT });
  const [mode, setModeState] = useState<'loading' | 'intro' | 'play' | 'over' | 'error'>('loading');
  const modeRef = useRef(mode);
  const setMode = (m: typeof mode) => {
    modeRef.current = m;
    setModeState(m);
  };
  const [hud, setHud] = useState({ marks: [] as boolean[], note: '', time: 0, left: 0, called: '' });
  const [stars, setStars] = useState(0);
  const { kits } = useMemo(() => kitsFor(jersey, FOE), [jersey]);
  const rewardRef = useRef(onReward);
  rewardRef.current = onReward;

  useEffect(warmCrowd, []);
  useEffect(() => {
    tellApp(true);
    let raf = 0;
    let dead = false;
    let scene: MatchScene | null = null;
    const loop = (last: number, acc: number, hudT: number) => (now: number) => {
      if (scene?.level && now - last < 10.5) {
        raf = requestAnimationFrame(loop(last, acc, hudT));
        return;
      }
      const dt = Math.min(0.1, (now - last) / 1000);
      let prev = drill.current;
      if (modeRef.current === 'play') {
        acc += dt;
        while (acc >= DT && modeRef.current === 'play') {
          acc -= DT;
          prev = drill.current;
          const d = stepDrill(prev, input.current, DT, Math.random);
          input.current = { ...input.current, fire: false };
          drill.current = d;
          if (import.meta.env.DEV) (window as unknown as { __drill?: Drill }).__drill = d; // nur für Tests
          for (const e of d.events) {
            if (e.type === 'dive') scene!.dive(e.by, e.side);
            else if (e.type === 'beat') sfx.tick(true);
            else if (e.type === 'gate') (e.ok ? sfx.coin : sfx.error)();
            else {
              scene!.event(e, d.s, true);
              if (e.type === 'kick') sfx.kick(e.kind === 'shot');
              else if (e.type === 'post') sfx.post();
              else if (e.type === 'save') sfx.save();
              else if (e.type === 'goal') sfx.goal(e.team === 0);
            }
          }
          // neuer Versuch: alle stehen wieder an ihrem Platz
          if (prev.phase === 'result' && d.phase === 'aim' && id !== 'passen') scene!.setView('play');
          if (d.phase === 'over') {
            setStars(d.stars);
            rewardRef.current(d.stars);
            sfx.whistle();
            (d.stars ? sfx.win : sfx.lose)();
            setMode('over');
          }
        }
      }
      const d = drill.current;
      scene!.drill = viewOf(d);
      scene!.hint = id === 'passen' ? d.called : null;
      scene!.render(prev.s, d.s, 1, dt, modeRef.current === 'play' ? dt : 0);
      staminaRef.current?.style.setProperty('--stamina', String(d.s.stamina));
      beatRef.current?.style.setProperty('--beat', String(Math.max(0, d.beatT)));
      beatRef.current?.classList.toggle('now', Math.abs(d.beatT) < BEAT_WINDOW && !d.tapped);
      hudT -= dt;
      if (hudT <= 0) {
        hudT = 0.08;
        setHud({ marks: d.marks, note: d.note, time: d.t + d.penalty, left: Math.max(0, d.wait - d.pt), called: d.called >= 0 && id === 'passen' ? squad[d.called].name : '' });
      }
      raf = requestAnimationFrame(loop(now, acc, hudT));
    };
    void Promise.all([import('./match/scene'), import('./match/looks').then((m) => m.loadLooks()), document.fonts?.ready])
      .then(async ([{ MatchScene }]) => {
        if (dead || !canvasRef.current) return;
        const light = loadSettings().light;
        const made = (scene = new MatchScene(canvasRef.current, kits, ['', ''], drill.current.s, light === 'nacht' ? 2 : light === 'abend' ? 1 : 0.15, loadSettings().quality, true));
        made.drill = viewOf(drill.current);
        made.setView('play');
        await made.prepare(drill.current.s, setLoaded);
        if (dead) return;
        sceneRef.current = made;
        setMode('intro');
        raf = requestAnimationFrame(loop(performance.now(), 0, 0));
      })
      .catch((e) => {
        console.warn('Übung braucht 3D', e);
        if (!dead) setMode('error');
      });
    return () => {
      dead = true;
      tellApp(false);
      cancelAnimationFrame(raf);
      scene?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = () => {
    unlockSound();
    drill.current = createDrill(id, squadOf(team), slot, Math.random);
    input.current = { ...NO_DRILL_INPUT };
    sceneRef.current?.setView('play');
    sfx.whistle();
    setMode('play');
  };

  // Tastatur am Computer: Pfeile und Leertaste
  useEffect(() => {
    const keys = new Set<string>();
    const on = (e: KeyboardEvent, down: boolean) => {
      const k = e.key.toLowerCase();
      if (modeRef.current !== 'play') return;
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (k === ' ' && down && !e.repeat && id !== 'elfmeter' && id !== 'parade') input.current.fire = true;
      if (down) keys.add(k);
      else keys.delete(k);
      const v = (...n: string[]) => (n.some((x) => keys.has(x)) ? 1 : 0);
      if (id === 'passen' || id === 'zirkel') Object.assign(input.current, { mx: v('arrowup', 'w') - v('arrowdown', 's'), my: v('arrowright', 'd') - v('arrowleft', 'a'), sprint: !!v('shift') });
    };
    const down = (e: KeyboardEvent) => on(e, true);
    const up = (e: KeyboardEvent) => on(e, false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [id]);

  const touch = {
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      if (id === 'lauf') input.current.fire = true;
      else if (id === 'elfmeter' || id === 'parade') {
        e.currentTarget.setPointerCapture(e.pointerId);
        input.current.aim = sceneRef.current!.goalPoint(e.clientX, e.clientY);
        if (id === 'parade') input.current.fire = true;
      }
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (id === 'elfmeter' && input.current.aim) input.current.aim = sceneRef.current!.goalPoint(e.clientX, e.clientY);
    },
    onPointerUp: () => {
      if (id !== 'elfmeter' || !input.current.aim) return;
      input.current.fire = true;
      // Ziel erst nach dem Schuss-Bild vergessen
      window.setTimeout(() => (input.current.aim = null), 60);
    },
    onPointerCancel: () => (input.current.aim = null),
  };

  const count = info.rounds;
  const okCount = hud.marks.filter(Boolean).length;
  const gain = reward(id, stars);
  return createPortal(
    <div className="soccer drill">
      <canvas ref={canvasRef} className="pitch" aria-label="Trainingsplatz" />
      {mode === 'loading' && <MatchLoading title="Trainingsplatz wird aufgebaut" done={loaded} />}
      {mode === 'error' && (
        <div className="matchcard full">
          <h2 className="display">Kein 3D</h2>
          <p>Die Übungen brauchen 3D-Grafik. Dein Browser zeigt sie gerade nicht an.</p>
          <button className="btn primary big" onClick={onClose}>Zurück</button>
        </div>
      )}

      {mode === 'play' && (
        <>
          {(id === 'elfmeter' || id === 'parade' || id === 'lauf') && <div className="drilltouch" {...touch} role="button" aria-label={info.name} />}
          <div className="drillbar">
            {id === 'zirkel' ? (
              <><b className="display">{hud.time.toFixed(1)} s</b><span>Tor {Math.min(count, hud.marks.length + 1)} von {count}</span></>
            ) : id === 'lauf' ? (
              <><b className="display">{okCount}</b><span>im Takt, noch {count - hud.marks.length}</span></>
            ) : (
              <span className="marks" role="img" aria-label={`${okCount} von ${count} geschafft`}>{Array.from({ length: count }, (_, i) => <i key={i} className={hud.marks[i] === undefined ? '' : hud.marks[i] ? 'ok' : 'no'} />)}</span>
            )}
          </div>
          {id === 'passen' && hud.called && <p className="drillcall">Pass zu <b>{hud.called}</b>{hud.left < 3 && !hud.note ? `, noch ${Math.ceil(hud.left)}` : ''}</p>}
          {hud.note && <div key={hud.marks.length} className={`goalbanner note${hud.marks[hud.marks.length - 1] ? ' me' : ''}`} role="status">{hud.note}</div>}
          {id === 'lauf' && <span ref={beatRef} className="beat" aria-hidden="true"><i /></span>}
          {(id === 'passen' || id === 'zirkel') && (
            <div className="controls">
              <Stick staminaRef={id === 'zirkel' ? staminaRef : undefined} onMove={(mx, my, sprint) => Object.assign(input.current, { mx, my, sprint })} />
              {id === 'passen' && <div className="kickbtns"><button className="kick shot" onPointerDown={(e) => { e.preventDefault(); input.current.fire = true; }}>Pass</button></div>}
            </div>
          )}
          <button className="iconbtn pausebtn" onClick={onClose} aria-label="Training abbrechen">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </>
      )}

      {mode === 'intro' && (
        <div className="matchcard">
          <h2 className="display">{info.name}</h2>
          <p className="wintext">{info.team ? info.gain : `${nameOf(team, player)}: ${info.skills.map((s) => `${skillLabel(s, playerById(player)!.pos)} ${valueOf(team, player, s)}`).join(', ')}`}</p>
          <p>{info.how}</p>
          <button className="btn primary big" onClick={start}>Los geht’s</button>
          <button className="btn ghost big" onClick={onClose}>Zurück</button>
        </div>
      )}
      {mode === 'over' && (
        <div className="matchcard full">
          <div className="stars" role="img" aria-label={`${stars} von 3 Sternen`}>{[1, 2, 3].map((n) => <svg key={n} viewBox="0 0 24 24" className={n <= stars ? 'on' : ''}><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z" /></svg>)}</div>
          <h2 className="display">{['Noch mal!', 'Geht doch', 'Stark!', 'Weltklasse!'][stars]}</h2>
          <p>{id === 'zirkel' ? `${hud.time.toFixed(1)} Sekunden. Für drei Sterne brauchst du ${(parTime(drill.current) * PAR[0]).toFixed(1)}.` : `${okCount} von ${count} geschafft`}</p>
          <p className="wintext">
            {gain
              ? info.team
                ? `Alle elf Spieler: Tempo und Kondition plus ${gain}`
                : info.skills.map((s) => { const v = valueOf(team, player, s); return `${skillLabel(s, playerById(player)!.pos)} jetzt ${v}${v >= MAX_VALUE ? ' (voll)' : ''}`; }).join(', ')
              : 'Ohne Stern gibt es keine Verbesserung.'}
          </p>
          <button className="btn primary big" onClick={start}>Noch mal üben</button>
          <button className="btn ghost big" onClick={onClose}>Fertig</button>
        </div>
      )}
    </div>,
    document.body,
  );
}

export function Stick({ onMove, staminaRef }: { onMove: (mx: number, my: number, sprint: boolean) => void; staminaRef?: React.Ref<HTMLSpanElement> }) {
  const base = useRef<{ x: number; y: number } | null>(null);
  const [knob, setKnob] = useState<{ left: number; top: number; x: number; y: number; sprint: boolean } | null>(null);
  const move = (e: React.PointerEvent<HTMLDivElement>, down = false) => {
    if (down) {
      e.currentTarget.setPointerCapture(e.pointerId);
      base.current = { x: e.clientX, y: e.clientY };
    }
    if (!base.current) return;
    const R = 46;
    const [dx, dy] = [e.clientX - base.current.x, e.clientY - base.current.y];
    const d = Math.hypot(dx, dy);
    const k = d > R ? R / d : 1;
    const box = e.currentTarget.getBoundingClientRect();
    const sprint = d > R * 1.45;
    setKnob({ left: base.current.x - box.left, top: base.current.y - box.top, x: dx * k, y: dy * k, sprint });
    if (d < 6) onMove(0, 0, false);
    else onMove((-dy * k) / R, (dx * k) / R, sprint);
  };
  const up = () => {
    base.current = null;
    setKnob(null);
    onMove(0, 0, false);
  };
  return (
    <div className="stickzone" onPointerDown={(e) => move(e, true)} onPointerMove={(e) => move(e)} onPointerUp={up} onPointerCancel={up} aria-label="Joystick">
      <span style={knob ? { position: 'absolute', left: knob.left, top: knob.top, translate: '-50% -50%' } : undefined} className={`stickring${knob ? ' on' : ''}${knob?.sprint ? ' sprint' : ''}`}>
        {staminaRef && <span ref={staminaRef} className="stamina" aria-hidden="true" />}
        <span className="stickknob" style={knob ? { transform: `translate(${knob.x}px, ${knob.y}px)` } : undefined} />
      </span>
    </div>
  );
}
