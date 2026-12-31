import { useState } from 'react';
import { CLUBS, REGIONS } from '../game/data';
import { ColorChips } from './colors';
import { Crest, Sign } from './Jersey';

/** Nachschlagen, was zusammengehört: Die Vereine sind erfunden, also muss man sie kennenlernen können */
export function ClubBook() {
  const [open, setOpen] = useState(false);
  return (
    <details className="clubbook" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Vereinsbuch: Was gehört zusammen?</summary>
      {open && (
        <>
          <p>Alle Vereine und Firmen sind erfunden. Der Sponsor passt immer zum Vereinsnamen, der Ausrüster zur Gegend.</p>
          {REGIONS.map(({ gegend, ausruester }) => (
            <section key={gegend}>
              <h3><span>{gegend}</span><span className="cand"><Sign of={ausruester} />{ausruester}</span></h3>
              <ul>
                {CLUBS.filter((c) => c.gegend === gegend).map((c) => (
                  <li key={c.id}>
                    <Crest look={c} />
                    <strong>{c.name}</strong>
                    <span className="bsponsor"><Sign of={c.trikotsponsor} />{c.trikotsponsor}</span>
                    <span className="bcolors"><small>Heim</small><ColorChips colors={c.heimFarben} /><small>Auswärts</small><ColorChips colors={c.auswaertsFarben} /></span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </details>
  );
}
