import { useMemo, useState } from 'react';
import { accountOf, CAPTAIN, MAX_ACCOUNTS, NO_DUEL, removeAccount, resetPin, setPin, type Account } from '../game/accounts';
import { hashPin } from '../pin';
import { NewPin } from './PinPad';
import { AVATARS, MAX_NAME, type Profile } from '../game/profile';
import { loadDuels, loadProfile, wipe, type Settings } from '../storage';
import { QualityPicker } from './QualityPicker';
import { SoundButton } from './SoundButton';
import { CATEGORY_LABEL, MODE_LABEL, type Category, type Mode } from '../game/types';

interface Props {
  slot: number;
  accounts: Account[];
  onAccounts: (list: Account[]) => void;
  onLogout: () => void;
  /** Seite gerade zu sehen: dann Duelle frisch lesen */
  visible: boolean;
  profile: Profile;
  onChange: (p: Profile) => void;
  settings: Settings;
  onSettings: (s: Settings) => void;
}

const MODES: Mode[] = ['deal', 'points'];
const CATS: Category[] = ['jersey', 'crest', 'boot'];

export function ProfileScreen({ slot, accounts, onAccounts, onLogout, visible, profile, onChange, settings, onSettings }: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.name);
  const [pinOpen, setPinOpen] = useState(false);
  const duels = useMemo(() => loadDuels(slot), [slot, visible, accounts]);
  const mates = accounts.filter((a) => a.slot !== slot);
  const pct = Math.min(100, (profile.streak / profile.streakGoal) * 100);
  const total = (m: Mode, k: 'wins' | 'losses') => CATS.reduce((a, c) => a + profile.stats[m][c][k], 0);

  if (pinOpen)
    return (
      <div className="login inside">
        <NewPin title="Deine neue PIN" onBack={() => setPinOpen(false)} onDone={async (p) => { onAccounts(setPin(accounts, slot, await hashPin(p))); setPinOpen(false); }} />
      </div>
    );

  return (
    <div className="profile">
      <div className="phead">
        <h1 className="display ptitle">Dein Account</h1>
        <SoundButton on={settings.sound} onToggle={() => onSettings({ ...settings, sound: !settings.sound })} />
      </div>

      <QualityPicker settings={settings} onSettings={onSettings} />

      <section className="pcard top">
        <div className="friends">
          <div className="fhead">
            <span>Duelle</span>
            <span>Siege</span>
          </div>
          {mates.map((a) => (
            <div key={a.slot} className="friend">
              <span>{loadProfile(a.slot).name}</span>
              <span className="fstreak">{(duels[a.slot] ?? NO_DUEL).wins}</span>
            </div>
          ))}
          {!mates.length && <small className="muted">Noch spielst du hier allein.</small>}
        </div>
        <div className="meblock">
          <button
            className="avatar"
            aria-label="Avatar wechseln"
            title="Avatar wechseln"
            onClick={() =>
              onChange({ ...profile, avatar: AVATARS[(AVATARS.indexOf(profile.avatar) + 1) % AVATARS.length] })
            }
          >
            {profile.avatar}
          </button>
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const n = name.trim().slice(0, MAX_NAME);
                if (n) onChange({ ...profile, name: n });
                setEditing(false);
              }}
            >
              <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={MAX_NAME} aria-label="Benutzername" />
              <button type="submit">OK</button>
            </form>
          ) : (
            <button className="uname" onClick={() => { setName(profile.name); setEditing(true); }}>
              {profile.name} ✎
            </button>
          )}
        </div>
      </section>

      <Players slot={slot} accounts={accounts} onAccounts={onAccounts} onLogout={onLogout} onPin={() => setPinOpen(true)} />

      <section className="pcard">
        <h2>Gewonnene / verlorene Spiele</h2>
        <table className="stats">
          <thead>
            <tr>
              <th></th>
              {MODES.map((m) => (
                <th key={m}>{MODE_LABEL[m]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CATS.map((c) => (
              <tr key={c}>
                <th>{CATEGORY_LABEL[c]}</th>
                {MODES.map((m) => {
                  const r = profile.stats[m][c];
                  return (
                    <td key={m}>
                      <span className="w">{r.wins} S</span> / <span className="l">{r.losses} N</span>
                      {r.draws > 0 && <span className="muted"> / {r.draws} U</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="sum">
              <th>Gesamt</th>
              {MODES.map((m) => (
                <td key={m}>
                  <span className="w">{total(m, 'wins')} S</span> / <span className="l">{total(m, 'losses')} N</span>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <small className="muted">S = Siege, N = Niederlagen, U = Unentschieden. Wappen und Schuh kommen später.</small>
      </section>

      <section className="pcard">
        <h2>Mein Streak</h2>
        <div className="streakrow">
          <span>Siege in Folge: <b>{profile.streak}</b></span>
          <span className="muted small">Rekord: {profile.bestStreak}</span>
        </div>
        <div className="progress" role="progressbar" aria-valuenow={profile.streak} aria-valuemax={profile.streakGoal}>
          <div style={{ width: `${pct}%` }} />
        </div>
        <div className="streakrow small">
          <span>{profile.streak}</span>
          <span>Ziel {profile.streakGoal}</span>
        </div>
      </section>
      <small className="muted credits">Figuren: MakeHuman (CC0). Bewegungen: mocap.cs.cmu.edu, gefördert durch NSF EIA-0196217.</small>
    </div>
  );
}

/** Mitspieler auf diesem Handy. Nur der Kapitän (Platz 1) darf PINs zurücksetzen und Spieler entfernen. */
function Players({ slot, accounts, onAccounts, onLogout, onPin }: Pick<Props, 'slot' | 'accounts' | 'onAccounts' | 'onLogout'> & { onPin: () => void }) {
  const [sure, setSure] = useState<string | null>(null);
  const hasPin = !!accountOf(accounts, slot)?.pin;
  const twice = (key: string, run: () => void) => () => {
    if (sure === key) run();
    setSure(sure === key ? null : key);
  };
  return (
    <section className="pcard players">
      <h2>Spieler auf diesem Handy</h2>
      {!hasPin ? (
        <>
          <p>Bis zu {MAX_ACCOUNTS} Spieler können hier ihr eigenes Profil haben. Leg zuerst deine PIN fest, damit niemand deinen Spielstand ändert.</p>
          <button className="btn primary" onClick={onPin}>PIN festlegen</button>
        </>
      ) : (
        <>
          {slot === CAPTAIN && accounts.length > 1 && (
            <ul>
              {accounts.filter((a) => a.slot !== slot).map((a) => (
                <li key={a.slot}>
                  <strong>{loadProfile(a.slot).name}</strong>
                  {a.pin ? <button className="btn ghost" onClick={twice(`pin${a.slot}`, () => onAccounts(resetPin(accounts, a.slot)))}>{sure === `pin${a.slot}` ? 'Wirklich?' : 'PIN löschen'}</button> : <small>wählt neue PIN</small>}
                  <button className="btn ghost" onClick={twice(`weg${a.slot}`, () => { const left = removeAccount(accounts, a.slot); wipe(a.slot, left); onAccounts(left); })}>{sure === `weg${a.slot}` ? 'Wirklich?' : 'Entfernen'}</button>
                </li>
              ))}
            </ul>
          )}
          <button className="btn primary" onClick={onLogout}>{accounts.length > 1 ? 'Spieler wechseln' : 'Mitspieler anlegen'}</button>
          <button className="btn ghost" onClick={onPin}>PIN ändern</button>
        </>
      )}
      <small className="muted">Alles bleibt auf diesem Handy. Die PIN schützt vor neugierigen Mitspielern, nicht vor Computer-Profis.</small>
    </section>
  );
}
