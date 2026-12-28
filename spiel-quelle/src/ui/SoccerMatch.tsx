import { askFull, endWide, playWide, tellApp } from '../embed';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadMap, loadMeter, loadSettings } from '../storage';
import { Meter } from '../game/meter';
import { createPortal } from 'react-dom';
import { SOCCER_AI_SKILL, SOCCER_BONUS_POINTS, SOCCER_GOALS_TO_WIN, SOCCER_TIME_LIMIT_S, type Difficulty } from '../game/config';
import type { Jersey } from '../game/points';
import { createSoccer, NO_INPUT, isClear, passTarget, PITCH, soccerBonus, soccerWinner, stepSoccer, type SoccerInput, type SoccerState } from '../game/soccer';
import type { SquadMember } from '../game/team';
import type { Opponent } from '../game/tour';
import { lightAt, WEATHER_TIP } from '../game/weather';
import { JerseyView } from './JerseyCard';
import { MatchLoading } from './MatchLoading';
import { MeterBox } from './MeterBox';
import { SoundButton } from './SoundButton';
import { draw2d } from './match/canvas2d';
import { FOCUS, kitsFor } from './match/kits';
import type { MatchScene } from './match/scene';
import { crowdLevel, sfx, startCrowd, stopCrowd, unlockSound, warmCrowd } from './sound';

interface Props {
  myName: string;
  myJersey: Jersey;
  aiJersey: Jersey;
  difficulty: Difficulty;
  sound: boolean;
  onSound: () => void;
  /** Pokalspiel: eigener Gegner statt Finale mit Extrapunkt */
  cup?: Pick<Opponent, 'name' | 'skill' | 'theme'>;
  heading?: string;
  /** Kürzel für die Anzeigetafel */
  short?: [string, string];
  /** Kader mit Namen und Trainingswerten: eigener, gegnerischer */
  squads?: [SquadMember[], SquadMember[] | undefined];
  onDone: (bonus: [number, number], score: [number, number]) => void;
}

const DT = 1 / 60;
const CHARGE_S = 0.75; // so lange halten bis zur vollen Schusskraft
const REPLAY_BEFORE = 105; // Bilder vor dem Tor
const REPLAY_AFTER = 40;
const REPLAY_SPEED = 0.6;

type Mode = 'loading' | 'intro' | 'play' | 'pause' | 'over';
interface Call { text: string; sub?: string; cls: string; key: number }

/** Angriff oder Abwehr? Bei freiem Ball zählt, wer ihn zuletzt hatte */
const ourBall = (s: SoccerState) => (s.ball.owner !== null ? s.players[s.ball.owner].team === 0 : s.ball.lastTouch === 0);
/** kürzer gedrückt = getippt */
const TAP_MS = 220;
/** [ANNAHME] So lange gilt nach einem Ballwechsel noch der Knopf, den der Daumen treffen wollte */
const GRACE_MS = 250;

