import { LIGHTS, WEATHER_TIP, WEATHERS } from '../game/weather';
import { useEffect, useState } from 'react';
import { loadLevel, loadMap, loadMeter, MAX_LEVEL, QUALITIES, saveLevel, saveMap, saveMeter, type Settings } from '../storage';

interface Props {
  settings: Settings;
  onSettings: (s: Settings) => void;
}
function Pick<T extends string>({ label, options, value, onPick }: { label: string; options: { id: T; label: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div className="opponent">
      <span>{label}</span>
      <div className="seg" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.id} className={`segbtn${value === o.id ? ' on' : ''}`} aria-pressed={value === o.id} onClick={() => onPick(o.id)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

/** Grafik-Schalter: gilt ab dem nächsten Spiel */
export function QualityPicker({ settings, onSettings }: Props) {
  const [level, setLevel] = useState(() => loadLevel());
  const [meter, setMeter] = useState(loadMeter);
  const [map, setMap] = useState(loadMap);
  // Regler gibt es im Spiel und im Account, Tasten 0 bis 7 in der Partie: alle zeigen denselben Stand
  useEffect(() => {
    const sync = () => {
      setLevel(loadLevel());
      setMeter(loadMeter());
      setMap(loadMap());
    };
    window.addEventListener('grafikstufe', sync);
    return () => window.removeEventListener('grafikstufe', sync);
  }, []);
  return (
    <>
      <Pick label="Grafik" options={QUALITIES} value={settings.quality} onPick={(quality) => onSettings({ ...settings, quality })} />
      <label className="opponent level">
        <span>Stufe {level}</span>
        <input type="range" min={0} max={MAX_LEVEL} step={1} value={level} aria-valuetext={`Stufe ${level}: ${LEVEL_NAMES[level]}`} onChange={(e) => saveLevel(Number(e.target.value))} />
      </label>
      <p className="muted small tip">{LEVEL_NAMES[level]}</p>
      <Pick label="Karte im Spiel" options={ON_OFF} value={map ? 'an' : 'aus'} onPick={(v) => saveMap(v === 'an')} />
      <Pick label="Messanzeige" options={ON_OFF} value={meter ? 'an' : 'aus'} onPick={(v) => saveMeter(v === 'an')} />
      {meter && <p className="muted small tip">Zeigt in der Partie, wie flüssig dein Handy die Grafik schafft.</p>}
    </>
  );
}
const ON_OFF: { id: 'aus' | 'an'; label: string }[] = [{ id: 'aus', label: 'Aus' }, { id: 'an', label: 'An' }];
const LEVEL_NAMES = ['Wie bisher, läuft auf jedem Handy', 'Neues Stadion', 'Echte Oberflächen', 'Tiefe Sonne und lange Schatten', 'Himmel und Dunst', 'Wolken', 'Pfützen und Spiegelungen bei Regen', 'Halme und Wasser spritzen beim Schuss'];

/** Wetter und Licht: fest gewählt oder langsam wechselnd */
export function WeatherPicker({ settings, onSettings }: Props) {
  return (
    <>
      <Pick label="Wetter" options={WEATHERS} value={settings.weather} onPick={(weather) => onSettings({ ...settings, weather })} />
      <p className="muted small tip">{WEATHER_TIP[settings.weather]}</p>
      <Pick label="Licht" options={LIGHTS} value={settings.light} onPick={(light) => onSettings({ ...settings, light })} />
    </>
  );
}
