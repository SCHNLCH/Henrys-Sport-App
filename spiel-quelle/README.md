# Fußball Deal (Prototyp 1)

Mobile Web-App (React + Vite + TypeScript), Spieler gegen KI auf einem Gerät.

```
npm install
npm run dev     # Spiel starten, im Handy-Browser über die angezeigte Netzwerk-Adresse
npm test        # Unit-Tests der Spiellogik
npm run e2e     # Browser-Durchlauf (siehe TESTPLAN.md)
npm run build   # fertige Dateien in dist/
```

- `src/game/`: Spiellogik als reine Funktionen mit Tests (Parser, Deal, Auktion, Wertung, KI, Profil)
- `src/game/config.ts`: alle [ANNAHME]-Regeln als Konstanten (Budget, Koffer, No Deals, KI-Stärke …)
- `src/ui/`: Screens (I'm, Deal, Points)
- `src/data/clubs.json`: erfundene Vereine, Sponsoren, Ausrüster, Farben (gebaut mit `tools/build-vereine.py`)
- `docs/QUELLEN.md`: Quellen und Lizenzen der Figuren und Bewegungen
- `tools/build-human.py`: baut die Figurendaten neu (nur nötig, wenn sich Modell oder Bewegungen ändern)
