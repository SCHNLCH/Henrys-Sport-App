export type Tab = 'fussball' | 'handball' | 'im' | 'deal' | 'points';

const PersonIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
);
const BallIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8l3.8 2.8-1.4 4.4H9.6l-1.4-4.4zM12 8V3.2M15.8 10.8l4.6-1.4M14.4 15.2l2.8 4M9.6 15.2l-2.8 4M8.2 10.8L3.6 9.4" />
  </svg>
);
/** Wurfarm mit Ball */
const HandIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="17.5" cy="5.5" r="3" />
    <circle cx="9" cy="7" r="2.2" />
    <path d="M14.6 7.4 12.5 11l-4.5.4-3.5 3M8.5 11.5l1 4.5-3 5M9.5 16l4.5 1.5 1 3.5" />
  </svg>
);
const CaseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3" y="7" width="18" height="13" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
);
const CoinsIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="7.5" cy="12" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="16.5" cy="12" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <text x="7.5" y="15" fontSize="7.5" textAnchor="middle" fill="currentColor" fontWeight="700">€</text>
    <text x="16.5" y="15" fontSize="7.5" textAnchor="middle" fill="currentColor" fontWeight="700">€</text>
  </svg>
);

const TABS: { id: Tab; label: string; icon: () => JSX.Element }[] = [
  { id: 'fussball', label: 'Fußball', icon: BallIcon },
  { id: 'handball', label: 'Handball', icon: HandIcon },
  { id: 'deal', label: 'Koffer', icon: CaseIcon },
  { id: 'points', label: 'Points', icon: CoinsIcon },
  { id: 'im', label: "I'm", icon: PersonIcon },
];

export function NavBar({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <nav className="navbar" aria-label="Hauptmenü">
      {TABS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          className={`navtab${tab === id ? ' active' : ''}`}
          aria-current={tab === id ? 'page' : undefined}
          onClick={() => onTab(id)}
        >
          <Icon />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
