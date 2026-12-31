import type { Difficulty } from '../game/config';
import { jerseyOf } from '../game/data';
import { ClubBook } from './ClubBook';
import { JerseyView } from './JerseyCard';

interface Props {
  title: string;
  intro: string;
  rules: string[];
  onStart: () => void;
  art: 'case' | 'coins';
  difficulty: Difficulty;
  onDifficulty: (d: Difficulty) => void;
}

const LEVELS: [Difficulty, string][] = [['leicht', 'Leicht'], ['normal', 'Normal'], ['schwer', 'Schwer']];

/** Startbildschirm eines Modus: KI-Stärke wählen und los */
export function Setup({ title, intro, rules, onStart, art, difficulty, onDifficulty }: Props) {
  return (
    <div className="setup">
      <div className="hero">
        <div className="heroart">
          <JerseyView j={jerseyOf('gle')} team="me" />
          {art === 'case' ? (
            <span className="herocase" aria-hidden="true">
              <span className="case-lid" />
              <span className="case-face"><span className="num">?</span></span>
            </span>
          ) : (
            <span className="herocoins" aria-hidden="true">
              <span className="coin">€</span>
              <span className="coin">€</span>
              <span className="coin">€</span>
            </span>
          )}
        </div>
        <h1 className="display">{title}</h1>
        <p className="lead">{intro}</p>
      </div>
      <ul className="rules">
        {rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <ClubBook />
      <div className="opponent">
        <span id={`lvl-${art}`}>Stärke der KI</span>
        <div className="seg" role="group" aria-labelledby={`lvl-${art}`}>
          {LEVELS.map(([id, label]) => (
            <button key={id} className={`segbtn${difficulty === id ? ' on' : ''}`} aria-pressed={difficulty === id} onClick={() => onDifficulty(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <button className="btn primary big" onClick={onStart}>
        Los geht's
      </button>
    </div>
  );
}
