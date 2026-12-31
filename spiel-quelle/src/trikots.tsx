// Prüfbogen: alle Trikots nebeneinander (nur Entwicklung, kommt nicht in die fertige App)
import './styles.css';
import { createRoot } from 'react-dom/client';
import { CLUBS, jerseyOf } from './game/data';
import { opponentId, OPPONENTS } from './game/tour';
import { JerseyView } from './ui/JerseyCard';

const all = [...CLUBS.map((c) => [c.id, c.name]), ...OPPONENTS.map((o) => [opponentId(o), o.name])];
createRoot(document.getElementById('r')!).render(<>{all.map(([id, name]) => <div key={id}><JerseyView j={jerseyOf(id)} />{name}</div>)}</>);
