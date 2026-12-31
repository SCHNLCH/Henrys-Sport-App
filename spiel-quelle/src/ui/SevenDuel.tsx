import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { askFull, endWide, tellApp } from '../embed';
import type { Team } from '../game/handball';
import type { HandTeam } from '../game/handTeams';
import type { Jersey as Parts } from '../game/points';
import { AIM_S, createSeven, goalsOf, NO_SEVEN_INPUT, sevenView, stepSeven, THROWS, WIND_S, type Outcome, type Seven, type SevenInput, type Spot } from '../game/seven';
import { loadSettings } from '../storage';
import type { HandScene } from './hand/scene';
import { Jersey } from './Jersey';
import { kitsFor } from './match/kits';
import { MatchLoading } from './MatchLoading';
import { crowdLevel, sfx, startCrowd, stopCrowd, unlockSound, warmCrowd } from './sound';
import { SoundButton } from './SoundButton';

interface Props { teams: [HandTeam, HandTeam]; names: [string, string]; sound: boolean; onSound: () => void; onDone: () => void }
const DT = 1 / 60;
type Mode = 'loading' | 'intro' | 'play' | 'pause' | 'over' | 'error';
const parts = (t: HandTeam): Parts => ({ farben: { id: 'farben', slot: 'farben', label: t.name, value: t.name, colors: t.colors } });
const OUT: Record<Outcome, [string, string?]> = { goal: ['Tor!'], save: ['Gehalten!'], post: ['Pfosten!'], wide: ['Daneben!'], late: ['Zu spät!', 'Nur drei Sekunden Zeit'] };

/** Feld eines Daumens: ein Tor mit etwas Rand. Maße in Metern, siehe viewBox */
const VIEW = { w: 3.9, h: 2.6, base: 0.12 };
function spotOf(e: React.PointerEvent<HTMLElement>): Spot {
  const r = e.currentTarget.getBoundingClientRect();
  return { y: ((e.clientX - r.left) / r.width - 0.5) * VIEW.w, z: (1 - (e.clientY - r.top) / r.height) * VIEW.h - VIEW.base };
}

function Marks({ list }: { list: boolean[] }) {
  // Nach fünf Würfen zeigt die Reihe immer nur den letzten Durchgang dazu
  const from = Math.max(0, list.length - THROWS);
  return (
    <span className="marks" role="img" aria-label={`${list.filter(Boolean).length} Tore aus ${list.length} Würfen`}>
      {Array.from({ length: THROWS }, (_, i) => <i key={i} className={list[from + i] === undefined ? '' : list[from + i] ? 'ok' : 'no'} />)}
    </span>
  );
}

