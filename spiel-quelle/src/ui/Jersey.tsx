import { useId } from 'react';
import { lookOf, MAKERS, SPONSORS } from '../game/data';
import type { Look } from '../game/types';
import { hex, isDark } from './colors';
import { crest, maker, pattern, sponsor as sponsorParts, type Part } from './trikot';

interface Props {
  colors?: string[];
  sponsor?: string;
  brand?: string;
  /** Verein: bringt Wappen und Muster mit */
  club?: string;
  kind?: 'heim' | 'auswaerts';
  /** wechselt, sobald ein Teil dazukommt: löst die "Landen"-Animation aus */
  pulseKey?: string | number;
  team?: 'me' | 'ai';
  /** nur Farben, kein Fragezeichen fürs fehlende Wappen */
  plain?: boolean;
}

/** Formenliste als SVG */
export function Parts({ list }: { list: Part[] }) {
  const uid = useId();
  const clip = list.find((p) => 'd' in p && p.clip) as { clip?: string } | undefined;
  return (
    <>
      {clip && <clipPath id={`clip${uid}`}><path d={clip.clip} /></clipPath>}
      {list.map((p, i) =>
        'text' in p ? (
          <text key={i} x={p.x} y={p.y} dy="0.35em" fontSize={p.size} fill={p.fill} textAnchor={p.left ? 'start' : 'middle'} fontWeight="900" fontStyle={p.italic ? 'italic' : undefined} fontFamily="'Saira Condensed', 'Arial Narrow', sans-serif">{p.text}</text>
        ) : (
          <path key={i} d={p.d} fill={p.fill} opacity={p.o} clipPath={p.clip && `url(#clip${uid})`} transform={p.s !== undefined ? `translate(${p.x} ${p.y}) scale(${p.s})` : undefined} />
        ),
      )}
    </>
  );
}

export function Crest({ look }: { look: Look }) {
  return <svg className="crest" viewBox="0 0 100 101" aria-hidden="true"><Parts list={crest(look)} /></svg>;
}
/** Zeichen eines Sponsors oder Ausrüsters neben dem Namen */
export function Sign({ of }: { of: string }) {
  const p = sponsorParts(of, 0, 'currentColor', 'currentColor');
  const d = SPONSORS[of] ? p.find((x) => 'd' in x && x.s !== undefined) : MAKERS[of] ? maker(of, 10, 'currentColor')[0] : undefined;
  return d && 'd' in d ? <svg className="sign" viewBox="0 0 256 256" aria-hidden="true"><path d={d.d} fill="currentColor" /></svg> : null;
}

const TORSO = 'M68 18C75 15 81 13 85 10Q100 34 115 10C119 13 125 15 132 18C141 22 146 27 148 34C146 48 147 60 149 74C151 112 149 150 151 189Q100 200 49 189C51 150 49 112 51 74C53 60 54 48 52 34C54 27 59 22 68 18Z';
const SLEEVE = 'M68 18C55 22 44 28 37 37C26 53 16 70 8 88Q22 99 40 102C46 92 50 82 51 74C53 60 54 48 52 34C54 27 59 22 68 18Z';
const CUFF = 'M11 81L8 88Q22 99 40 102L43 95Q25 92 11 81Z';
const RIGHT = 'translate(200 0) scale(-1 1)';

