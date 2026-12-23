import { LIGHTS, WEATHER_TIP, WEATHERS } from '../game/weather';
import { QUALITIES, type Settings } from '../storage';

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
  return <Pick label="Grafik" options={QUALITIES} value={settings.quality} onPick={(quality) => onSettings({ ...settings, quality })} />;
}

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
