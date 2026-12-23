import { useCallback, useEffect, useState } from 'react';
import { applyMatchResult, type Profile } from './game/profile';
import type { Category, Mode, Outcome } from './game/types';
import { loadProfile, loadSettings, saveProfile, saveSettings, type Settings } from './storage';
import { NavBar, type Tab } from './ui/NavBar';
import { ProfileScreen } from './ui/ProfileScreen';
import { FootballScreen } from './ui/FootballScreen';
import { DealScreen } from './ui/DealScreen';
import { PointsScreen } from './ui/PointsScreen';
import { TitleScreen } from './ui/TitleScreen';
import { EMBED } from './embed';
import { setSound, sfx, unlockSound } from './ui/sound';

export default function App() {
  const [title, setTitle] = useState(!EMBED);
  const [tab, setTab] = useState<Tab>('fussball');
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const [settings, setSettings] = useState<Settings>(loadSettings);

  useEffect(() => saveProfile(profile), [profile]);
  useEffect(() => {
    saveSettings(settings);
    setSound(settings.sound);
  }, [settings]);

  const recordResult = useCallback((mode: Mode, category: Category, outcome: Outcome) => {
    setProfile((p) => applyMatchResult(p, mode, category, outcome));
  }, []);

  const screen = { playerName: profile.name, onResult: recordResult, settings, onSettings: setSettings };
  if (title) return <TitleScreen onStart={() => setTitle(false)} />;
  return (
    <div className={EMBED ? 'app embed' : 'app'}>
      <main className="screen">
        {/* Alle Screens bleiben gemountet, damit eine laufende Partie beim Tab-Wechsel erhalten bleibt */}
        <div hidden={tab !== 'fussball'}>
          <FootballScreen settings={settings} onSettings={setSettings} />
        </div>
        <div hidden={tab !== 'im'}>
          <ProfileScreen profile={profile} onChange={setProfile} settings={settings} onSettings={setSettings} />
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
