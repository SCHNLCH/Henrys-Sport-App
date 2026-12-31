import { useEffect, useState } from 'react';
import { HAND_SKILL } from '../game/handball';
import { addHandResult, GUEST_MAX, HAND_TEAMS, handTeam } from '../game/handTeams';
import type { Difficulty } from '../game/config';
import { loadHandball, saveHandball, type Settings } from '../storage';
import { hex } from './colors';
import { Confetti } from './Confetti';
import { HandballMatch } from './HandballMatch';
import { jerseyOf, lookOf } from '../game/data';
import { Crest } from './Jersey';
import { JerseyView } from './JerseyCard';
import { SevenDuel } from './SevenDuel';
import { sfx, unlockSound } from './sound';

interface Props { name: string; settings: Settings; onSettings: (s: Settings) => void }
const LEVELS: [Difficulty, string][] = [['leicht', 'Leicht'], ['normal', 'Normal'], ['schwer', 'Schwer']];
const RULES: [string, string][] = [
  ['Drei Schritte, drei Sekunden', 'So lange darfst du den Ball halten. Danach prellt deine Figur von allein, aber nur einmal pro Ballbesitz.'],
  ['Der Torraum ist tabu', 'Nur der Torwart darf hinein. Spring vor der Linie ab und wirf, bevor du landest.'],
  ['Festmachen ist erlaubt', 'Von vorn gibt es nur Freiwurf an der gestrichelten Neun-Meter-Linie. Von hinten oder im Sprung gibt es eine Strafe.'],
  ['Strafen', 'Erst Gelb, dann zwei Minuten draußen, beim dritten Mal Rot. Wer eine klare Chance zerstört, schenkt dem Gegner einen Siebenmeter.'],
  ['Zeitspiel', 'Hebt der Schiedsrichter den Arm, hast du noch vier Pässe.'],
];

const SEVEN: [string, string][] = [
  ['Handy zwischen euch', 'Du spielst mit dem linken Feld, dein Mitspieler mit dem rechten. Beide gleichzeitig.'],
  ['Werfen', 'Nach dem Pfiff Finger aufs Feld, in die Ecke ziehen, loslassen. Wer länger ausholt, wirft schneller. Du hast drei Sekunden.'],
  ['Halten', 'Tipp in die Ecke, in die dein Torwart springen soll. Zu früh gesprungen? Dann ist die andere Ecke frei.'],
  ['Antäuschen', 'Zieh erst in eine Ecke und im letzten Moment in die andere.'],
  ['Wer gewinnt', 'Jeder hat fünf Würfe. Bei Gleichstand geht es Wurf um Wurf weiter.'],
];

