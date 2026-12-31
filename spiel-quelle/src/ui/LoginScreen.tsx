import { useEffect, useState } from 'react';
import { accountOf, addAccount, canAdd, CAPTAIN, lockedFor, MAX_ACCOUNTS, pinOk, pinWrong, setPin, type Account } from '../game/accounts';
import { AVATARS, defaultProfile, MAX_NAME } from '../game/profile';
import { CL_CLUBS, clubById, newTeam } from '../game/team';
import { checkPin, hashPin } from '../pin';
import { loadProfile, loadTeam, saveProfile, saveTeam, wipe } from '../storage';
import { jerseyOf } from '../game/data';
import { JerseyView } from './JerseyCard';
import { NewPin, PinPad } from './PinPad';
import { sfx, unlockSound } from './sound';

interface Props {
  accounts: Account[];
  onAccounts: (list: Account[]) => void;
  onLogin: (slot: number) => void;
}
type Step = { kind: 'list' } | { kind: 'pin'; slot: number } | { kind: 'name' } | { kind: 'newpin'; name: string; avatar: string };

/** Umkleidekabine: Jeder Spieler hat sein Trikot am Haken */
export function LoginScreen({ accounts, onAccounts, onLogin }: Props) {
  const [step, setStep] = useState<Step>({ kind: 'list' });
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const go = (s: Step) => {
    unlockSound();
    sfx.tap();
    setError('');
    setStep(s);
  };

  if (step.kind === 'pin') {
    const { slot } = step;
    const a = accountOf(accounts, slot)!;
    const name = loadProfile(slot).name;
    const enter = (list: Account[]) => {
      onAccounts(list);
      sfx.deal();
      onLogin(slot);
    };
    if (!a.pin) return <Frame><NewPin title={`Neue PIN für ${name}`} onBack={() => go({ kind: 'list' })} onDone={async (p) => enter(setPin(accounts, slot, await hashPin(p)))} /></Frame>;
    return (
      <Frame>
        <PinPad
          title={`Hallo ${name}!`}
          hint="Gib deine PIN ein."
          error={error}
          wait={lockedFor(a, now)}
          onBack={() => go({ kind: 'list' })}
          onPin={async (p) => {
            if (await checkPin(p, a.pin!)) return enter(pinOk(accounts, slot));
            const t = Date.now();
            setNow(t);
            onAccounts(pinWrong(accounts, slot, t));
            setError('Diese PIN stimmt nicht.');
          }}
        />
        <p className="pinhelp">{slot === CAPTAIN ? 'PIN vergessen? Dann hilft nur, die Daten dieser App im Browser zu löschen. Alle Spielstände sind danach weg.' : `PIN vergessen? ${loadProfile(CAPTAIN).name} kann sie unter „I'm“ zurücksetzen.`}</p>
      </Frame>
    );
  }
  if (step.kind === 'name') return <Frame><NewPlayer taken={accounts.map((a) => loadProfile(a.slot).name)} onBack={() => go({ kind: 'list' })} onNext={(name, avatar) => go({ kind: 'newpin', name, avatar })} /></Frame>;
  if (step.kind === 'newpin')
    return (
      <Frame>
        <NewPin
          title={`PIN für ${step.name}`}
          onBack={() => go({ kind: 'name' })}
          onDone={async (p) => {
            const r = addAccount(accounts, await hashPin(p));
            if (!r) return go({ kind: 'list' });
            wipe(r.slot, accounts);
            saveProfile({ ...defaultProfile(), name: step.name, avatar: step.avatar }, r.slot);
            // Jeder startet mit einem anderen Verein, wechseln geht jederzeit
            const taken = accounts.map((a) => loadTeam(a.slot).club);
            saveTeam(newTeam((CL_CLUBS.find((c) => !taken.includes(c.id)) ?? CL_CLUBS[0]).id), r.slot);
            onAccounts(r.list);
            sfx.deal();
            onLogin(r.slot);
          }}
        />
      </Frame>
    );

  return (
    <Frame>
      <h1 className="display">Wer spielt?</h1>
      <ul className="lockers">
        {accounts.map(({ slot }) => {
          const p = loadProfile(slot);
          const club = clubById(loadTeam(slot).club);
          return (
            <li key={slot}>
              <button onClick={() => go({ kind: 'pin', slot })}>
                <JerseyView j={jerseyOf(club.id)} />
                <strong>{p.name}</strong>
                <small>{club.name}</small>
              </button>
            </li>
          );
        })}
        {canAdd(accounts) && (
          <li>
            <button className="free" onClick={() => go({ kind: 'name' })}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              <strong>Neuer Spieler</strong>
              <small>{MAX_ACCOUNTS - accounts.length === 1 ? 'Noch 1 Platz frei' : `Noch ${MAX_ACCOUNTS - accounts.length} Plätze frei`}</small>
            </button>
          </li>
        )}
      </ul>
    </Frame>
  );
}

const Frame = ({ children }: { children: React.ReactNode }) => <main className="login">{children}</main>;

function NewPlayer({ taken, onNext, onBack }: { taken: string[]; onNext: (name: string, avatar: string) => void; onBack: () => void }) {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[(taken.length * 3) % AVATARS.length]);
  const n = name.trim();
  const used = taken.some((t) => t.toLowerCase() === n.toLowerCase());
  return (
    <form className="newplayer" onSubmit={(e) => { e.preventDefault(); if (n && !used) onNext(n, avatar); }}>
      <h1 className="display">Neuer Spieler</h1>
      <label className="rename">
        Dein Spitzname
        <input className="search" value={name} maxLength={MAX_NAME} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </label>
      <p role="status">{used ? 'Den Namen gibt es hier schon. Nimm einen anderen.' : 'Ein Spitzname reicht, nicht dein voller Name.'}</p>
      <div className="avatars" role="group" aria-label="Dein Bild">
        {AVATARS.map((a) => <button type="button" key={a} className={a === avatar ? 'on' : ''} aria-pressed={a === avatar} onClick={() => { sfx.tap(); setAvatar(a); }}>{a}</button>)}
      </div>
      <button className="btn primary big" disabled={!n || used}>Weiter zur PIN</button>
      <button type="button" className="btn ghost big" onClick={onBack}>Zurück</button>
    </form>
  );
}
