import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { askFull, endWide, playWide, tellApp } from '../embed';
import {
  clockOf, COURT, createHand, goalDist, handPassTarget, handWinner, HOLD_S, JUMP_S, MAX_STEPS, NO_HAND_INPUT, PASSIVE_PASSES, ROLE_NAME, stepHand, stepsOf, SWEET,
  type Fault, type HandInput, type HandState, type HEvent,
} from '../game/handball';
import type { HandTeam } from '../game/handTeams';
import type { Jersey as Parts } from '../game/points';
import { loadSettings } from '../storage';
import type { HandScene } from './hand/scene';
import { Jersey } from './Jersey';
import { kitsFor } from './match/kits';
import { MatchLoading } from './MatchLoading';
import { crowdLevel, sfx, startCrowd, stopCrowd, unlockSound, warmCrowd } from './sound';
import { SoundButton } from './SoundButton';
import { Stick } from './TrainingGame';

interface Props {
  mine: HandTeam;
  foe: HandTeam;
  skill: number;
  sound: boolean;
  onSound: () => void;
  onDone: (score: [number, number], quit: boolean) => void;
}
const DT = 1 / 60;
/** kürzer gedrückt = getippt */
const TAP_MS = 220;
type Mode = 'loading' | 'intro' | 'play' | 'pause' | 'over' | 'error';
interface Call { text: string; sub?: string; cls: string; key: number }
const parts = (t: HandTeam): Parts => ({ farben: { id: 'farben', slot: 'farben', label: t.name, value: t.name, colors: t.colors } });

/** Was der Schiedsrichter anzeigt, kurz erklärt */
const CALLS: Record<Fault, (mine: boolean) => [string, string?]> = {
  schritt: (mine) => ['Schritte!', mine ? 'Der Gegner hat mehr als drei gemacht' : 'Nur drei Schritte mit Ball'],
  drei: (mine) => ['Drei Sekunden!', mine ? 'Der Gegner hielt zu lange' : 'Länger darfst du nicht halten'],
  kreis: (mine) => ['Torraum!', mine ? 'Der Gegner landete mit Ball darin' : 'Wirf, bevor du landest'],
  passiv: () => ['Zeitspiel!', 'Ballwechsel, zu lange nicht geworfen'],
  arm: (mine) => ['Arm oben!', mine ? `Noch ${PASSIVE_PASSES} Pässe, dann musst du werfen` : 'Der Gegner muss bald werfen'],
  stuermer: (mine) => ['Stürmerfoul!', mine ? 'Gut gestanden' : 'In den Abwehrspieler gelaufen'],
  einwurf: () => ['Einwurf'],
  abwurf: () => ['Abwurf'],
  frei: () => ['Freiwurf'],
  sieben: (mine) => ['Siebenmeter!', mine ? 'Stick in die Ecke, dann werfen' : 'Halte den Stick in die Ecke'],
  gelb: () => ['Gelbe Karte'],
  zwei: (mine) => ['Zwei Minuten!', mine ? 'Du bist einer weniger' : 'Der Gegner ist einer weniger'],
  rot: () => ['Rote Karte!', 'Dritte Zeitstrafe'],
  halbzeit: () => ['Halbzeit'],
};