/** Handball: Farben wählen, Stärke wählen, spielen */
export function HandballScreen({ name, settings, onSettings }: Props) {
  const [rec, setRec] = useState(loadHandball);
  const [mode, setMode] = useState<'partie' | 'sieben'>('partie');
  const [playing, setPlaying] = useState(false);
  const [pick, setPick] = useState<'mine' | 'foe'>('mine');
  const [last, setLast] = useState<{ text: string; won: boolean } | null>(null);
  useEffect(() => saveHandball(rec), [rec]);
  const mine = handTeam(rec.mine);
  const foe = handTeam(rec.foe);

  const guest = rec.guest.trim() || 'Gast';
  const seven = mode === 'sieben';

  if (playing && seven)
    return <SevenDuel teams={[mine, foe]} names={[name, guest]} sound={settings.sound} onSound={() => onSettings({ ...settings, sound: !settings.sound })} onDone={() => setPlaying(false)} />;
  if (playing)
    return (
      <HandballMatch
        mine={mine}
        foe={foe}
        skill={HAND_SKILL[settings.difficulty]}
        sound={settings.sound}
        onSound={() => onSettings({ ...settings, sound: !settings.sound })}
        onDone={(score, quit) => {
          setPlaying(false);
          const s: [number, number] = quit ? [score[0], Math.max(score[1], score[0] + 1)] : score;
          setRec((r) => addHandResult(r, s));
          setLast({ text: quit ? 'Aufgegeben' : `${score[0] > score[1] ? 'Sieg' : score[0] < score[1] ? 'Niederlage' : 'Unentschieden'}, ${score[0]}:${score[1]}`, won: !quit && score[0] > score[1] });
        }}
      />
    );
  const choose = (id: string) => {
    sfx.tap();
    const other = pick === 'mine' ? 'foe' : 'mine';
    // gleicher Verein auf beiden Seiten: Die Teams tauschen
    setRec((r) => ({ ...r, [pick]: id, [other]: r[other] === id ? r[pick] : r[other] }));
  };
  const side = (who: 'mine' | 'foe') => (
    <button className={`clubpick handpick${pick === who ? ' on' : ''}`} aria-pressed={pick === who} onClick={() => setPick(who)}>
      <JerseyView j={jerseyOf(rec[who])} team={who === 'mine' ? 'me' : 'ai'} />
      <strong>{who === 'mine' ? name : seven ? guest : 'Gegner'}</strong>
      <small>{handTeam(rec[who]).name}</small>
    </button>
  );
  return (
    <div className="football handball">
      {last?.won && <Confetti />}
      <div className="seg wide" role="group" aria-label="Spielart">
        {([['partie', 'Partie'], ['sieben', 'Siebenmeter zu zweit']] as const).map(([id, label]) => (
          <button key={id} className={`segbtn${mode === id ? ' on' : ''}`} aria-pressed={mode === id} onClick={() => { sfx.tap(); setMode(id); setLast(null); }}>{label}</button>
        ))}
      </div>
      {last && <p className={`lastresult display${last.won ? ' won' : ''}`} role="status">{last.text}</p>}
      <div className="versus big">
        {side('mine')}
        <span className="display">gegen</span>
        {side('foe')}
      </div>
      <div className="handcolors" role="group" aria-label={pick === 'mine' ? 'Dein Verein' : seven ? 'Verein des Mitspielers' : 'Verein des Gegners'}>
        {HAND_TEAMS.map((t) => (
          <button key={t.id} className={rec[pick] === t.id ? 'on' : ''} aria-pressed={rec[pick] === t.id} aria-label={t.name} onClick={() => choose(t.id)}>
            <Crest look={lookOf(t.id)!} />
          </button>
        ))}
      </div>
      {seven ? (
        <label className="guest">
          <span>Mitspieler</span>
          <input value={rec.guest} maxLength={GUEST_MAX} placeholder="Gast" autoComplete="off" enterKeyHint="done" onChange={(e) => setRec((r) => ({ ...r, guest: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        </label>
      ) : <div className="opponent">
        <span>Gegner</span>
        <div className="seg" role="group" aria-label="Stärke des Gegners">
          {LEVELS.map(([id, label]) => (
            <button key={id} className={`segbtn${settings.difficulty === id ? ' on' : ''}`} aria-pressed={settings.difficulty === id} onClick={() => onSettings({ ...settings, difficulty: id })}>{label}</button>
          ))}
        </div>
      </div>}
      <div className="startbar"><button className="btn primary big" onClick={() => { unlockSound(); sfx.deal(); setLast(null); setPlaying(true); }}>{seven ? 'Duell starten' : 'Spiel starten'}</button></div>
      {!seven && <p className="muted small">{rec.wins} {rec.wins === 1 ? 'Sieg' : 'Siege'}, {rec.draws} Unentschieden, {rec.losses} {rec.losses === 1 ? 'Niederlage' : 'Niederlagen'}, {rec.goals} Tore</p>}
      <section className="pcard">
        <h2>{seven ? 'So geht das Duell' : 'So geht Handball'}</h2>
        <dl className="handrules">
          {(seven ? SEVEN : RULES).map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
