/** Farbnamen aus clubs.json -> Farbwert  */
export const COLOR_HEX: Record<string, string> = {
  Rot: '#d62828',
  Weiß: '#ffffff',
  Grün: '#2a9d47',
  Schwarz: '#1c1c1c',
  Blau: '#1d4ed8',
  Gelb: '#facc15',
  Orange: '#f97316',
  Lila: '#7c3aed',
  Hellblau: '#7dd3fc',
  Braun: '#7c4a21',
  Grau: '#9ca3af',
  Pink: '#ec4899',
  Marine: '#17325f',
  Türkis: '#17b3a6',
  Koralle: '#ff6f5b',
  Creme: '#f4e8cb',
  Limette: '#b7e236',
  Petrol: '#0b5a67',
  Weinrot: '#7d1a34',
};
export const hex = (name: string): string => COLOR_HEX[name] ?? '#cccccc';

export function isDark(hexColor: string): boolean {
  const n = parseInt(hexColor.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 150;
}

export function ColorChips({ colors }: { colors: string[] }) {
  return (
    <span className="chips">
      {colors.map((c) => (
        <span key={c} className="chip" style={{ background: hex(c) }} title={c} />
      ))}
    </span>
  );
}
