import { CLUBS, lookOf } from '../game/data';
import { SLOT_LABEL, scoreJersey, type Candidate, type Jersey, type SlotId } from '../game/points';
import { ColorChips } from './colors';
import { Crest, Jersey as JerseySvg, Sign } from './Jersey';

export function JerseyView({ j, team }: { j: Jersey; team?: 'me' | 'ai' }) {
  return (
    <JerseySvg
      colors={j.farben?.colors}
      sponsor={j.trikotsponsor?.value}
      brand={j.ausruester?.value}
      club={j.wappen?.value}
      kind={j.trikotart ? (j.trikotart.value as 'heim' | 'auswaerts') : undefined}
      pulseKey={Object.keys(j).length}
      team={team}
    />
  );
}

export function CandidateLabel({ c }: { c: Candidate }) {
  const look = c.slot === 'wappen' ? lookOf(c.value) : undefined;
  return (
    <span className="cand">
      {look && <Crest look={look} />}
      {(c.slot === 'trikotsponsor' || c.slot === 'ausruester') && <Sign of={c.value} />}
      {c.colors && <ColorChips colors={c.colors} />}
      <span>{c.label}</span>
    </span>
  );
}

/** Liste der Bauteile eines Trikots */
export function PartsList({ j, order }: { j: Jersey; order: readonly SlotId[] }) {
  return (
    <ul className="parts">
      {order.map((slot) => (
        <li key={slot} className={j[slot] ? '' : 'empty'}>
          <span className="plabel">{SLOT_LABEL[slot].replace(' (Verein)', '')}</span>
          {j[slot] ? <CandidateLabel c={j[slot]!} /> : <span className="muted">fehlt noch</span>}
        </li>
      ))}
    </ul>
  );
}

/** Ergebnis-Wertung: Haken/Kreuz und Punkte pro Kombi */
export function ScoreCard({ name, j, extra, team, winner, bonus, goals }: { name: string; j: Jersey; extra?: string; team: 'me' | 'ai'; winner?: boolean; bonus?: number; goals?: number }) {
  const sc = scoreJersey(j, CLUBS);
  return (
    <div className={`pcard-player ${team}${winner ? ' winner' : ''}`}>
      <strong className="pname">{name}</strong>
      <JerseyView j={j} team={team} />
      <small className="muted">
        {sc.club?.name ?? 'kein Verein'}, {sc.kind === 'heim' ? 'Heim' : 'Auswärts'}
      </small>
      <ul className="checks">
        {sc.lines.map((l, i) => (
          <li key={l.slot} className={l.ok ? 'ok' : 'no'} style={{ animationDelay: `${0.4 + i * 0.25}s` }}>
            <span className="mark">{l.ok ? '✔' : '✘'}</span>
            <span className="clabel">{l.label.replace('Wappen + ', '')}</span>
            <b>+{l.points}</b>
          </li>
        ))}
        {bonus !== undefined && (
          <li className={bonus > 0 ? 'ok' : 'no'} style={{ animationDelay: '1.15s' }}>
            <span className="mark">{bonus > 0 ? '✔' : '✘'}</span>
            <span className="clabel">Finale ({goals ?? 0} Tore)</span>
            <b>+{bonus}</b>
          </li>
        )}
      </ul>
      <div className="bigscore">{sc.total + (bonus ?? 0)}</div>
      <small className="muted">Punkte{extra ? `, ${extra}` : ''}</small>
    </div>
  );
}