/** Siebenmeter-Duell: zwei Spieler, ein Handy, jeder ein Daumenfeld */
export function SevenDuel({ teams, names, sound, onSound, onDone }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const windRef = useRef<HTMLSpanElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const state = useRef<Seven>(null!);
  state.current ??= createSeven(0);
  const input = useRef<SevenInput>({ ...NO_SEVEN_INPUT });
  const finger = useRef<[number | null, number | null]>([null, null]);
  const modeRef = useRef<Mode>('loading');
  const [mode, setModeState] = useState<Mode>('loading');
  const [loaded, setLoaded] = useState(0);
  const [hud, setHud] = useState({ phase: 'ready' as Seven['phase'], turn: 0 as Team, marks: [[], []] as Seven['marks'] });
  const [call, setCall] = useState<{ text: string; sub?: string; cls: string; key: number } | null>(null);
  const [wins, setWins] = useState<[number, number]>([0, 0]);
  const { kits, changed } = useMemo(() => kitsFor(parts(teams[0]), parts(teams[1])), [teams]);
  const setMode = (m: Mode) => {
    modeRef.current = m;
    setModeState(m);
  };
  const show = (s: Seven) => setHud({ phase: s.phase, turn: s.turn, marks: s.marks });

  useEffect(() => {
    tellApp(true);
    if (sound) warmCrowd();
    let raf = 0;
    let dead = false;
    let scene: HandScene | null = null;
    let last = 0;
    let acc = 0;
    let t = 0;
    const hear = (s: Seven, now: number) => {
      const view = sevenView(s, t);
      const by = view.controlled;
      const keeper = (s.turn ? 0 : 1) * 7;
      for (const e of s.events) {
        if (e.type === 'whistle') sfx.whistle();
        else if (e.type === 'throw') {
          sfx.throwBall(true);
          scene!.event({ type: 'throw', by, style: 'stand' }, view);
        } else if (e.type === 'dive') {
          sfx.squeak();
          scene!.event(Math.abs(e.at.y) < 0.35 ? { type: 'raise', by: keeper } : { type: 'reach', by: keeper, side: Math.sign(e.at.y), high: e.at.z > 1 }, view);
        } else if (e.type === 'out') {
          const [text, sub] = OUT[e.out];
          setCall({ text, sub, cls: e.out === 'goal' ? (s.turn ? 'ai' : 'me') : 'note', key: now });
          if (e.out === 'goal') {
            sfx.goal(true);
            scene!.event({ type: 'goal', team: s.turn, by }, view);
          } else if (e.out === 'save') sfx.save();
          else if (e.out === 'post') {
            sfx.post();
            scene!.event({ type: 'post' }, view);
          } else sfx.error();
          if (navigator.vibrate) navigator.vibrate(e.out === 'goal' ? [60, 40, 100] : 60);
          crowdLevel(e.out === 'goal' || e.out === 'save' ? 1 : 0.4);
        } else {
          sfx.finalWhistle();
          sfx.win();
          setCall(null);
          setWins((w) => [w[0] + (s.winner === 0 ? 1 : 0), w[1] + (s.winner === 1 ? 1 : 0)]);
          setMode('over');
        }
      }
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 10.5) return; // 60 Bilder genügen
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (modeRef.current === 'play') {
        acc += dt;
        while (acc >= DT && modeRef.current === 'play') {
          acc -= DT;
          t += DT;
          const prev = state.current;
          const s = (state.current = stepSeven(prev, input.current, DT, Math.random));
          input.current = { aim: input.current.release ? null : input.current.aim, release: false, dive: null };
          if (import.meta.env.DEV) (window as unknown as { __seven?: Seven }).__seven = s; // nur für Tests
          if (s.events.length) hear(s, now);
          if (s.phase !== prev.phase) {
            show(s);
            // Jeder Wurf beginnt mit leeren Feldern, liegen gebliebene Finger zählen nicht
            if (s.phase === 'ready') {
              input.current = { ...NO_SEVEN_INPUT };
              finger.current = [null, null];
              crowdLevel(0.35);
            }
          }
        }
      }
      const s = state.current;
      scene!.setView(modeRef.current === 'intro' || modeRef.current === 'over' ? 'flyover' : 'play');
      const view = sevenView(s, t);
      scene!.render(view, view, 1, modeRef.current === 'pause' ? 0 : dt);
      windRef.current?.style.setProperty('--wind', String(Math.min(1, (s.wind ?? 0) / WIND_S)));
      clockRef.current?.style.setProperty('--left', String(s.phase === 'aim' ? Math.max(0, 1 - s.pt / AIM_S) : 0));
    };
    void Promise.all([import('./hand/scene'), import('./match/looks').then((m) => m.loadLooks()), document.fonts?.ready])
      .then(async ([{ HandScene }]) => {
        if (dead || !canvasRef.current) return;
        const first = sevenView(state.current, 0);
        const made = (scene = new HandScene(canvasRef.current, kits, [teams[0].short, teams[1].short], first, loadSettings().quality));
        made.duel = true;
        await made.prepare(first, setLoaded);
        if (dead) return;
        if (import.meta.env.DEV) Object.assign(window, { __sevenScene: made }); // nur für Tests
        setMode('intro');
        last = performance.now();
        raf = requestAnimationFrame(loop);
      })
      .catch((e) => {
        console.warn('Handball braucht 3D', e);
        if (!dead) setMode('error');
      });
    const hide = () => document.hidden && modeRef.current === 'play' && setMode('pause');
    document.addEventListener('visibilitychange', hide);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', hide);
      scene?.dispose();
      stopCrowd();
      tellApp(false);
      endWide();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Nach einer Pause muss der Werfer neu ansetzen
  useEffect(() => {
    input.current = { ...NO_SEVEN_INPUT };
    finger.current = [null, null];
    if (mode === 'pause' && state.current.wind !== null) state.current = { ...state.current, wind: null };
  }, [mode]);

  const pad = (who: Team) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const s = state.current;
      if (finger.current[who] !== null || (s.phase !== 'aim' && s.phase !== 'flight')) return;
      if (s.turn !== who) {
        input.current.dive = spotOf(e);
        return;
      }
      if (s.phase !== 'aim') return;
      finger.current[who] = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      input.current.aim = spotOf(e);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (finger.current[who] === e.pointerId) input.current.aim = spotOf(e);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      if (finger.current[who] !== e.pointerId) return;
      finger.current[who] = null;
      input.current.aim = spotOf(e);
      input.current.release = true;
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
      if (finger.current[who] !== e.pointerId) return;
      finger.current[who] = null;
      input.current.release = true;
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const start = () => {
    askFull();
    unlockSound();
    startCrowd();
    setMode('play');
  };
  const again = () => {
    // Revanche: Diesmal fängt der andere an
    state.current = createSeven(state.current.first ? 0 : 1);
    show(state.current);
    start();
  };

  const playing = mode === 'play' || mode === 'pause';
  const winner = state.current.winner;
  const live = hud.phase === 'aim' || hud.phase === 'flight';
  return createPortal(
    <div className="soccer hand seven">
      <canvas ref={canvasRef} className="pitch" aria-label="Siebenmeter" />
      {mode === 'loading' && <MatchLoading title="Halle wird aufgebaut" done={loaded} />}
      {mode === 'error' && (
        <div className="matchcard full">
          <h2 className="display">Kein 3D</h2>
          <p>Handball braucht 3D-Grafik. Dein Browser zeigt sie gerade nicht an.</p>
          <button className="btn primary big" onClick={onDone}>Zurück</button>
        </div>
      )}
      {playing && (
        <>
          <div className="scoreboard">
            <span className="sbname me">{names[0]}</span>
            <span className="sbscore two"><b key={`a${hud.marks[0].length}`}>{hud.marks[0].filter(Boolean).length}</b><b key={`b${hud.marks[1].length}`}>{hud.marks[1].filter(Boolean).length}</b></span>
            <span className="sbname ai">{names[1]}</span>
          </div>
          <button className="iconbtn pausebtn" onClick={() => setMode('pause')} aria-label="Pause">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
          </button>
          {hud.phase === 'ready' && <p className="serve display" role="status" key={hud.marks[0].length + hud.marks[1].length}>{names[hud.turn]} wirft<small>{names[hud.turn ? 0 : 1]} hält</small></p>}
          <div className="pads">
            {([0, 1] as const).map((who) => {
              const throws = hud.turn === who;
              return (
                <div key={who} className={`padbox ${who ? 'ai' : 'me'}${live ? ' live' : ''}`}>
                  <div className="padhead"><strong>{names[who]}</strong><Marks list={hud.marks[who]} /></div>
                  <div className="pad" role="application" aria-label={`Feld von ${names[who]}`} {...pad(who)}>
                    <svg viewBox={`${-VIEW.w / 2} ${VIEW.base - VIEW.h} ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="none" aria-hidden="true">
                      <path className="mesh" d="M-1.5-1.5H1.5M-1.5-1H1.5M-1.5-.5H1.5M-1 0V-2M-.5 0V-2M0 0V-2M.5 0V-2M1 0V-2" />
                      <path className="frame" d="M-1.5 .1V-2H1.5V.1" />
                    </svg>
                    {throws && <span ref={windRef} className="wind" aria-hidden="true" />}
                    {throws && <span ref={clockRef} className="padclock" aria-hidden="true" />}
                  </div>
                  <p>{throws ? 'Ziehen, loslassen' : 'In die Ecke tippen'}</p>
                </div>
              );
            })}
          </div>
        </>
      )}
      {call && mode === 'play' && (
        <div key={call.key} className={`goalbanner ${call.cls}`} onAnimationEnd={(e) => e.target === e.currentTarget && setCall(null)} role="status">
          {call.text}
          {call.sub && <small>{call.sub}</small>}
        </div>
      )}
      {mode === 'intro' && (
        <div className="matchcard">
          <h2 className="display">Siebenmeter</h2>
          <div className="versus">
            <div><Jersey plain colors={teams[0].colors} team="me" /><strong className="me">{names[0]}</strong></div>
            <span className="display">gegen</span>
            <div><Jersey plain colors={teams[1].colors} team="ai" /><strong className="ai">{names[1]}</strong></div>
          </div>
          <dl className="howto duo">
            <div><dt>Links spielt</dt><dd>{names[0]}</dd></div>
            <div><dt>Rechts spielt</dt><dd>{names[1]}</dd></div>
            <div><dt>Werfen</dt><dd>In die Ecke ziehen, loslassen</dd></div>
            <div><dt>Halten</dt><dd>In die Ecke tippen</dd></div>
          </dl>
          {changed && <p className="small">Die Farben sind zu ähnlich. {names[1]} spielt im Ausweichtrikot.</p>}
          <button className="btn primary big" onClick={start}>Los geht's</button>
          <button className="btn ghost" onClick={onDone}>Zurück</button>
        </div>
      )}
      {mode === 'pause' && (
        <div className="matchcard full">
          <h2 className="display">Pause</h2>
          <button className="btn primary big" onClick={() => { askFull(); setMode('play'); }}>Weiterspielen</button>
          <div className="pauserow"><span>Ton</span><SoundButton on={sound} onToggle={onSound} /></div>
          <button className="btn ghost" onClick={onDone}>Duell beenden</button>
        </div>
      )}
      {mode === 'over' && winner !== null && (
        <div className="matchcard">
          <h2 className="display wintext">{names[winner]} gewinnt!</h2>
          <p className="finalscore"><b className="me">{goalsOf(state.current, 0)}</b> : <b className="ai">{goalsOf(state.current, 1)}</b></p>
          {wins[0] + wins[1] > 1 && <p>Duelle heute: {names[0]} {wins[0]}, {names[1]} {wins[1]}</p>}
          <button className="btn primary big" onClick={again}>Revanche</button>
          <button className="btn ghost" onClick={onDone}>Fertig</button>
        </div>
      )}
    </div>,
    document.body,
  );
}
