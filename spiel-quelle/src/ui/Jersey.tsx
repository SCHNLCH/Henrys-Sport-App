import { useId } from 'react';
import { hex, isDark } from './colors';

interface Props {
  colors?: string[];
  sponsor?: string;
  brand?: string;
  clubName?: string;
  kind?: 'heim' | 'auswaerts';
  /** wechselt, sobald ein Teil dazukommt: löst die "Landen"-Animation aus */
  pulseKey?: string | number;
  team?: 'me' | 'ai';
  /** nur Farben, kein Fragezeichen fürs fehlende Wappen */
  plain?: boolean;
}

const BODY = 'M30 8 L42 4 Q50 13 58 4 L70 8 L94 26 L83 41 L74 34 L74 96 L26 96 L26 34 L17 41 L6 26 Z';
const SLEEVE_L = 'M30 8 L6 26 L17 41 L26 34 Z';
const SLEEVE_R = 'M70 8 L94 26 L83 41 L74 34 Z';

/** Trikot nur aus Farbflächen und Text (keine Logos), mit 3D-Schattierung */
export function Jersey({ colors, sponsor, brand, clubName, kind, pulseKey, team, plain }: Props) {
  const uid = useId().replace(/:/g, '');
  const empty = !colors || colors.length === 0;
  const main = empty ? '#1a1d26' : hex(colors[0]);
  const second = empty ? '#1a1d26' : hex(colors[1] ?? colors[0]);
  const third = empty ? '#3a4152' : hex(colors[2] ?? colors[1] ?? colors[0]);
  const text = empty ? '#8b93a7' : isDark(main) ? '#ffffff' : '#111111';
  const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  return (
    <div className={`jstage ${team ?? ''}`}>
      <svg key={pulseKey} className="jersey" viewBox="0 0 100 104" role="img" aria-label="Trikot">
        <defs>
          {/* Licht von links oben, Schatten rechts: wirkt wie Stoff mit Volumen */}
          <linearGradient id={`shade${uid}`} x1="0" y1="0" x2="1" y2="0.3">
            <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.8" stopColor="#000" stopOpacity="0.18" />
            <stop offset="1" stopColor="#000" stopOpacity="0.42" />
          </linearGradient>
          <linearGradient id={`fold${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.3" />
          </linearGradient>
          <clipPath id={`clip${uid}`}>
            <path d={BODY} />
          </clipPath>
        </defs>
        <ellipse cx="50" cy="101" rx="26" ry="2.6" className="jshadow" />
        <path d={BODY} fill={main} />
        {!empty && <path d={SLEEVE_L} fill={second} />}
        {!empty && <path d={SLEEVE_R} fill={second} />}
        <g clipPath={`url(#clip${uid})`}>
          <rect x="0" y="0" width="100" height="100" fill={`url(#shade${uid})`} />
          <rect x="0" y="60" width="100" height="40" fill={`url(#fold${uid})`} />
          <path d="M38 40 Q44 70 36 96" stroke="#000" strokeOpacity="0.12" strokeWidth="3" fill="none" />
          <path d="M64 44 Q58 72 66 96" stroke="#fff" strokeOpacity="0.08" strokeWidth="3" fill="none" />
        </g>
        <path
          d={BODY}
          fill="none"
          stroke={empty ? '#3a4152' : 'rgba(255,255,255,0.35)'}
          strokeWidth="1.2"
          strokeDasharray={empty ? '3 2.5' : undefined}
        />
        <path d="M42 4 Q50 13 58 4" fill="none" stroke={third} strokeWidth="3.2" strokeLinecap="round" />
        {clubName ? (
          <g className="jpart">
            <path d="M55 19 h14 v8 q0 6 -7 9 q-7 -3 -7 -9 Z" fill="#fff" stroke="#111" strokeWidth="0.8" />
            <text x="62" y="28" fontSize="5.2" textAnchor="middle" fill="#111" fontWeight="800">
              {initials(clubName)}
            </text>
          </g>
        ) : !plain && (
          <text x="62" y="30" fontSize="8" textAnchor="middle" fill={text} opacity="0.5">?</text>
        )}
        {brand && (
          <text className="jpart" x="36" y="28" fontSize="5" textAnchor="middle" fill={text} fontWeight="700">
            {short(brand, 11)}
          </text>
        )}
        {sponsor && (
          <text
            className="jpart"
            x="50"
            y="57"
            fontSize={sponsor.length > 15 ? 4.6 : sponsor.length > 10 ? 6 : 8}
            textAnchor="middle"
            fill={text}
            fontWeight="800"
            fontStyle="italic"
          >
            {short(sponsor, 22)}
          </text>
        )}
        {kind && (
          <text className="jpart" x="50" y="88" fontSize="6" textAnchor="middle" fill={text} opacity="0.85" fontWeight="700">
            {kind === 'heim' ? 'Heim' : 'Auswärts'}
          </text>
        )}
      </svg>
    </div>
  );
}

/** Kürzel als Text-"Wappen" (kein echtes Logo) */
function initials(name: string): string {
  const words = name
    .replace(/[0-9.]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !['FC', 'SV', 'SC', 'VfL', 'VfB', 'TSG', 'FSV', 'RB', 'SpVgg', 'BSC'].includes(w));
  const core = words.length ? words : name.split(/\s+/);
  return core
    .slice(0, 3)
    .map((w) => w[0].toUpperCase())
    .join('');
}
