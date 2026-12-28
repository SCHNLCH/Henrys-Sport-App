# Grafikstufen 0 bis 7

Umschalten: Tasten 0 bis 7 in der Partie, Regler „Stufe“ unter Grafik oder `?level=5` in der Adresse. Vorgabe ist 7 (`TOP_LEVEL` in `src/storage.ts`). Schafft ein Gerät das nicht flüssig, geht das Spiel selbst in Zweierschritten herunter und merkt sich das (`saveAutoLevel`). Eine selbst gewählte Stufe bleibt unangetastet.
Spielregeln, Tempo und Steuerung sind auf allen Stufen gleich. Stufe 8 (Bewegungsunschärfe) und 9 (Farbabmischung) sind auf Wunsch entfallen.

| Stufe | Inhalt | Datei in `src/ui/match/levels/` |
|---|---|---|
| 0 | wie bisher, eigener Zeichenweg ohne HDR-Puffer | `../scene.ts` |
| 1 | Stadion, Tore, Ball, Stadt aus Bauteilen; ab hier HDR-Puffer mit Tiefentextur | `stadium.ts`, `world.ts` |
| 2 | Oberflächen aus gerechneten Höhenkarten | `shading.ts`, `stadium.ts` |
| 3 | Abendsonne, 3 Schattenkarten, lange Schatten aus der Höhenkarte | `sky.ts` |
| 4 | gerechneter Himmel und Dunst | `sky.ts`, `effects.ts` |
| 5 | Wolken, nachts flacher Nebel | `sky.ts` |
| 6 | nasser Platz mit Pfützen (nur Optik) | `effects.ts` |
| 7 | 3.000 Teilchen: Halme und Wasser bei Schuss, Grätsche, Parade und Aufprall. Laufende Spieler wirbeln nichts auf. | `particles.ts` |

## Bewusste Abweichungen von der Vorgabe
- Stufe 0 läuft nicht durch den HDR-Puffer: Durchsichtiges mischt sich dort anders, dann wäre sie nicht mehr bildgleich.
- Der Dunst ist viel dichter als 4-fach. In 4-facher Dichte ist er auf 100 m unsichtbar.
- Die Sonnenfarbe enthält zusätzlich Stadtdunst (`CITY`), sonst ist sie bei 22 Grad kaum warm.
- Der Spielzufall in echten Partien bleibt zufällig, fest ist er nur in der Aufzeichnung.

## Sonne
8 Richtungen in 14 und 22 Grad verglichen: nur aus Süden (über die niedrige Kurve) sind Ball und Spieler im Licht. Gewählt: 12 Grad nach Osten, 22 Grad hoch.

## Damit es auf dem Handy flüssig läuft
- Ziel sind 60 Bilder je Sekunde, 120-Hz-Schirme zeichnen nur jedes zweite Bild (Wärme).
- Die Welt wird mit rund 1 Million Bildpunkten gerechnet (Obergrenze 1,6), der letzte Durchgang schärft auf Schirmauflösung nach.
- `pace()` in `scene.ts` regelt: erst Auflösung bis 70 %, dann Schattenkarten, Zuschauer, Wolkenschritte, dann Auflösung bis 50 %. Bei ruhigem Lauf geht es wieder nach oben.
- Zuschauer, Sitze und Spieler haben gröbere Netze für die Ferne (`lod.ts`, `World.detail`), Ränge sind in 18-m-Stücke geteilt.
- Dunst und Wolken rechnen in halber Auflösung, der Spiegelstrahl nur dort, wo man ihn sieht.

## Figuren und Zuschauer
`tools/build-human.py` (mit `build-look.py`) baut `human.json`, `hair.json`, `fans.json` und `bilder/*.webp`. `looks.ts` lädt die Bilder vor dem Spiel. Haut und Trikot teilen sich ein Material: Bildhöhe über 1,5 heißt Haut (`SKIN_V`).
Zuschauer: rund 800 Dreiecke nah, 260 mittel, 50 fern. Ein volles Bild hat quer rund 1,7 Millionen Dreiecke.

## Vorbereitung und Messanzeige
`MatchScene.prepare()` baut die Welt hinter dem Ladebild auf, übersetzt alle Grafikprogramme im Hintergrund und zeichnet ein volles Bild. Im Spiel darf danach kein neues Programm mehr entstehen: `node tests/warm.cjs 7` (und `0`) muss „Neue Programme im Spiel: 0“ melden.
Die Messanzeige (Schalter unter der Stufe) rechnet in `src/game/meter.ts`. Vollständig ist sie in der Pause und nach dem Abpfiff. Sie schickt nichts ab.

## Prüfen
`npx vite --port 5173`, dann `node tests/levels.cjs --level 0,7 --at sprint,pass,schuss` und `node tests/fps.cjs`.