/** Trikot mit Muster, Wappen, Sponsor und Ausrüster; Falten, Nähte und Licht lassen es wie Stoff wirken */
export function Jersey({ colors, sponsor, brand, club, kind, pulseKey, team, plain }: Props) {
  const uid = useId().replace(/:/g, '');
  const empty = !colors || colors.length === 0;
  const look = lookOf(club);
  const main = empty ? '#22252f' : hex(colors[0]);
  const second = empty ? '#1b1e27' : hex(colors[1] ?? colors[0]);
  const third = empty ? '#3a4152' : hex(colors[2] ?? colors[1] ?? colors[0]);
  const text = empty ? '#aab1c3' : isDark(main) ? '#ffffff' : '#111111';
  const muster = look && !empty ? look.muster : '';
  const v = look?.schild === 'spitz';
  const neck = v ? 'M85 10L100 36L115 10' : 'M85 10Q100 38 115 10';
  const sleeve = (
    <>
      <path d={SLEEVE} fill={muster === 'nadel' || muster === 'punkte' || muster === 'verlauf' ? main : second} />
      <path d={CUFF} fill={muster === 'nadel' || muster === 'punkte' || muster === 'verlauf' ? second : third === second ? main : third} />
    </>
  );
  const sleeveLight = (
    <>
      <path d="M52 34C44 48 36 66 30 98" stroke="#000" strokeOpacity="0.2" strokeWidth="6" fill="none" filter={`url(#soft${uid})`} />
      <path d="M44 38C34 50 26 66 20 84" stroke="#fff" strokeOpacity="0.22" strokeWidth="5" fill="none" filter={`url(#soft${uid})`} />
      <path d="M50 76C42 74 36 70 30 72M50 66C44 66 38 60 34 60" stroke="#000" strokeOpacity="0.2" strokeWidth="2.4" fill="none" filter={`url(#soft${uid})`} />
    </>
  );
  return (
    <div className={`jstage ${team ?? ''}`}>
      <svg key={pulseKey} className="jersey" viewBox="0 0 200 206" role="img" aria-label={look ? `Trikot ${look.name}` : 'Trikot'}>
        <defs>
          <linearGradient id={`shade${uid}`} x1="0" y1="0" x2="1" y2="0.15">
            <stop offset="0" stopColor="#000" stopOpacity="0.3" />
            <stop offset="0.16" stopColor="#fff" stopOpacity="0.12" />
            <stop offset="0.42" stopColor="#fff" stopOpacity="0.1" />
            <stop offset="0.7" stopColor="#000" stopOpacity="0.06" />
            <stop offset="1" stopColor="#000" stopOpacity="0.42" />
          </linearGradient>
          <pattern id={`mesh${uid}`} width="3" height="3" patternUnits="userSpaceOnUse">
            <circle cx="0.8" cy="0.8" r="0.42" fill="#000" opacity="0.16" /><circle cx="2.3" cy="2.3" r="0.42" fill="#fff" opacity="0.14" />
          </pattern>
          <filter id={`soft${uid}`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2" /></filter>
          <clipPath id={`torso${uid}`}><path d={TORSO} /></clipPath>
          <clipPath id={`arm${uid}`}><path d={SLEEVE} /></clipPath>
        </defs>
        <ellipse cx="100" cy="201" rx="52" ry="4" className="jshadow" />
        <path d="M85 10Q100 3 115 10Q114 24 100 30Q86 24 85 10Z" fill={second} />
        <path d="M85 10Q100 3 115 10Q114 24 100 30Q86 24 85 10Z" fill="#000" opacity="0.45" />
        {[undefined, RIGHT].map((t) => <g key={t ?? 'l'} transform={t}>{sleeve}<g clipPath={`url(#arm${uid})`}>{sleeveLight}<rect width="200" height="200" fill={`url(#mesh${uid})`} /></g></g>)}
        <path d={TORSO} fill={main} />
        <g clipPath={`url(#torso${uid})`}>
          {muster && <g transform="translate(45 6) scale(1.1 1.9)"><Parts list={pattern(muster, main, second, third)} /></g>}
          {/* Seiteneinsätze und Saum */}
          {!empty && <path d="M46 60C54 100 54 150 52 200H40V60ZM154 60C146 100 146 150 148 200H160V60Z" fill={second} />}
          {!empty && <path d="M40 182Q100 194 160 182V200H40Z" fill={third} opacity="0.9" />}
          <g filter={`url(#soft${uid})`} fill="none" strokeLinecap="round">
            <path d="M60 78C74 100 66 140 72 188M140 80C128 104 136 140 126 188" stroke="#000" strokeOpacity="0.22" strokeWidth="5" />
            <path d="M66 74C82 98 74 138 80 186M133 78C120 104 128 142 118 186" stroke="#fff" strokeOpacity="0.2" strokeWidth="4" />
            <path d="M54 150C78 160 98 150 122 164M146 128C130 138 120 134 106 140" stroke="#000" strokeOpacity="0.14" strokeWidth="4" />
            <path d="M70 24C78 34 80 44 78 56M130 24C122 34 120 44 122 56" stroke="#000" strokeOpacity="0.12" strokeWidth="4" />
          </g>
          <rect width="200" height="206" fill={`url(#mesh${uid})`} />
          <rect width="200" height="206" fill={`url(#shade${uid})`} />
        </g>
        {/* Nähte */}
        <path d="M68 18C59 22 54 27 52 34C54 48 53 60 51 74M132 18C141 22 146 27 148 34C146 48 147 60 149 74" fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="1" />
        <path d={neck} fill="none" stroke="#000" strokeOpacity="0.3" strokeWidth="8.5" strokeLinejoin="round" />
        <path d={neck} fill="none" stroke={third} strokeWidth="6.5" strokeLinejoin="round" />
        <path d={neck} fill="none" stroke="#fff" strokeOpacity="0.25" strokeWidth="1.2" strokeLinejoin="round" transform="translate(0 -1.6)" />
        <path d={`${TORSO}${SLEEVE}`} fill="none" stroke={empty ? '#5a6278' : 'rgba(255,255,255,0.22)'} strokeWidth="1.4" strokeDasharray={empty ? '6 5' : undefined} />
        {look ? (
          <g className="jpart"><g transform="translate(114 44) scale(0.27)"><Parts list={crest(look)} /></g></g>
        ) : !plain && (
          <text x="127" y="66" fontSize="20" textAnchor="middle" fill={text} opacity="0.55" fontWeight="800">?</text>
        )}
        {brand && <g className="jpart"><g transform="translate(72 62)"><Parts list={maker(brand, 25, text)} /></g></g>}
        {sponsor && <g className="jpart"><g transform="translate(100 101)"><Parts list={sponsorParts(sponsor, 78, text, main, muster)} /></g></g>}
        {kind && (
          <text className="jpart" x="100" y="168" fontSize="13" textAnchor="middle" fill={text} opacity="0.85" fontWeight="700">{kind === 'heim' ? 'Heim' : 'Auswärts'}</text>
        )}
      </svg>
    </div>
  );
}
