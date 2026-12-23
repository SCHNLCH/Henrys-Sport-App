# So testest du das Spiel

## 1. Automatisch (Computer, 2 Minuten)
```
npm install
npm test            # 60 Tests der Spielregeln (Wertung, Auktion, Deal, Eingaben, Profil)
npm run dev         # Spiel starten, Fenster offen lassen
npm run e2e         # in einem zweiten Terminal: spielt beide Modi inkl. Finale im Browser durch (ca. 3 Min.)
```
Für `npm run e2e` einmalig: `npm i -D playwright && npx playwright install chromium`.
Beide Modi gleichzeitig: `MODE=deal npm run e2e` und `MODE=points npm run e2e` in zwei Terminals.
Volle Grafik erzwingen: `?qualitaet=hoch` an die Adresse hängen.
Screenshots landen in `test-results/`.

## 2. Auf dem Handy
- **Ohne Installation:** den Artifact-Link öffnen (privat, nur für dich, bis du ihn teilst).
- **Aus dem Projekt:** `npm run dev` zeigt eine „Network“-Adresse (z. B. `http://192.168.0.12:5173`).
  Handy ins gleiche WLAN, Adresse im Handy-Browser öffnen.

## 3. Checkliste zum Selbertesten
| Was tun | Was soll passieren |
|---|---|
| Fußball: „Spiel starten“, gewinnen | Nächster Gegner wird freigeschaltet, bleibt nach Neuladen |
| Fußball: Spieler antippen, trainieren, neu laden | Wert steigt sofort und bleibt |
| Handy im Spiel quer drehen | Blick von der Seite, Joystick nach rechts läuft nach rechts |
| Pass spielen, Joystick loslassen | Empfänger ist sofort markiert und holt den Ball |
| Ohne Ball „Wechsel“ drücken | Nächster Spieler zum Ball ist markiert |
| Grafik auf „Sparsam“, Spiel starten, neu laden | Keine Schatten, weniger Publikum, Einstellung bleibt |
| Joystick weit ziehen | Spieler sprintet, goldener Ring wird leerer |
| Deal: Koffer öffnen, „No Deal“, nächsten Koffer öffnen | Zweiter Koffer wird automatisch angenommen |
| Deal: Im Chat „Koffer 3“ tippen | Koffer 3 geht auf |
| Deal: Koffer öffnen, den die KI schon hat | Geht nicht, der Koffer ist gesperrt |
| Points: im Chat „Ich biete 25“ | Meldung „Zu wenig Budget“ |
| Points: „Kannst du haben“ nach KI-Gebot | KI bekommt das Teil und zahlt ihr Gebot |
| Nach der Partie „Finale spielen“, dann „Anpfiff“ | 11 gegen 11 startet, Joystick und Knöpfe reagieren |
| Im Finale 5 Tore schießen | „Finale gewonnen“, +1 Punkt in der Endwertung |
| Im Finale „Schuss“ lang statt kurz drücken | Weißer Ring füllt sich, Schuss ist härter |
| Nach einem Tor | Wiederholung in Zeitlupe, Tippen überspringt sie |
| Im Finale kurz in eine andere App wechseln | Spiel steht auf Pause |
| Mitten in Deal oder Points die Seite neu laden | Partie geht weiter (ein laufendes Finale beginnt von vorn) |
| Ton im Profil oder in der Pause ausschalten | Alles still, auch nach Neuladen |
| Im Finale nichts tun | KI gewinnt, +1 Punkt für die KI |
| Partie mit Finale zu Ende spielen, Seite neu laden | Sieg/Niederlage steht im Profil |
| Name und Avatar im Profil ändern, neu laden | Bleibt gespeichert |
| Handy quer und hoch, kleines Handy | Nichts ragt seitlich raus |
| Handy-Einstellung „Bewegung reduzieren“ an | Keine Animationen mehr |

## 4. Mit Testspielern (Kinder ab 10)
Gib das Handy ohne Erklärung, schau nur zu und notiere:
- Verstehen sie ohne Hilfe, was „Deal“ und „No Deal“ heißt?
- Finden sie die Gebots-Münzen in Points?
- Wollen sie nach einer Partie **noch eine** spielen? (wichtigste Frage)
- Wo fragen sie nach, wo tippen sie daneben?

## Laufwege und Sport-App (23.12.2026)
- Unit-Tests: niemand steht herum (unter 5 % der Zeit), mindestens zwei freie Anspielstationen, Mitspieler pressen von selbst, der Ballführer dribbelt ohne Joystick weiter, schießt aber nie von selbst. Zusammen 60 Tests.
- Sport-App: letzte Seite öffnet das Spiel, „Nachspielen" übernimmt die Paarung, die automatische Aktualisierung bricht keine Partie ab, quer im Vollbild, offline nach dem ersten Besuch.

## Übungsspiele, Wetter, Querformat (23.12.2026)
Automatisch: `node tests/training.cjs elfmeter` (auch `parade`, `passen`, `zirkel`, `lauf`; mit `quer` im Querformat). Vorher `npx vite --port 5173` starten.
- [ ] Jede Übung einmal spielen: Ist sie schaffbar, aber nicht geschenkt?
- [ ] Mit null Sternen bleibt der Wert gleich, mit Sternen steigt er
- [ ] Regen, Schnee, Sonne je eine Partie: Merkt man den Unterschied am Ball?
- [ ] Handy während der Partie drehen (Drehsperre aus): Seitenkamera kommt von selbst
- [ ] Klang mit Kopfhörern anhören: Fans, Schuss, Pfosten, Regen

## Mehrere Spieler (23.12.2026)
Automatisch: `node tests/profile.cjs` (vorher `npx vite --port 5173`).
- [ ] „I'm“ öffnen, PIN festlegen, Mitspieler anlegen, Handy weitergeben
- [ ] Jeder trainiert, dann Duell gegeneinander: Merkt man die stärkere Mannschaft?
- [ ] App ganz schließen und öffnen: Es wird nach dem Spieler und der PIN gefragt