/** Handball 7 gegen 7 in der 3D-Halle */
export function HandballMatch({ mine, foe, skill, sound, onSound, onDone }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tagRef = useRef<HTMLSpanElement>(null);
  const staminaRef = useRef<HTMLSpanElement>(null);
  const chargeRef = useRef<HTMLSpanElement>(null);
  const sceneRef = useRef<HandScene | null>(null);
  const state = useRef<HandState>(null!);
  state.current ??= createHand(skill);
  const stick = useRef({ up: 0, right: 0, sprint: false });
  const taps = useRef<Partial<HandInput>>({});
  const big = useRef<number | null>(null);
  const modeRef = useRef<Mode>('loading');
  const [mode, setModeState] = useState<Mode>('loading');
  const [loaded, setLoaded] = useState(0);
  const [turnHint, setTurnHint] = useState(false);
  const [call, setCall] = useState<Call | null>(null);
  const [hud, setHud] = useState({ score: [0, 0] as [number, number], clock: '00:00', ours: true, has: true, near: false, away: false, seven: 0, out: [[], []] as number[][], steps: -1, role: '', armed: 0 });
  const { kits, changed } = useMemo(() => kitsFor(parts(mine), parts(foe)), [mine, foe]);
  const setMode = (m: Mode) => {
    modeRef.current = m;
    setModeState(m);
  };

  useEffect(() => {
    tellApp(true);
    if (sound) warmCrowd();
    return () => {
      tellApp(false);
      endWide();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let raf = 0;
    let dead = false;
    let scene: HandScene | null = null;
    let last = 0;
    let acc = 0;
    let hudT = 0;
    let prev = state.current;

    const hear = (e: HEvent, s: HandState, now: number) => {
      scene!.event(e, s);
      if (e.type === 'throw') sfx.throwBall(e.style !== 'pass');
      else if (e.type === 'catch') sfx.catchBall();
      else if (e.type === 'bounce') sfx.dribble(e.v);
      else if (e.type === 'jump' || e.type === 'feint') sfx.squeak();
      else if (e.type === 'whistle') sfx.whistle();
      else if (e.type === 'post') {
        sfx.post();
        setCall({ text: 'Pfosten!', cls: 'note', key: now });
      } else if (e.type === 'save') {
        sfx.save();
        setCall({ text: 'Gehalten!', cls: 'note', key: now });
      } else if (e.type === 'block') {
        sfx.catchBall();
        setCall({ text: 'Block!', cls: 'note', key: now });
      } else if (e.type === 'steal') {
        sfx.catchBall();
        setCall({ text: s.players[e.by].team === 0 ? 'Ball geholt!' : 'Ball verloren', cls: 'note', key: now });
      } else if (e.type === 'goal') {
        const p = s.players[e.by];
        setCall({ text: 'Tor!', sub: p.team === e.team ? `${ROLE_NAME[p.role]}, Nummer ${p.shirt}` : undefined, cls: e.team === 0 ? 'me' : 'ai', key: now });
        sfx.goal(e.team === 0);
        if (navigator.vibrate) navigator.vibrate(e.team === 0 ? [60, 40, 100] : 60);
      } else if (e.type === 'call') {
        const [text, sub] = CALLS[e.key](e.team === 0);
        setCall({ text, sub, cls: 'note rule', key: now + Math.random() });
      }
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      // 60 Bilder genügen, auch auf 120-Hz-Schirmen
      if (now - last < 10.5) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const m = modeRef.current;
      const side = scene!.angle === 'seite';
      const dir = side ? { mx: stick.current.right, my: -stick.current.up } : { mx: stick.current.up, my: stick.current.right };
      if (m === 'play') {
        acc += dt;
        while (acc >= DT) {
          acc -= DT;
          prev = state.current;
          const s = stepHand(prev, { ...NO_HAND_INPUT, ...dir, sprint: stick.current.sprint || big.current !== null, ...taps.current }, DT, Math.random);
          taps.current = {};
          state.current = s;
          if (import.meta.env.DEV) (window as unknown as { __hand?: HandState }).__hand = s; // nur für Tests
          for (const e of s.events) hear(e, s, now);
          if (s.phase === 'over') {
            acc = 0;
            sfx.finalWhistle();
            (handWinner(s) === 0 ? sfx.win : sfx.lose)();
            setHud((h) => ({ ...h, score: [...s.score], clock: clockOf(s) }));
            setMode('over');
            break;
          }
        }
      }
      const s = state.current;
      const has = s.ball.owner === s.controlled && s.side === 0;
      scene!.setView(m === 'intro' || m === 'over' ? 'flyover' : 'play');
      scene!.hint = m === 'play' && has && s.phase === 'play' ? handPassTarget(s, dir) : null;
      scene!.render(prev, s, m === 'play' ? Math.min(1, acc / DT) : 1, m === 'pause' ? 0 : dt);
      if (tagRef.current) {
        const p = scene!.headOf(s.controlled);
        tagRef.current.style.left = `${Math.max(14, Math.min(86, p.x * 100))}%`;
        tagRef.current.style.top = `${Math.max(12, Math.min(90, p.y * 100))}%`;
      }
      staminaRef.current?.style.setProperty('--stamina', String(s.stamina));
      const me = s.players[s.controlled];
      const air = me.jump >= 0 ? me.jump : -1;
      chargeRef.current?.style.setProperty('--charge', String(air >= 0 ? air / JUMP_S : 0));
      chargeRef.current?.classList.toggle('sweet', air >= SWEET[0] && air <= SWEET[1]);
      hudT -= dt;
      if (hudT <= 0) {
        hudT = 0.08;
        const g = s.grip;
        setHud({
          score: [...s.score], clock: clockOf(s), ours: s.side === 0, has, near: goalDist(me.x, me.y, COURT.L) < 12.5, away: s.phase === 'goal' || s.phase === 'half',
          seven: s.phase === 'seven' ? (s.side === 0 ? 1 : 2) : 0,
          out: ([0, 1] as const).map((t) => s.players.filter((p) => p.team === t && p.out > 0).map((p) => Math.ceil(p.out))),
          steps: has && s.phase === 'play' && s.still === null && !me.gk ? (g.dribbling ? 9 : Math.min(MAX_STEPS, Math.max(stepsOf(s), Math.floor((g.t / HOLD_S) * MAX_STEPS)))) : -1,
          role: ROLE_NAME[me.role], armed: s.warned && s.phase !== 'goal' ? (s.side === 0 ? Math.max(0, PASSIVE_PASSES - s.passes) + 1 : -1) : 0,
        });
        crowdLevel(s.phase === 'goal' ? 1 : Math.max(0.12, 0.95 - Math.min(s.ball.x, COURT.L - s.ball.x) / 16));
      }
    };

    void Promise.all([import('./hand/scene'), import('./match/looks').then((m) => m.loadLooks()), document.fonts?.ready])
      .then(async ([{ HandScene }]) => {
        if (dead || !canvasRef.current) return;
        const made = (scene = new HandScene(canvasRef.current, kits, [mine.short, foe.short], state.current, loadSettings().quality));
        await made.prepare(state.current, setLoaded);
        if (dead) return;
        sceneRef.current = made;
        if (import.meta.env.DEV) Object.assign(window, { __handScene: made, __handState: state }); // nur für Tests
        setMode('intro');
        last = performance.now();
        raf = requestAnimationFrame(loop);
      })
      .catch((e) => {
        console.warn('Handball braucht 3D', e);
        if (!dead) setMode('error');
      });
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      scene?.dispose();
      stopCrowd();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const hide = () => document.hidden && modeRef.current === 'play' && setMode('pause');
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  // Knöpfe verschwinden bei Pause und Tor: nichts darf gedrückt hängen bleiben
  useEffect(() => {
    big.current = null;
    taps.current = { release: true };
  }, [mode, hud.away]);

  const attacking = () => state.current.side === 0;
  const pressBig = (at: number) => (big.current = at);
  const releaseBig = (at: number) => {
    if (big.current !== null && at - big.current < TAP_MS && attacking()) taps.current.feint = true;
    big.current = null;
  };
  const pressThrow = () => Object.assign(taps.current, attacking() ? { press: true } : { block: true });
  const releaseThrow = () => (taps.current.release = true);
  const pressPass = () => Object.assign(taps.current, attacking() ? { pass: true } : { swap: true });
  const pressPivot = () => Object.assign(taps.current, attacking() ? { pivot: true } : { stop: true });
  const hold = (down: (at: number) => void, up?: (at: number) => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      down(e.timeStamp);
    },
    onPointerUp: (e: React.PointerEvent) => up?.(e.timeStamp),
    onPointerCancel: (e: React.PointerEvent) => up?.(e.timeStamp),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  // Tastatur am Computer
  useEffect(() => {
    const keys = new Set<string>();
    const update = () => {
      const on = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0);
      stick.current = { right: on('arrowright', 'd') - on('arrowleft', 'a'), up: on('arrowup', 'w') - on('arrowdown', 's'), sprint: false };
    };
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') {
        if (!e.repeat && modeRef.current === 'play') setMode('pause');
        else if (!e.repeat && modeRef.current === 'pause') setMode('play');
        return;
      }
      if (modeRef.current !== 'play') return;
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (e.repeat) return;
      if (k === ' ') pressThrow();
      else if (k === 'x') pressPass();
      else if (k === 'c') pressPivot();
      else if (k === 'shift') pressBig(e.timeStamp);
      else if (k === 'e') taps.current.feint = true;
      else {
        keys.add(k);
        update();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') releaseThrow();
      else if (e.key === 'Shift') releaseBig(e.timeStamp);
      keys.delete(e.key.toLowerCase());
      update();
    };
    const blur = () => {
      keys.clear();
      big.current = null;
      update();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playing = mode === 'play' || mode === 'pause';
  const winner = mode === 'over' ? handWinner(state.current) : null;
  const st = state.current.stats;
  return createPortal(
    <div className="soccer hand">
      <canvas ref={canvasRef} className="pitch" aria-label="Handballfeld" />
      {mode === 'loading' && <MatchLoading title="Halle wird aufgebaut" done={loaded} />}
      {mode === 'error' && (
        <div className="matchcard full">
          <h2 className="display">Kein 3D</h2>
          <p>Handball braucht 3D-Grafik. Dein Browser zeigt sie gerade nicht an.</p>
          <button className="btn primary big" onClick={() => onDone([0, 0], true)}>Zurück</button>
        </div>
      )}
      {playing && (
        <>
          <div className="scoreboard">
            <span className="sbname me">{mine.short}</span>
            <span className="sbscore wide"><b key={`a${hud.score[0]}`}>{hud.score[0]}</b><i>{hud.clock}</i><b key={`b${hud.score[1]}`}>{hud.score[1]}</b></span>
            <span className="sbname ai">{foe.short}</span>
          </div>
          {(hud.out[0].length > 0 || hud.out[1].length > 0) && (
            <div className="penalties">
              {hud.out.map((list, t) => <span key={t}>{list.map((n, i) => <b key={i}>2 min <i>{n}</i></b>)}</span>)}
            </div>
          )}
          <button className="iconbtn pausebtn" onClick={() => setMode('pause')} aria-label="Pause">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
          </button>
          {!hud.away && (
            <span ref={tagRef} className="handtag">
              <span key={hud.role} className="handrole">{hud.role}</span>
              {hud.steps >= 0 && (hud.steps === 9
                ? <em>prellt</em>
                : <span className="steps" role="img" aria-label={`${hud.steps} von ${MAX_STEPS} Schritten`}>{Array.from({ length: MAX_STEPS }, (_, i) => <i key={i} className={i < hud.steps ? 'on' : ''} />)}</span>)}
            </span>
          )}
          {hud.armed !== 0 && mode === 'play' && <p className="armed">{hud.armed > 0 ? <>Zeitspiel: noch <b>{hud.armed - 1}</b> {hud.armed === 2 ? 'Pass' : 'Pässe'}</> : 'Zeitspiel droht dem Gegner'}</p>}
        </>
      )}
      {call && mode === 'play' && (
        <div key={call.key} className={`goalbanner ${call.cls}`} onAnimationEnd={(e) => e.target === e.currentTarget && setCall(null)} role="status">
          {call.text}
          {call.sub && <small>{call.sub}</small>}
        </div>
      )}
      {playing && (
        <div className={`controls${hud.away ? ' away' : ''}`}>
          <Stick staminaRef={staminaRef} onMove={(up, right, sprint) => (stick.current = { up, right, sprint })} />
          <div className="kickbtns">
            <button className={`kick b-shot${hud.ours ? '' : ' def'}`} {...hold(pressThrow, releaseThrow)}>
              <span ref={chargeRef} className="charge" aria-hidden="true" />
              {hud.ours ? 'Wurf' : 'Block'}
            </button>
            <button className={`kick b-through${hud.ours ? '' : ' def'}`} {...hold(pressPivot)}>{hud.ours ? 'Kreis' : 'Fassen'}</button>
            <button className={`kick b-pass${hud.ours ? '' : ' def'}`} {...hold(pressPass)}>{hud.ours ? 'Pass' : 'Wechsel'}</button>
            <button className={`kick b-big${hud.ours ? '' : ' def'}`} {...hold(pressBig, releaseBig)}>
              <span>Sprint{hud.ours && <small>+ Finte</small>}</span>
            </button>
          </div>
        </div>
      )}
      {mode === 'intro' && (
        <div className="matchcard">
          <h2 className="display">Handball</h2>
          <div className="versus">
            <div><Jersey plain colors={mine.colors} team="me" /><strong className="me">Du</strong></div>
            <span className="display">gegen</span>
            <div><Jersey plain colors={foe.colors} team="ai" /><strong className="ai">{foe.name}</strong></div>
          </div>
          <dl className="howto touchhelp">
            <div><dt>Wurf halten</dt><dd>Springen, in der Luft loslassen</dd></div>
            <div><dt>Wurf tippen</dt><dd>Schneller Wurf</dd></div>
            <div><dt>Stick beim Wurf</dt><dd>Wählt die Ecke</dd></div>
            <div><dt>Kreis</dt><dd>Pass zum Kreisläufer</dd></div>
            <div><dt>Sprint tippen</dt><dd>Finte</dd></div>
            <div><dt>Fassen</dt><dd>Gegner stoppen, von vorn!</dd></div>
          </dl>
          <dl className="howto keyhelp">
            <div><dt>Pfeiltasten</dt><dd>Laufen, zielen</dd></div>
            <div><dt>Leertaste halten</dt><dd>Sprungwurf, Block</dd></div>
            <div><dt>X</dt><dd>Pass, Wechsel</dd></div>
            <div><dt>C</dt><dd>Kreis, Fassen</dd></div>
            <div><dt>Umschalttaste</dt><dd>Sprint</dd></div>
            <div><dt>E</dt><dd>Finte</dd></div>
          </dl>
          {changed && <p className="small">Die Farben sind zu ähnlich. Der Gegner spielt im Ausweichtrikot.</p>}
          <button className="btn primary big" onClick={() => { askFull(); unlockSound(); startCrowd(); setMode('play'); }}>Anwurf</button>
          <button className="btn ghost turn" onClick={() => void playWide().then((ok) => setTurnHint(!ok))}>Quer spielen, Blick von der Seite</button>
          {turnHint && <p className="small turn">Dreh dein Handy. Falls sich nichts dreht, schalte die Drehsperre aus.</p>}
        </div>
      )}
      {mode === 'pause' && (
        <div className="matchcard full">
          <h2 className="display">Pause</h2>
          <button className="btn primary big" onClick={() => { askFull(); setMode('play'); }}>Weiterspielen</button>
          <div className="pauserow"><span>Ton</span><SoundButton on={sound} onToggle={onSound} /></div>
          <button className="btn ghost" onClick={() => onDone([...state.current.score], true)}>Aufgeben (zählt als Niederlage)</button>
        </div>
      )}
      {mode === 'over' && (
        <div className="matchcard">
          <h2 className={`display ${winner === 0 ? 'wintext' : ''}`}>{winner === 0 ? 'Gewonnen!' : winner === 1 ? 'Verloren' : 'Unentschieden'}</h2>
          <p className="finalscore"><b className="me">{hud.score[0]}</b> : <b className="ai">{hud.score[1]}</b></p>
          <p>Würfe {st.shots[0]}:{st.shots[1]}, Paraden {st.saves[0]}:{st.saves[1]}</p>
          <button className="btn primary big" onClick={() => onDone([...state.current.score], false)}>Weiter</button>
        </div>
      )}
    </div>,
    document.body,
  );
}
