import { QUALITIES, type Settings } from '../storage';

/** Grafik-Schalter: gilt ab dem nächsten Spiel */
export function QualityPicker({ settings, onSettings }: { settings: Settings; onSettings: (s: Settings) => void }) {
  return (
    <div className="opponent">
      <span>Grafik</span>
      <div className="seg" role="group" aria-label="Grafik">
        {QUALITIES.map(({ id, label }) => (
          <button key={id} className={`segbtn${settings.quality === id ? ' on' : ''}`} aria-pressed={settings.quality === id} onClick={() => onSettings({ ...settings, quality: id })}>{label}</button>
        ))}
      </div>
    </div>
  );
}
