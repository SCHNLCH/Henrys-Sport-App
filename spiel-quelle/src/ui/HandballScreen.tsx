import { useEffect, useState } from 'react';
import { HAND_SKILL } from '../game/handball';
import { addHandResult, HAND_TEAMS, handTeam } from '../game/handTeams';
import type { Difficulty } from '../game/config';
import { loadHandball, saveHandball, type Settings } from '../storage';
import { hex } from './colors';
import { Confetti } from './Confetti';
import { HandballMatch } from './HandballMatch';
import { Jersey } from './Jersey';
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

/** Handball: Farben wählen, Stärke wählen, spielen */
export function HandballScreen({ name, settings, onSettings }: Props) {
  const [rec, setRec] = useState(loadHandball);
  const [playing, setPlaying] = useState(false);
  const [pick, setPick] = useState<'mine' | 'foe'>('mine');
  const [last, setLast] = useState<{ text: string; won: boolean } | null>(null);
  useEffect(() => saveHandball(rec), [rec]);
  const mine = handTeam(rec.mine);
  const foe = handTeam(rec.foe);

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
    // gleiche Farben auf beiden Seiten: Die Teams tauschen
    setRec((r) => ({ ...r, [pick]: id, [other]: r[other] === id ? r[pick] : r[other] }));
  };
  const side = (who: 'mine' | 'foe') => (
    <button className={`clubpick handpick${pick === who ? ' on' : ''}`} aria-pressed={pick === who} onClick={() => setPick(who)}>
      <Jersey plain colors={handTeam(rec[who]).colors} team={who === 'mine' ? 'me' : 'ai'} />
      <strong>{who === 'mine' ? name : 'Gegner'}</strong>
      <small>{handTeam(rec[who]).name}</small>
    </button>
  );
  return (
    <div className="football handball">
      {last?.won && <Confetti />}
      {last && <p className={`lastresult display${last.won ? ' won' : ''}`} role="status">{last.text}</p>}
      <div className="versus big">
        {side('mine')}
        <span className="display">gegen</span>
        {side('foe')}
      </div>
      <div className="handcolors" role="group" aria-label={pick === 'mine' ? 'Deine Farben' : 'Farben des Gegners'}>
        {HAND_TEAMS.map((t) => (
          <button key={t.id} className={rec[pick] === t.id ? 'on' : ''} aria-pressed={rec[pick] === t.id} aria-label={t.name} onClick={() => choose(t.id)}>
            {t.colors.map((c) => <i key={c} style={{ background: hex(c) }} />)}
          </button>
        ))}
      </div>
      <div className="opponent">
        <span>Gegner</span>
        <div className="seg" role="group" aria-label="Stärke des Gegners">
          {LEVELS.map(([id, label]) => (
            <button key={id} className={`segbtn${settings.difficulty === id ? ' on' : ''}`} aria-pressed={settings.difficulty === id} onClick={() => onSettings({ ...settings, difficulty: id })}>{label}</button>
          ))}
        </div>
      </div>
      <div className="startbar"><button className="btn primary big" onClick={() => { unlockSound(); sfx.deal(); setLast(null); setPlaying(true); }}>Spiel starten</button></div>
      <p className="muted small">{rec.wins} {rec.wins === 1 ? 'Sieg' : 'Siege'}, {rec.draws} Unentschieden, {rec.losses} {rec.losses === 1 ? 'Niederlage' : 'Niederlagen'}, {rec.goals} Tore</p>
      <section className="pcard">
        <h2>So geht Handball</h2>
        <dl className="handrules">
          {RULES.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
