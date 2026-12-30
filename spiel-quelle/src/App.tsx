import { useCallback, useEffect, useState } from 'react';
import { applyMatchResult, type Profile } from './game/profile';
import type { Category, Mode, Outcome } from './game/types';
import { accountOf, autoSlot, type Account } from './game/accounts';
import { activate, loadAccounts, loadProfile, loadSession, loadSettings, saveAccounts, saveProfile, saveSession, saveSettings, type Settings } from './storage';
import { LoginScreen } from './ui/LoginScreen';
import { NavBar, type Tab } from './ui/NavBar';
import { ProfileScreen } from './ui/ProfileScreen';
import { FootballScreen } from './ui/FootballScreen';
import { HandballScreen } from './ui/HandballScreen';
import { DealScreen } from './ui/DealScreen';
import { PointsScreen } from './ui/PointsScreen';
import { TitleScreen } from './ui/TitleScreen';
import { EMBED } from './embed';
import { setSound, sfx, unlockSound } from './ui/sound';

export default function App() {
  const [title, setTitle] = useState(!EMBED);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [accounts, setAccounts] = useState<Account[]>(loadAccounts);
  const [slot, setSlot] = useState<number | null>(() => (accountOf(accounts, loadSession()) ? loadSession() : autoSlot(accounts)));

  useEffect(() => {
    saveSettings(settings);
    setSound(settings.sound);
  }, [settings]);
  const changeAccounts = (list: Account[]) => {
    saveAccounts(list); // sofort: Eine Sperre soll auch ein Neuladen überstehen
    setAccounts(list);
  };
  const login = (s: number | null) => {
    saveSession(s);
    setSlot(s);
  };

  if (title) return <TitleScreen onStart={() => setTitle(false)} />;
  if (slot === null) return <LoginScreen accounts={accounts} onAccounts={changeAccounts} onLogin={login} />;
  // Vor dem Aufbau der Spielseiten umschalten, sie lesen beim Start ihren Spielstand
  activate(slot);
  return <Game key={slot} slot={slot} accounts={accounts} onAccounts={changeAccounts} onLogout={() => login(null)} settings={settings} setSettings={setSettings} />;
}

interface GameProps {
  slot: number;
  accounts: Account[];
  onAccounts: (list: Account[]) => void;
  onLogout: () => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
}

/** Alles, was einem angemeldeten Spieler gehört */
function Game({ slot, accounts, onAccounts, onLogout, settings, setSettings }: GameProps) {
  const [tab, setTab] = useState<Tab>('fussball');
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  useEffect(() => saveProfile(profile), [profile]);

  const recordResult = useCallback((mode: Mode, category: Category, outcome: Outcome) => {
    setProfile((p) => applyMatchResult(p, mode, category, outcome));
  }, []);

  const screen = { playerName: profile.name, onResult: recordResult, settings, onSettings: setSettings };
  return (
    <div className={EMBED ? 'app embed' : 'app'}>
      <main className="screen">
        {/* Alle Screens bleiben gemountet, damit eine laufende Partie beim Tab-Wechsel erhalten bleibt */}
        <div hidden={tab !== 'fussball'}>
          <FootballScreen name={profile.name} slot={slot} accounts={accounts} settings={settings} onSettings={setSettings} />
        </div>
        <div hidden={tab !== 'handball'}>
          <HandballScreen name={profile.name} settings={settings} onSettings={setSettings} />
        </div>
        <div hidden={tab !== 'im'}>
          <ProfileScreen slot={slot} accounts={accounts} onAccounts={onAccounts} onLogout={onLogout} visible={tab === 'im'} profile={profile} onChange={setProfile} settings={settings} onSettings={setSettings} />
        </div>
        <div hidden={tab !== 'deal'} className="fill">
          <DealScreen {...screen} />
        </div>
        <div hidden={tab !== 'points'} className="fill">
          <PointsScreen {...screen} />
        </div>
      </main>
      <NavBar
        tab={tab}
        onTab={(t) => {
          unlockSound();
          sfx.tap();
          setTab(t);
        }}
      />
    </div>
  );
}
