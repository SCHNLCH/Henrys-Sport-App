# Henry Magic League

Fußball-, Handball- und NFL-Ergebnisse (American Football) für Henry. Läuft lokal im Handy, ohne Konto und ohne Server.

## Das Spiel (letzte Seite)
Die Seite „Spiel" ist ein eigenes 3D-Fußballspiel, 11 gegen 11. An echten Spielen, deren beide Vereine im Spiel vorkommen, steht außerdem der Knopf „Nachspielen".

- `spiel/`: das fertig gebaute Spiel, das die Webseite und die APK ausliefern
- `spiel-quelle/`: der Quelltext (React, Three.js). Nach Änderungen dort `npm install`, `npm test` und `npm run build:app` ausführen; das erneuert `spiel/`.

Die Spieler im Spiel sind erfunden. Es enthält keine echten Logos und keine Fotos. Herkunft der Figuren und Bewegungen: `spiel-quelle/docs/QUELLEN.md`.

## Webseite und App auf dem Startbildschirm
1. Im Repository: Settings → Pages → Source: **GitHub Actions**.
2. Reiter **Actions** → „Webseite veröffentlichen" läuft automatisch nach jedem Hochladen.
3. Die Adresse steht danach unter Settings → Pages (`https://DEINNAME.github.io/REPONAME/`).
4. Auf dem Handy in Chrome öffnen → Menü ⋮ → **App installieren**.

## APK (Android-App)
Die APK zeigt immer die veröffentlichte Webseite. Was auf `main` landet, erscheint deshalb automatisch in der App; eine neue APK ist dafür nicht nötig. Ohne Internet startet sie mit dem zuletzt geladenen Stand.

Bauen: Reiter **Actions** → „APK bauen" → **Run workflow**. Der Ablauf baut die APK und prüft sie im Emulator (`apk/pruefen.cjs`). Unter „Artifacts" steht danach `Henrys-Ergebnisse-APK`: entpacken, `app-debug.apk` aufs Handy, installieren. Jeder Bau ist anders signiert, deshalb vorher die alte App deinstallieren.
