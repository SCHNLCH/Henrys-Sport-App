import { useState } from 'react';
import { AVATARS, type Profile } from '../game/profile';
import type { Settings } from '../storage';
import { QualityPicker } from './QualityPicker';
import { SoundButton } from './SoundButton';
import { CATEGORY_LABEL, MODE_LABEL, type Category, type Mode } from '../game/types';

interface Props {
  profile: Profile;
  onChange: (p: Profile) => void;
  settings: Settings;
  onSettings: (s: Settings) => void;
}

const MODES: Mode[] = ['deal', 'points'];
const CATS: Category[] = ['jersey', 'crest', 'boot'];

export function ProfileScreen({ profile, onChange, settings, onSettings }: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.name);
  const pct = Math.min(100, (profile.streak / profile.streakGoal) * 100);
  const total = (m: Mode, k: 'wins' | 'losses') => CATS.reduce((a, c) => a + profile.stats[m][c][k], 0);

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
            <span>Freunde</span>
            <span>Streak</span>
          </div>
          {profile.friends.map((f) => (
            <div key={f.name} className="friend">
              <span>{f.name}</span>
              <span className="fstreak">{f.gamesTogether}</span>
            </div>
          ))}
          <small className="muted">Testdaten · Online-Freunde kommen später</small>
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
                const n = name.trim().slice(0, 20);
                if (n) onChange({ ...profile, name: n });
                setEditing(false);
              }}
            >
              <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={20} aria-label="Benutzername" />
              <button type="submit">OK</button>
            </form>
          ) : (
            <button className="uname" onClick={() => { setName(profile.name); setEditing(true); }}>
              {profile.name} ✎
            </button>
          )}
        </div>
      </section>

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