/** 11 gegen 11 im 3D-Stadion */
export function SoccerMatch({ myName, myJersey, aiJersey, difficulty, sound, onSound, cup, heading, short, squads, onDone }: Props) {
  const foe = cup?.name ?? 'KI';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const radarRef = useRef<HTMLCanvasElement>(null);
  const staminaRef = useRef<HTMLSpanElement>(null);
  const chargeRef = useRef<HTMLSpanElement>(null);
  const [sky] = useState(() => ({ weather: loadSettings().weather, light: loadSettings().light, seed: Math.random() * 1000 }));
  const stateRef = useRef<SoccerState>(null!);
  stateRef.current ??= createSoccer(cup?.skill ?? SOCCER_AI_SKILL[difficulty], squads, { weather: sky.weather, seed: sky.seed });
  const inputRef = useRef<SoccerInput>({ ...NO_INPUT });
  const kicks = useRef({ shoot: false, pass: false, through: false, swap: false, skill: false, power: 0.5 });
  /** gehaltene Knöpfe: der große (Sprint oder Stellen) und der zweite Mann */
  const held = useRef({ big: false, second: false });
  const chargeStart = useRef<number | null>(null);
  const bigStart = useRef<number | null>(null);
  /** seit wann das Team den Ball hat oder nicht: kurz nach dem Wechsel gilt noch der alte Knopf */
  const side = useRef({ mine: true, at: 0 });
  const sceneRef = useRef<MatchScene | null>(null);
  /** Joystick relativ zum Bild; quer schaut die Kamera von der Seite, Angriff geht nach rechts */
  const steer = (right: number, up: number) => (sceneRef.current?.angle === 'seite' ? { mx: right, my: -up } : { mx: up, my: right });
  const rawStick = useRef({ right: 0, up: 0 });
  const modeRef = useRef<Mode>('loading');
  const skipRef = useRef(false);
  const [loaded, setLoaded] = useState(0);
  const [showMap] = useState(loadMap);
  const [meter] = useState(() => (loadMeter() ? new Meter() : null));
  const [startMs, setStartMs] = useState(0);
  const [turnHint, setTurnHint] = useState(false);
  const [mode, setModeState] = useState<Mode>('loading');
  const [hud, setHud] = useState({ score: [0, 0] as [number, number], time: 0, hasBall: true, clear: false, trick: true, goal: false, name: '' });
  const [call, setCall] = useState<Call | null>(null);
  const [replay, setReplay] = useState(false);
  const [stick, setStick] = useState<{ x: number; y: number; sprint: boolean } | null>(null);
  const { kits, changed } = useMemo(() => kitsFor(myJersey, aiJersey), [myJersey, aiJersey]);

  useEffect(() => {
    tellApp(true);
    if (sound) warmCrowd();
    return () => {
      tellApp(false);
      endWide();
    };
  }, []);

  const setMode = (m: Mode) => {
    modeRef.current = m;
    setModeState(m);
  };

  useEffect(() => {
    let raf = 0;
    let dead = false;
    let scene: MatchScene | null = null;
    const opened = performance.now();
    const cam2d = { x: PITCH.L / 2 - 12, y: PITCH.W / 2 };

    const run = () => {
      let last = performance.now();
      let played = false;
      let acc = 0;
      let hudT = 0;
      let prev = stateRef.current;
      let buffer: SoccerState[] = [];
      let goalAt = -1;
      let film: { frames: SoccerState[]; pos: number } | null = null;
      let view = '';
      const show = (v: 'flyover' | 'play' | 'celebrate' | 'replay') => {
        if (v === view) return;
        view = v;
        scene?.setView(v);
      };

      const step = (now: number) => {
        const s = stateRef.current;
        const k = kicks.current;
        const h = held.current;
        const n = stepSoccer(s, { ...inputRef.current, ...k, sprint: inputRef.current.sprint || h.big, press: h.big, second: h.second }, DT, Math.random);
        kicks.current = { shoot: false, pass: false, through: false, swap: false, skill: false, power: 0.5 };
        if (ourBall(n) !== side.current.mine) side.current = { mine: ourBall(n), at: now };
        prev = s;
        stateRef.current = n;
        if (import.meta.env.DEV) (window as unknown as { __finale?: SoccerState }).__finale = n; // nur für Tests
        buffer.push(n);
        if (buffer.length > 400) buffer = buffer.slice(-300);
        for (const e of n.events) {
          scene?.event(e, n);
          if (e.type === 'goal') {
            goalAt = buffer.length;
            const scorer = e.by !== null ? n.players[e.by] : null;
            const sub = !scorer ? undefined : scorer.team === e.team ? scorer.name ?? `Nummer ${scorer.num}` : 'Eigentor';
            setCall({ text: 'Tor!', sub, cls: e.team === 0 ? 'me' : 'ai', key: now });
            sfx.goal(e.team === 0);
            if (navigator.vibrate) navigator.vibrate(e.team === 0 ? [60, 40, 120] : 80);
          } else if (e.type === 'kick') sfx.kick(e.kind !== 'pass');
          else if (e.type === 'skill') sfx.touch();
          else if (e.type === 'tackle') sfx.tackle(n.cond.wet);
          else if (e.type === 'post') {
            sfx.post();
            setCall({ text: 'Pfosten!', cls: 'note', key: now });
          } else if (e.type === 'save') {
            sfx.save();
            setCall({ text: 'Gehalten!', cls: 'note', key: now });
          }
        }
        // Jubel vorbei: erst die Wiederholung, dann weiter
        if (s.phase === 'goal' && n.phase !== 'goal') {
          if (scene) {
            film = { frames: buffer.slice(Math.max(0, goalAt - REPLAY_BEFORE), goalAt + REPLAY_AFTER), pos: 0 };
            skipRef.current = false;
            setCall(null);
            setReplay(true);
          }
          buffer = [];
          prev = n;
        }
        if (s.ball.owner === null && n.ball.owner !== null && n.phase === 'play') sfx.touch();
        if (s.phase === 'kickoff' && n.phase === 'play') sfx.whistle();
        if (n.ball.owner === null && n.ball.z === 0 && s.ball.vz < -3) sfx.bounce(-s.ball.vz, n.cond.cover);
      };

      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        // 120-Hz-Schirme: 60 Bilder genügen, sonst wird das Handy heiß und drosselt
        if (scene?.level && now - last < 10.5) return;
        const dt = Math.min(0.1, (now - last) / 1000);
        const m = modeRef.current;
        if (m === 'play' && played) meter?.add(now - last);
        played = m === 'play';
        last = now;
        const s0 = stateRef.current;

        if (film && m === 'play') {
          show('replay');
          const from = Math.floor(film.pos);
          film.pos += dt * 60 * REPLAY_SPEED;
          const to = Math.min(Math.floor(film.pos), film.frames.length - 1);
          for (let i = from + 1; i <= to; i++) for (const e of film.frames[i].events) scene?.event(e, film.frames[i], true);
          if (scene) scene.film = film.pos / film.frames.length;
          scene?.render(film.frames[Math.max(0, to - 1)], film.frames[to], film.pos % 1, dt, dt * REPLAY_SPEED);
          if (skipRef.current || film.pos >= film.frames.length - 1) {
            film = null;
            setReplay(false);
            acc = 0;
            prev = stateRef.current;
          }
          return;
        }
        if (m === 'play') {
          if (s0.phase === 'over') {
            sfx.finalWhistle();
            (soccerWinner(s0) === 0 ? sfx.win : sfx.lose)();
            setHud({ score: [...s0.score] as [number, number], time: s0.time, hasBall: false, clear: false, trick: false, goal: false, name: '' });
            setMode('over');
            return;
          }
          acc += dt;
          while (acc >= DT && !film) {
            step(now);
            acc -= DT;
          }
        }
        const s = stateRef.current;
        if (m === 'intro' || m === 'over') show('flyover');
        else if (s.phase === 'goal') {
          if (s.phaseT < 2.2) show('celebrate');
        } else if (!film) show('play');

        const left = Math.max(0, SOCCER_TIME_LIMIT_S - s.time);
        const clock = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
        if (scene) {
          Object.assign(inputRef.current, steer(rawStick.current.right, rawStick.current.up));
          scene.hint = m === 'play' && s.phase === 'play' ? passTarget(s, inputRef.current) : null;
          scene.pressing = held.current.big && !ourBall(s);
          scene.daylight = lightAt(sky.light, sky.seed, s.time);
          scene.setScore(s.score, clock);
          scene.render(prev, s, m === 'play' ? Math.min(1, acc / DT) : 1, dt, m === 'pause' ? 0 : dt);
          if (nameRef.current) {
            const f = scene.footOf(s.controlled);
            // ganz im Bild halten, auch wenn die Figur am Rand läuft
            const half = nameRef.current.offsetWidth / 2 + 8;
            const w = window.innerWidth;
            nameRef.current.style.left = `${Math.max(half, Math.min(w - half, f.x * w))}px`;
            nameRef.current.style.top = `${clampPct(f.y)}%`;
          }
        } else draw2d(canvasRef.current, s, kits, cam2d, dt);

        // Ladering am Schussknopf direkt setzen, ohne React
        const load = chargeStart.current === null ? 0 : Math.min(1, (now - chargeStart.current) / 1000 / CHARGE_S);
        staminaRef.current?.style.setProperty('--stamina', String(s.stamina));
        chargeRef.current?.style.setProperty('--charge', String(load));
        hudT -= dt;
        if (hudT <= 0) {
          hudT = 0.1;
          setHud({ score: [...s.score] as [number, number], time: s.time, hasBall: ourBall(s), clear: isClear(s), trick: s.skillT <= 0 && s.stamina > 0.15, goal: s.phase === 'goal', name: s.players[s.controlled].name ?? '' });
          crowdLevel(s.phase === 'goal' ? 1 : Math.max(0.1, 1 - Math.min(s.ball.x, PITCH.L - s.ball.x) / 18), s.cond.rain, s.cond.snow);
          drawRadar(radarRef.current, s, scene?.angle === 'seite');
        }
      };
      raf = requestAnimationFrame(loop);
    };

    void Promise.all([import('./match/scene'), import('./match/looks').then((m) => m.loadLooks()), document.fonts?.ready])
      .then(async ([{ MatchScene }]) => {
        if (dead || !canvasRef.current) return;
        scene = new MatchScene(canvasRef.current, kits, short ?? [myName, foe], stateRef.current, lightAt(sky.light, sky.seed, 0), loadSettings().quality, true);
        await scene.prepare(stateRef.current, setLoaded);
        sceneRef.current = scene;
      })
      .catch((e) => {
        console.warn('3D nicht verfügbar, einfache Ansicht wird benutzt', e);
        scene?.dispose();
        scene = null;
      })
      .finally(() => {
        if (dead) return;
        setStartMs(performance.now() - opened);
        setMode('intro');
        run();
      });
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      scene?.dispose();
      stopCrowd();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Anderer Tab, Anruf: Spiel hält an
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && modeRef.current === 'play') setMode('pause');
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  const attacking = () => (performance.now() - side.current.at < GRACE_MS ? !side.current.mine : side.current.mine);
  /** Schuss oder Klären; ohne Ball Grätsche */
  const pressShoot = () => {
    const s = stateRef.current;
    if (attacking() !== ourBall(s)) return; // Ball hat gerade gewechselt: der Daumen meinte den alten Knopf
    if (s.ball.owner === s.controlled) chargeStart.current = performance.now();
    else kicks.current.shoot = true; // Grätsche, oder den ankommenden Ball direkt abnehmen
  };
  const releaseShoot = () => {
    if (chargeStart.current === null) return;
    const t = Math.min(1, (performance.now() - chargeStart.current) / 1000 / CHARGE_S);
    chargeStart.current = null;
    // Ball beim Aufladen verloren: nicht aus Versehen grätschen
    if (stateRef.current.ball.owner !== stateRef.current.controlled) return;
    kicks.current = { ...kicks.current, shoot: true, power: 0.35 + 0.65 * t };
  };
  /** Pass; ohne Ball anderen Spieler nehmen */
  const pressPass = () => {
    if (attacking()) kicks.current.pass = true;
    else kicks.current.swap = true;
  };
  /** Steilpass; ohne Ball den zweiten Mann schicken, solange gehalten wird */
  const pressThrough = () => {
    if (attacking()) kicks.current.through = true;
    else held.current.second = true;
  };
  const releaseThrough = () => (held.current.second = false);
  /** Halten = Sprint, ohne Ball Gegner stellen. Tippen mit Ball = Trick. Zeit der Berührung selbst, damit Ruckler aus Tippen kein Halten machen */
  const pressBig = (at: number) => {
    bigStart.current = at;
    held.current.big = true;
  };
  const releaseBig = (now: number) => {
    const at = bigStart.current;
    bigStart.current = null;
    held.current.big = false;
    if (at !== null && now - at < TAP_MS && stateRef.current.ball.owner === stateRef.current.controlled) kicks.current.skill = true;
  };
  const dropBig = () => {
    bigStart.current = null;
    held.current = { big: false, second: false };
  };
  const hold = (down: (at: number) => void, up: (at: number) => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      down(e.timeStamp);
    },
    onPointerUp: (e: React.PointerEvent) => up(e.timeStamp),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  // Knöpfe verschwinden bei Pause, Tor und Wiederholung: nichts darf gedrückt hängen bleiben
  useEffect(() => {
    dropBig();
    chargeStart.current = null;
  }, [mode, replay, hud.goal]);

  // Tastatur (Computer)
  useEffect(() => {
    const keys = new Set<string>();
    const update = () => {
      const on = (...k: string[]) => (k.some((x) => keys.has(x)) ? 1 : 0);
      rawStick.current = { right: on('arrowright', 'd') - on('arrowleft', 'a'), up: on('arrowup', 'w') - on('arrowdown', 's') };
      inputRef.current = { ...inputRef.current, ...steer(rawStick.current.right, rawStick.current.up), sprint: false };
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
      if (k === ' ') {
        skipRef.current = true;
        pressShoot();
      } else if (k === 'x') pressPass();
      else if (k === 'c') pressThrough();
      else if (k === 'shift') pressBig(e.timeStamp);
      else if (k === 'e') kicks.current.skill = true;
      else if (k === 'q' || k === 'tab') {
        e.preventDefault();
        kicks.current.swap = true;
      }
      else {
        keys.add(k);
        update();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') releaseShoot();
      else if (e.key === 'Shift') releaseBig(e.timeStamp);
      else if (e.key.toLowerCase() === 'c') releaseThrough();
      keys.delete(e.key.toLowerCase());
      update();
    };
    const blur = () => {
      keys.clear();
      dropBig();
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

  // Joystick (Touch)
  const [stickPos, setStickPos] = useState<{ x: number; y: number } | null>(null);
  const stickBase = useRef<{ x: number; y: number } | null>(null);
  const onStick = (e: React.PointerEvent<HTMLDivElement>, type: 'down' | 'move' | 'up') => {
    const r = 46;
    if (type === 'down') {
      e.currentTarget.setPointerCapture(e.pointerId);
      stickBase.current = { x: e.clientX, y: e.clientY };
      const box = e.currentTarget.getBoundingClientRect();
      setStickPos({ x: e.clientX - box.left, y: e.clientY - box.top });
    }
    if (type === 'up' || !stickBase.current) {
      stickBase.current = null;
      setStickPos(null);
      setStick(null);
      if (type === 'up') {
        rawStick.current = { right: 0, up: 0 };
        inputRef.current = { ...inputRef.current, mx: 0, my: 0, sprint: false };
      }
      return;
    }
    let dx = e.clientX - stickBase.current.x;
    let dy = e.clientY - stickBase.current.y;
    const d = Math.hypot(dx, dy);
    if (d > r) { dx = (dx / d) * r; dy = (dy / d) * r; }
    setStick({ x: dx, y: dy, sprint: d > r * 1.45 });
    // volles Tempo schon nach gut der Hälfte des Weges: kurze Daumenbewegung genügt
    const m = d < 5 ? 0 : Math.min(1, d / (r * 0.58)) / Math.min(d, r);
    rawStick.current = { right: dx * m, up: -dy * m };
    inputRef.current = { ...inputRef.current, ...steer(rawStick.current.right, rawStick.current.up), sprint: d > r * 1.45 };
  };

  const s = stateRef.current;
  const left = Math.max(0, SOCCER_TIME_LIMIT_S - hud.time);
  const mmss = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
  const winner = mode === 'over' ? soccerWinner(s) : null;
  const playing = mode === 'play' || mode === 'pause';

  const kickoff = () => {
    askFull();
    unlockSound();
    startCrowd();
    setMode('play');
  };

  // direkt in <body>, damit nichts (z. B. die Menüleiste) darüberliegt
  return createPortal(
    <div className="soccer">
      <canvas ref={canvasRef} className="pitch" aria-label="Fußballfeld" />
      {mode === 'loading' && <MatchLoading title="Stadion wird aufgebaut" done={loaded} />}
      {meter && mode !== 'loading' && mode !== 'intro' && <MeterBox meter={meter} scene={sceneRef} startMs={startMs} full={mode !== 'play'} />}

      {playing && (
        <>
          <div className="scoreboard">
            <span className="sbname me">{short?.[0] ?? myName}</span>
            <span className="sbscore">
              <b key={`a${hud.score[0]}`}>{hud.score[0]}</b>
              <i>{mmss}</i>
              <b key={`b${hud.score[1]}`}>{hud.score[1]}</b>
            </span>
            <span className="sbname ai">{short?.[1] ?? foe}</span>
          </div>
          <button className="iconbtn pausebtn" onClick={() => setMode('pause')} aria-label="Pause">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
          </button>
        </>
      )}

      {showMap && mode === 'play' && !replay && !hud.goal && <canvas ref={radarRef} className="radar ingame" width={108} height={180} aria-hidden="true" />}

      {call && mode === 'play' && !replay && (
        <div key={call.key} className={`goalbanner ${call.cls}`} onAnimationEnd={(e) => e.target === e.currentTarget && setCall(null)} role="status">
          {call.text}
          {call.sub && <small>{call.sub}</small>}
        </div>
      )}

      {replay && (
        <button className="replaylayer" onClick={() => (skipRef.current = true)}>
          <span className="replaytag display">Wiederholung</span>
          <span className="replayskip">Tippen zum Überspringen</span>
        </button>
      )}

      {playing && !replay && !hud.goal && hud.name && <span ref={nameRef} key={hud.name} className="ctrlname">{hud.name}</span>}

      {playing && !replay && (
        <div className={`controls${hud.goal ? ' away' : ''}`}>
          <div
            className="stickzone"
            onPointerDown={(e) => onStick(e, 'down')}
            onPointerMove={(e) => onStick(e, 'move')}
            onPointerUp={(e) => onStick(e, 'up')}
            onPointerCancel={(e) => onStick(e, 'up')}
            aria-label="Joystick: ziehen zum Laufen"
          >
            <span style={stickPos ? { position: 'absolute', left: stickPos.x, top: stickPos.y, translate: '-50% -50%' } : undefined} className={`stickring${stick ? ' on' : ''}${stick?.sprint ? ' sprint' : ''}`}>
              <span ref={staminaRef} className="stamina" aria-hidden="true" />
              <span className="stickknob" style={stick ? { transform: `translate(${stick.x}px, ${stick.y}px)` } : undefined} />
            </span>
          </div>
          <div className="kickbtns">
            <button className={`kick b-shot${hud.hasBall ? '' : ' def'}`} {...hold(pressShoot, releaseShoot)} onPointerCancel={releaseShoot}>
              <span ref={chargeRef} className="charge" aria-hidden="true" />
              {!hud.hasBall ? 'Grätsche' : hud.clear ? 'Klären' : 'Schuss'}
            </button>
            <button className={`kick b-through${hud.hasBall ? '' : ' def'}`} {...hold(pressThrough, releaseThrough)} onPointerCancel={releaseThrough}>
              {hud.hasBall ? 'Steil' : '2. Mann'}
            </button>
            <button className={`kick b-pass${hud.hasBall ? '' : ' def'}`} onPointerDown={(e) => { e.preventDefault(); pressPass(); }} onContextMenu={(e) => e.preventDefault()}>
              {hud.hasBall ? 'Pass' : 'Wechsel'}
            </button>
            <button className={`kick b-big${hud.hasBall ? '' : ' def'}`} {...hold(pressBig, releaseBig)} onPointerCancel={dropBig}>
              <span>Sprint<small className={hud.hasBall && !hud.trick ? 'wait' : ''}>{hud.hasBall ? '+ Trick' : '+ Stellen'}</small></span>
            </button>
          </div>
        </div>
      )}

      {mode === 'intro' && (
        <div className="matchcard">
          <h2 className="display">{cup ? heading ?? 'Pokalspiel' : 'Das Finale'}</h2>
          <div className="versus">
            <div><JerseyView j={myJersey} team="me" /><strong className="me">{myName}</strong></div>
            <span className="display">gegen</span>
            <div><JerseyView j={aiJersey} team="ai" /><strong className="ai">{foe}</strong></div>
          </div>
          <p className="rule">Wer zuerst {SOCCER_GOALS_TO_WIN} Tore schießt, {cup ? 'gewinnt.' : `bekommt ${SOCCER_BONUS_POINTS} Extrapunkt.`}</p>
          <dl className="howto touchhelp">
            <div><dt>Sprint halten</dt><dd>Rennen, Stellen</dd></div>
            <div><dt>Sprint tippen</dt><dd>Trick am Ball</dd></div>
            <div><dt>Schuss halten</dt><dd>Mehr Kraft</dd></div>
            <div><dt>2. Mann halten</dt><dd>Mitspieler hilft</dd></div>
          </dl>
          <dl className="howto keyhelp">
            <div><dt>Pfeiltasten</dt><dd>Laufen</dd></div>
            <div><dt>Leertaste halten</dt><dd>Schuss, Grätsche</dd></div>
            <div><dt>X</dt><dd>Pass, Wechsel</dd></div>
            <div><dt>C</dt><dd>Steil, 2. Mann</dd></div>
            <div><dt>Umschalttaste</dt><dd>Sprint, Stellen</dd></div>
            <div><dt>E</dt><dd>Trick</dd></div>
          </dl>
          <p className="rule">{WEATHER_TIP[sky.weather]}</p>
          {changed && <p className="small">Die Farben sind zu ähnlich. {cup ? 'Der Gegner' : 'Die KI'} spielt im Ausweichtrikot.</p>}
          <button className="btn primary big" onClick={kickoff}>Anpfiff</button>
          <button className="btn ghost turn" onClick={() => void playWide().then((ok) => setTurnHint(!ok))}>Quer spielen, Blick von der Seite</button>
          {turnHint && <p className="small turn">Dreh dein Handy. Falls sich nichts dreht, schalte die Drehsperre aus.</p>}
        </div>
      )}

      {mode === 'pause' && (
        <div className="matchcard full">
          <h2 className="display">Pause</h2>
          <canvas ref={radarRef} className="radar" width={108} height={180} role="img" aria-label="Karte: Gold bist du, Weiß dein Team, Grau der Gegner" />
          <p className="small">Gold bist du, Weiß dein Team, Grau der Gegner.</p>
          <button className="btn primary big" onClick={() => { askFull(); setMode('play'); }}>Weiterspielen</button>
          <div className="pauserow">
            <span>Ton</span>
            <SoundButton on={sound} onToggle={onSound} />
          </div>
          <button className="btn ghost" onClick={() => onDone([0, SOCCER_BONUS_POINTS], [...s.score] as [number, number])}>
            {cup ? 'Aufgeben (zählt als Niederlage)' : 'Aufgeben (Extrapunkt für die KI)'}
          </button>
        </div>
      )}

      {mode === 'over' && (
        <div className="matchcard">
          <h2 className={`display ${winner === 0 ? 'wintext' : ''}`}>
            {winner === 0 ? (cup ? 'Gewonnen!' : 'Finale gewonnen!') : winner === 1 ? (cup ? 'Verloren' : 'Finale verloren') : 'Unentschieden'}
          </h2>
          <p className="finalscore">
            <b className="me">{hud.score[0]}</b> : <b className="ai">{hud.score[1]}</b>
          </p>
          <p>
            {Math.max(...hud.score) < SOCCER_GOALS_TO_WIN && 'Die Zeit ist abgelaufen. '}
            {cup
              ? winner === 0 ? 'Stark gespielt!' : 'Training macht deine Spieler besser.'
              : winner === null
              ? 'Keiner bekommt den Extrapunkt.'
              : `${winner === 0 ? 'Du bekommst' : 'Die KI bekommt'} ${SOCCER_BONUS_POINTS} Extrapunkt.`}
          </p>
          <button className="btn primary big" onClick={() => onDone(soccerBonus(s), [...s.score] as [number, number])}>
            {cup ? 'Weiter' : 'Zum Endergebnis'}
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}

/** Kleine Übersichtskarte: zeigt auch Spieler außerhalb des Bildes */
const clampPct = (v: number) => Math.max(6, Math.min(94, v * 100));

function drawRadar(c: HTMLCanvasElement | null, s: SoccerState, side = false) {
  const g = c?.getContext('2d');
  if (!c || !g) return;
  const [cw, ch] = side ? [180, 108] : [108, 180];
  if (c.width !== cw) {
    c.width = cw;
    c.height = ch;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cw, ch);
  // quer: Karte um 90 Grad drehen, Angriff nach rechts
  if (side) g.setTransform(0, 1, -1, 0, 180, 0);
  const w = 108;
  const h = 180;
  const X = (y: number) => 6 + (y / PITCH.W) * (w - 12);
  const Y = (x: number) => 6 + (1 - x / PITCH.L) * (h - 12);
  g.strokeStyle = 'rgba(255,255,255,0.4)';
  g.lineWidth = 2;
  g.strokeRect(6, 6, w - 12, h - 12);
  g.beginPath();
  g.moveTo(6, h / 2);
  g.lineTo(w - 6, h / 2);
  g.stroke();
  const dot = (x: number, y: number, r: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(X(y), Y(x), r, 0, Math.PI * 2);
    g.fill();
  };
  for (const p of s.players) {
    const me = p.id === s.controlled;
    dot(p.x, p.y, me ? 8 : 5, me ? FOCUS : p.team === 0 ? '#fff' : '#8d877a');
  }
  dot(s.ball.x, s.ball.y, 5, '#000');
  dot(s.ball.x, s.ball.y, 3.5, '#fff');
}
