import { onFixture } from '../embed';
import { QualityPicker, WeatherPicker } from './QualityPicker';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SOCCER_AI_SKILL, type Difficulty } from '../game/config';
import type { Jersey as JerseyParts } from '../game/points';
import {
  changeClub, CL_CLUBS, clubById, defaultLineup, LINEUP, MAX_VALUE, overall, playerById, POS_LABEL, setPlayer, MAX_NAME, nameOf, renamePlayer, SKILLS, skillLabel, squadOf, valueOf,
  type Team,
} from '../game/team';
import { applyTourResult, isUnlocked, OPPONENTS, type Theme, type Tour } from '../game/tour';
import { applyDuel, NO_DUEL, type Account, type Duel, type Duels } from '../game/accounts';
import { loadDuels, loadProfile, loadTeam, loadTour, saveDuels, saveTeam, saveTour, type Settings } from '../storage';
import { COLOR_HEX } from './colors';
import { Confetti } from './Confetti';
import { Jersey } from './Jersey';
import { applyDrill, DRILL_FOR, DRILLS, type DrillId } from '../game/training';
import { SoccerMatch } from './SoccerMatch';
import { TrainingGame } from './TrainingGame';
import { sfx, unlockSound } from './sound';

const parts = (colors: string[]): JerseyParts => ({ farben: { id: 'farben', slot: 'farben', label: colors.join('/'), value: colors.join('/'), colors } });
/** [ANNAHME] Im Duell steuert der Computer die andere Mannschaft immer gleich stark, damit es fair bleibt */
const DUEL_LEVEL: Difficulty = 'normal';
const LEVELS: [Difficulty, string][] = [['leicht', 'Leicht'], ['normal', 'Normal'], ['schwer', 'Schwer']];
const teamStrength = (t: Team) => Math.round(t.lineup.reduce((a, id) => a + overall(t, id), 0) / t.lineup.length);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const record = (d: Duel) => `${count(d.wins, 'Sieg', 'Siege')}, ${d.draws} Unentschieden, ${count(d.losses, 'Niederlage', 'Niederlagen')}`;
const lastName = (n: string) => n.split(' ').slice(-1)[0];
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Plätze auf dem kleinen Spielfeld: links/oben in Prozent, eigenes Tor unten */
const SPOTS = [[50, 90], [12, 68], [37, 73], [63, 73], [88, 68], [22, 46], [50, 51], [78, 46], [17, 20], [50, 13], [83, 20]];

interface Props {
  name: string;
  slot: number;
  accounts: Account[];
  settings: Settings;
  onSettings: (s: Settings) => void;
}
type Sheet = { kind: 'club' | 'foe' } | { kind: 'player'; slot: number };

