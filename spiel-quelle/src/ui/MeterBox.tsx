import { useEffect, useState, type RefObject } from 'react';
import type { Meter } from '../game/meter';
import type { MatchScene } from './match/scene';

interface Props {
  meter: Meter;
  scene: RefObject<MatchScene | null>;
  /** Millisekunden vom Öffnen bis zum fertigen Stadion */
  startMs: number;
  /** alles zeigen (Pause, Abpfiff); während des Spiels nur das Wichtigste */
  full: boolean;
}
const n = (v: number, digits = 0) => v.toFixed(digits).replace('.', ',');

/** Messanzeige während der Partie, zum Abfotografieren. Verlässt das Handy nicht. */
export function MeterBox({ meter, scene, startMs, full }: Props) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  const r = meter.read();
  const s = scene.current?.stats();
  return (
    <div className={`meter${full ? ' full' : ''}`} aria-hidden="true">
      {r && <b>{n(r.now)} Bilder/s</b>}
      {full && r && <span>99 % der Bilder unter {n(r.slow)} ms</span>}
      {r && <span>Hänger {r.hitches}, längster {n(r.longest)} ms</span>}
      {full && r && <span>1. Minute {n(r.first)}{r.last === null ? '' : `, letzte ${n(r.last)}`}</span>}
      {s && <span>Stufe {s.level}, {s.w} × {s.h} ({n(s.share * 100)} %)</span>}
      {full && <span>Aufbau {n(startMs / 1000, 1)} s{r ? `, gemessen ${n(r.seconds)} s` : ''}</span>}
      {full && s && <span>{s.gpu}</span>}
    </div>
  );
}
