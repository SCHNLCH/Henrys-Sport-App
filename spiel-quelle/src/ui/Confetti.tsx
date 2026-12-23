import { useMemo } from 'react';

const COLORS = ['#21E6FF', '#FF2D95', '#FFC83D', '#F4F7FF'];

/** Konfetti bei Sieg, nur CSS (bei "Bewegung reduzieren" ausgeblendet) */
export function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 48 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        dur: 1.8 + Math.random() * 1.4,
        rot: Math.random() * 720 - 360,
        drift: Math.random() * 80 - 40,
        color: COLORS[i % COLORS.length],
        w: 5 + Math.random() * 6,
      })),
    [],
  );
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <span
          key={i}
          style={
            {
              left: `${b.left}%`,
              background: b.color,
              width: b.w,
              height: b.w * 1.6,
              animationDelay: `${b.delay}s`,
              animationDuration: `${b.dur}s`,
              '--rot': `${b.rot}deg`,
              '--drift': `${b.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