/** Hauptmodus: Verein wählen, aufstellen, trainieren, spielen */
export function FootballScreen({ name, slot, accounts, settings, onSettings }: Props) {
  const [team, setTeam] = useState<Team>(() => loadTeam());
  const [tour, setTour] = useState<Tour>(loadTour);
  const [mode, setMode] = useState<'frei' | 'pokal' | 'duell' | 'training'>('frei');
  const [duels, setDuels] = useState<Duels>(() => loadDuels());
  const [rivalSlot, setRivalSlot] = useState<number | null>(null);
  const [foeId, setFoeId] = useState(() => CL_CLUBS.find((c) => c.id !== team.club)!.id);
  const [chosen, setChosen] = useState<number | null>(null);
  const [playing, setPlaying] = useState<Theme | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  /** wer übt gerade was; trainee bleibt für die nächste Übung gewählt */
  const [drill, setDrill] = useState<DrillId | null>(null);
  const [trainee, setTrainee] = useState(9);
  const [last, setLast] = useState<{ text: string; won: boolean } | null>(null);
  const teamRef = useRef(team);
  teamRef.current = team;
  useEffect(() => saveTeam(team), [team]);
  useEffect(() => saveTour(tour), [tour]);
  useEffect(() => saveDuels(duels), [duels]);

  /** Mannschaften der anderen Profile auf diesem Handy */
  const rivals = useMemo(
    () => accounts.filter((a) => a.slot !== slot).map((a) => ({ slot: a.slot, name: loadProfile(a.slot).name, team: loadTeam(a.slot), against: loadDuels(a.slot)[slot] ?? NO_DUEL })),
    [accounts, slot],
  );
  const rival = rivals.find((r) => r.slot === rivalSlot) ?? rivals[0];

  // Paarung aus der Sport-App: Ist der eigene Verein dabei, bleibt er; sonst spielst du das Heimteam
  useEffect(
    () =>
      onFixture((home, away) => {
        if (home === away || ![home, away].every((id) => CL_CLUBS.some((c) => c.id === id))) return;
        const mine = teamRef.current.club === away ? away : home;
        setTeam((t) => (t.club === mine ? t : changeClub(t, mine)));
        setFoeId(mine === home ? away : home);
        setMode('frei');
        setSheet(null);
        setLast(null);
      }),
    [],
  );

  const club = clubById(team.club);
  const foe = clubById(foeId);
  const index = chosen ?? Math.min(tour.beaten, OPPONENTS.length - 1);
  const cupFoe = OPPONENTS[index];
  const opp = mode === 'pokal' ? cupFoe : mode === 'duell' && rival ? { name: rival.name, colors: clubById(rival.team.club).colors } : { name: foe.name, colors: foe.colors };
  const myName = mode === 'duell' ? name : club.name;
  const tag = (s: string) => s.slice(0, 3).toUpperCase();

  const practise = (id: DrillId, slot = trainee) => {
    unlockSound();
    sfx.deal();
    setTrainee(slot);
    setSheet(null);
    setLast(null);
    setDrill(id);
  };
  if (drill)
    return <TrainingGame id={drill} team={team} slot={trainee} jersey={parts(club.colors)} onReward={(stars) => setTeam((t) => applyDrill(t, drill, t.lineup[trainee], stars))} onClose={() => setDrill(null)} />;

  if (playing)
    return (
      <SoccerMatch
        myName={myName}
        myJersey={parts(club.colors)}
        aiJersey={parts(opp.colors)}
        difficulty={settings.difficulty}
        sound={settings.sound}
        onSound={() => onSettings({ ...settings, sound: !settings.sound })}
        cup={mode === 'pokal' ? cupFoe : { name: opp.name, skill: SOCCER_AI_SKILL[mode === 'duell' ? DUEL_LEVEL : settings.difficulty], theme: playing }}
        short={mode === 'duell' ? [tag(name), tag(opp.name)] : [club.id.toUpperCase(), mode === 'frei' ? foe.id.toUpperCase() : tag(cupFoe.name)]}
        heading={{ frei: 'Freies Spiel', pokal: 'Pokalspiel', duell: 'Duell', training: '' }[mode]}
        squads={[squadOf(team), mode === 'pokal' ? undefined : squadOf(mode === 'duell' && rival ? rival.team : { ...team, club: foe.id, lineup: defaultLineup(foe.id), training: {} })]}
        onDone={(bonus, score) => {
          const result = bonus[0] ? 'win' : bonus[1] ? 'loss' : 'draw';
          if (mode === 'pokal') setTour((t) => applyTourResult(t, index, result, score[0]));
          if (mode === 'duell' && rival) setDuels((d) => applyDuel(d, rival.slot, result));
          const word = { win: 'Sieg', loss: 'Niederlage', draw: 'Unentschieden' }[result];
          setLast({ text: `${word} gegen ${opp.name}, ${score[0]}:${score[1]}`, won: result === 'win' });
          setChosen(null);
          setPlaying(null);
        }}
      />
    );

  const side = (name: string, colors: string[], who: 'me' | 'ai', pick?: () => void) => (
    <button className="clubpick" onClick={pick} disabled={!pick}>
      <Jersey colors={colors} team={who} />
      <strong>{name}</strong>
      {pick && <small>Wechseln</small>}
    </button>
  );

  return (
    <div className="football">
      {last?.won && <Confetti />}
      <div className="seg wide" role="group" aria-label="Spielart">
        {([['frei', 'Frei'], ['pokal', 'Pokal'], ['duell', 'Duell'], ['training', 'Training']] as const).map(([id, label]) => (
          <button key={id} className={`segbtn${mode === id ? ' on' : ''}`} aria-pressed={mode === id} onClick={() => { sfx.tap(); setMode(id); setLast(null); }}>{label}</button>
        ))}
      </div>
      {last && <p className={`lastresult display${last.won ? ' won' : ''}`} role="status">{last.text}</p>}
      {mode === 'training' ? (
        <TrainingMenu team={team} slot={trainee} onSlot={setTrainee} onStart={practise} />
      ) : mode === 'duell' && !rival ? (
        <section className="pcard">
          <h2>Noch kein Gegner</h2>
          <p>Im Duell spielst du gegen die Mannschaft eines Mitspielers. Der Computer steuert sie für ihn. Leg unter „I'm“ deine PIN fest und dann einen Mitspieler an.</p>
        </section>
      ) : (
        <>
      <div className="versus big">
        {side(myName, club.colors, 'me', () => setSheet({ kind: 'club' }))}
        <span className="display">gegen</span>
        {side(opp.name, opp.colors, 'ai', mode === 'frei' ? () => setSheet({ kind: 'foe' }) : undefined)}
      </div>
      {mode === 'frei' && (
        <div className="opponent">
          <span>Gegner</span>
          <div className="seg" role="group" aria-label="Stärke des Gegners">
            {LEVELS.map(([id, label]) => (
              <button key={id} className={`segbtn${settings.difficulty === id ? ' on' : ''}`} aria-pressed={settings.difficulty === id} onClick={() => onSettings({ ...settings, difficulty: id })}>{label}</button>
            ))}
          </div>
        </div>
      )}
      {mode === 'duell' && rival && (
        <section className="pcard">
          <h2>Gegen wen?</h2>
          <ul className="tour rivals">
            {rivals.map((r) => (
              <li key={r.slot}>
                <button className={r.slot === rival.slot ? 'on' : ''} aria-pressed={r.slot === rival.slot} onClick={() => { sfx.tap(); setRivalSlot(r.slot); }}>
                  <span className="tcolors" aria-hidden="true">{clubById(r.team.club).colors.map((c) => <i key={c} style={{ background: COLOR_HEX[c] }} />)}</span>
                  <span>{r.name}</span>
                  <small>Stärke {teamStrength(r.team)}</small>
                </button>
              </li>
            ))}
          </ul>
          <p className="small">Du gegen {rival.name}: {record(duels[rival.slot] ?? NO_DUEL)}</p>
          <p className="small">{rival.name} gegen dich: {record(rival.against)}</p>
          <p className="muted small">Der Computer steuert die Mannschaft von {rival.name}. Danach gib das Handy weiter, dann ist {rival.name} dran.</p>
        </section>
      )}
      <WeatherPicker settings={settings} onSettings={onSettings} />
      <QualityPicker settings={settings} onSettings={onSettings} />
      <div className="startbar">
      <button
        className="btn primary big"
        onClick={() => {
          unlockSound();
          sfx.deal();
          setLast(null);
          setPlaying((['tag', 'abend', 'nacht'] as const)[Math.floor(Math.random() * 3)]);
        }}
      >
        Spiel starten
      </button>
      </div>
        </>
      )}

      {mode === 'pokal' && (
        <section className="pcard">
          <h2>{tour.beaten >= OPPONENTS.length ? 'Pokal gewonnen!' : 'Pokal-Tour'}</h2>
          <ol className="tour">
            {OPPONENTS.map((o, i) => (
              <li key={o.name}>
                <button disabled={!isUnlocked(tour, i)} className={i === index ? 'on' : ''} aria-pressed={i === index} onClick={() => { sfx.tap(); setChosen(i); }}>
                  <span className="tcolors" aria-hidden="true">{o.colors.map((c) => <i key={c} style={{ background: COLOR_HEX[c] }} />)}</span>
                  <span>{o.name}</span>
                  <small>{i < tour.beaten ? 'Besiegt' : i === tour.beaten ? 'Nächster Gegner' : 'Gesperrt'}</small>
                </button>
              </li>
            ))}
          </ol>
          <p className="muted small">{tour.wins} Siege, {tour.draws} Unentschieden, {tour.losses} Niederlagen, {tour.goals} Tore</p>
        </section>
      )}

      <section className="squad">
        <h2>Aufstellung</h2>
        <div className="minipitch">
          {team.lineup.map((id, i) => {
            const p = playerById(id)!;
            return (
              <button key={i} className="spot" style={{ left: `${SPOTS[i][0]}%`, top: `${SPOTS[i][1]}%` }} onClick={() => { unlockSound(); sfx.tap(); setSheet({ kind: 'player', slot: i }); }} aria-label={`${nameOf(team, id)}, ${POS_LABEL[LINEUP[i]]}, Stärke ${overall(team, id)}`}>
                <b style={{ background: COLOR_HEX[club.colors[0]], color: ['Weiß', 'Gelb', 'Hellblau', 'Grau', 'Orange'].includes(club.colors[0]) ? '#111' : '#fff', borderColor: COLOR_HEX[club.colors[1] ?? club.colors[0]] }}>{overall(team, id)}</b>
                <span>{lastName(nameOf(team, id))}</span>
              </button>
            );
          })}
        </div>
        <p className="muted small">Tippe auf einen Spieler, um seine Werte zu sehen, zu üben oder ihn auszutauschen.</p>
      </section>

      {sheet && sheet.kind !== 'player' && (
        <SheetBox title={sheet.kind === 'club' ? 'Dein Verein' : 'Gegner'} onClose={() => setSheet(null)}>
          <ClubList
            skip={sheet.kind === 'club' ? undefined : team.club}
            current={sheet.kind === 'club' ? team.club : foeId}
            onPick={(id) => {
              sfx.tap();
              if (sheet.kind === 'club') {
                if (id === foeId) setFoeId(team.club);
                if (id !== team.club) setTeam((t) => changeClub(t, id));
              } else setFoeId(id);
              setSheet(null);
            }}
          />
        </SheetBox>
      )}
      {sheet?.kind === 'player' && <PlayerSheet team={team} slot={sheet.slot} onTeam={setTeam} onDrill={(id) => practise(id, sheet.slot)} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** Spieler wählen, Übung wählen, loslegen */
function TrainingMenu({ team, slot, onSlot, onStart }: { team: Team; slot: number; onSlot: (i: number) => void; onStart: (id: DrillId) => void }) {
  const id = team.lineup[slot];
  const p = playerById(id)!;
  return (
    <section className="training">
      <p>Besser wird nur, wer übt. Je mehr Sterne du schaffst, desto mehr lernt dein Spieler.</p>
      <label className="rename">
        Wer trainiert?
        <select className="search" value={slot} onChange={(e) => onSlot(+e.target.value)}>
          {team.lineup.map((x, i) => <option key={x} value={i}>{nameOf(team, x)}, {POS_LABEL[LINEUP[i]]}, Stärke {overall(team, x)}</option>)}
        </select>
      </label>
      <ul className="drills">
        {DRILLS.map((d) => (
          <li key={d.id}>
            <button onClick={() => onStart(d.id)}>
              <strong className="display">{d.name}</strong>
              <span>{d.team ? d.gain : d.skills.map((s) => skillLabel(s, p.pos)).join(' und ')}</span>
              {!d.team && <b>{d.skills.map((s) => valueOf(team, id, s)).join(' / ')}</b>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SheetBox({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="sheet" onClose={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheetin">
        <header>
          <h2 className="display">{title}</h2>
          <button className="iconbtn" onClick={onClose} aria-label="Schließen">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function ClubList({ current, skip, onPick }: { current: string; skip?: string; onPick: (id: string) => void }) {
  return (
    <ul className="tour clublist">
      {CL_CLUBS.filter((c) => c.id !== skip).map((c) => (
        <li key={c.id}>
          <button className={c.id === current ? 'on' : ''} aria-pressed={c.id === current} onClick={() => onPick(c.id)}>
            <span className="tcolors" aria-hidden="true">{c.colors.map((x) => <i key={x} style={{ background: COLOR_HEX[x] }} />)}</span>
            <span>{c.name}</span>
            <small>{c.players.length} Spieler</small>
          </button>
        </li>
      ))}
    </ul>
  );
}

function PlayerSheet({ team, slot, onTeam, onDrill, onClose }: { team: Team; slot: number; onTeam: (f: (t: Team) => Team) => void; onDrill: (id: DrillId) => void; onClose: () => void }) {
  const [swap, setSwap] = useState(false);
  const [clubId, setClubId] = useState(team.club);
  const [q, setQ] = useState('');
  const id = team.lineup[slot];
  const p = playerById(id)!;
  const found = useMemo(() => {
    const pool = q.trim() ? CL_CLUBS.flatMap((c) => c.players).filter((x) => plain(nameOf(team, x.id)).includes(plain(q.trim()))) : clubById(clubId).players;
    return pool.filter((x) => (x.pos === 'TW') === (slot === 0)).slice(0, 60);
  }, [q, clubId, slot, team]);

  if (swap)
    return (
      <SheetBox title="Spieler auswählen" onClose={onClose}>
        <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name suchen" aria-label="Name suchen" />
        <select className="search" value={clubId} onChange={(e) => { setClubId(e.target.value); setQ(''); }} aria-label="Verein">
          {CL_CLUBS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <ul className="tour">
          {found.map((x) => (
            <li key={x.id}>
              <button className={x.id === id ? 'on' : ''} onClick={() => { sfx.deal(); onTeam((t) => setPlayer(t, slot, x.id)); setSwap(false); }}>
                <b className="pno">{overall(team, x.id)}</b>
                <span>{nameOf(team, x.id)}</span>
                <small>{q ? clubById(x.club).name : POS_LABEL[x.pos]}</small>
              </button>
            </li>
          ))}
        </ul>
        {!found.length && <p>Kein Spieler gefunden. Prüfe die Schreibweise.</p>}
      </SheetBox>
    );

  return (
    <SheetBox title={nameOf(team, id)} onClose={onClose}>
      <p className="playermeta">{clubById(p.club).name}, {POS_LABEL[p.pos]}{p.no ? `, Nummer ${p.no}` : ''}</p>
      <div className="rating display" key={overall(team, id)}>{overall(team, id)}</div>
      <ul className="skills">
        {SKILLS.map((s) => {
          const v = valueOf(team, id, s);
          return (
            <li key={s}>
              <span>{skillLabel(s, p.pos)}</span>
              <span className="bar"><i style={{ width: `${v}%` }} /></span>
              <b key={v}>{v}</b>
              <button className="btn train" disabled={v >= MAX_VALUE} onClick={() => onDrill(DRILL_FOR[s])} aria-label={`${skillLabel(s, p.pos)} üben`}>
                {v >= MAX_VALUE ? 'Voll' : 'Üben'}
              </button>
            </li>
          );
        })}
      </ul>
      <label className="rename">
        Name ändern
        <input className="search" key={id} defaultValue={nameOf(team, id)} maxLength={MAX_NAME} onBlur={(e) => { const v = e.target.value; onTeam((t) => renamePlayer(t, id, v)); }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      </label>
      <button className="btn ghost big" onClick={() => setSwap(true)}>Anderen Spieler einsetzen</button>
    </SheetBox>
  );
}
