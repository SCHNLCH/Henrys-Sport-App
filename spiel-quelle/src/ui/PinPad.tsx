import { useEffect, useRef, useState } from 'react';
import { PIN_LENGTH } from '../game/accounts';
import { sfx, unlockSound } from './sound';

interface Props {
  title: string;
  hint?: string;
  error?: string;
  /** Sperre nach zu vielen Versuchen, in Sekunden */
  wait?: number;
  onPin: (pin: string) => void;
  onBack: () => void;
}

/** Ziffernfeld. Ist die PIN vollständig, geht es ohne weiteren Knopf weiter. */
export function PinPad({ title, hint, error, wait = 0, onPin, onBack }: Props) {
  const [pin, setPin] = useState('');
  const off = wait > 0 || pin.length === PIN_LENGTH;
  const press = (d: string) => {
    if (off) return;
    unlockSound();
    sfx.tap();
    const next = pin + d;
    setPin(next);
    if (next.length < PIN_LENGTH) return;
    // kurz stehen lassen, damit man den letzten Punkt noch sieht
    setTimeout(() => {
      onPin(next);
      setPin('');
    }, 160);
  };
  const back = () => pin.length < PIN_LENGTH && setPin(pin.slice(0, -1));
  const keys = useRef({ press, back });
  keys.current = { press, back };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) keys.current.press(e.key);
      else if (e.key === 'Backspace') keys.current.back();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  return (
    <div className="pinpad">
      <h1 className="display">{title}</h1>
      <p className={error || wait ? 'pinerror' : ''} role="status">{wait ? `Zu oft falsch. Warte noch ${wait} Sekunden.` : error || hint}</p>
      <div className="pindots" role="img" aria-label={`${pin.length} von ${PIN_LENGTH} Ziffern eingegeben`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}
      </div>
      <div className="pinkeys">
        {'123456789'.split('').map((d) => <button key={d} disabled={wait > 0} onClick={() => press(d)}>{d}</button>)}
        <button className="soft" onClick={onBack}>Zurück</button>
        <button disabled={wait > 0} onClick={() => press('0')}>0</button>
        <button className="soft" disabled={wait > 0} onClick={back} aria-label="Letzte Ziffer löschen">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 5h12v14H8l-6-7zM12 9.5l5 5M17 9.5l-5 5" /></svg>
        </button>
      </div>
    </div>
  );
}

/** Neue PIN zweimal eingeben */
export function NewPin({ title, onDone, onBack }: { title: string; onDone: (pin: string) => void; onBack: () => void }) {
  const [first, setFirst] = useState('');
  const [error, setError] = useState('');
  return (
    <PinPad
      title={first ? 'Noch einmal' : title}
      hint={first ? 'Gib dieselbe PIN zur Kontrolle ein.' : 'Vier Ziffern, die du dir gut merkst. Verrate sie niemandem.'}
      error={error}
      onBack={() => (first ? setFirst('') : onBack())}
      onPin={(p) => {
        setError('');
        if (!first) setFirst(p);
        else if (p === first) onDone(p);
        else {
          setFirst('');
          setError('Das war nicht dieselbe PIN. Fang noch einmal an.');
        }
      }}
    />
  );
}
