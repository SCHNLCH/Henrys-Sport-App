# Fremde Bausteine

| Was | Quelle | Lizenz |
|---|---|---|
| Körper und Gesichter der Spieler | [MakeHuman](https://github.com/makehumancommunity/makehuman) (Grundmodell und Formen) | CC0 1.0, frei für jeden Zweck |
| Haut, Augen, Brauen, Frisuren, Stofffalten, Zuschauer | MakeHuman, Ubuntu-Paket `makehuman-data` 1.1.1 (Hautbilder, `short01/02/04`, `afro01`, `male_casualsuit06`, `female_casualsuit01`) | CC0 1.0. Die alten Dateiköpfe nennen noch AGPL; die aktuelle `LICENSE.md` von MakeHuman gibt alle Vorlagen (Texturen, Kleidung, Netze) unter CC0 frei, und die Hautbilder tragen den CC0-Stempel. Zugeschnitten: nur Kopf, Arme, Hände, Beine |
| Gehen, Traben, Laufen, Stehen, Schuss, Pass | CMU Graphics Lab Motion Capture Database, mocap.cs.cmu.edu, [BVH-Fassung von B. Hahne](https://github.com/una-dinosauria/cmu-mocap) | frei für Forschung und kommerzielle Projekte |

Verwendete Aufnahmen: 16_15, 16_35, 16_45, 82_08, 11_01 (Schuss), 10_01 (Pass).

Von CMU gewünschter Hinweis: The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

Trikots, Haare, Schuhe, Gesichtsfarben, Jubel, Grätsche und Parade sind selbst gebaut. `src/ui/match/human.json` entsteht mit `tools/build-human.py`.

## Zeichen auf Wappen und Trikots
Phosphor Icons (`@phosphor-icons/core` 2.1.1, gefüllte Fassung), MIT-Lizenz, Text in `src/data/ZEICHEN-LIZENZ.txt`. Vereine, Sponsoren und Ausrüster sind erfunden.

## Klänge
Alle Aufnahmen sind CC0 1.0 (frei für jeden Zweck, keine Nennung nötig). Geschnitten, gemischt und als MP3 in `src/audio` abgelegt.

| Klang | Aufnahme | Bezogen über |
|---|---|---|
| Tor, Raunen, Kurve, Anpfiff-Jubel | Stadion am Millerntor, „Sound Of Sankt Pauli“, von itmightgetloud: [829453](https://freesound.org/people/itmightgetloud/sounds/829453/), [829455](https://freesound.org/people/itmightgetloud/sounds/829455/), [829456](https://freesound.org/people/itmightgetloud/sounds/829456/) | [joepio/godot-crowd-sound](https://github.com/joepio/godot-crowd-sound) |
| Gesang ohne Worte | Stadion in Brasilien, 60.000 Leute, von felix.blume: [612131](https://freesound.org/people/felix.blume/sounds/612131/) | ebenda |
| „Ooh“ | Stadion, von Sandermotions: [494362](https://freesound.org/people/Sandermotions/sounds/494362/) | ebenda |
| Pfeife | Schiedsrichterpfeife, von SpliceSound: [218318](https://freesound.org/people/SpliceSound/sounds/218318/) | [dinklliks/chagai-yellow-card](https://github.com/dinklliks/chagai-yellow-card) |
| Schuss, Pass, Pfosten, Netz, Grätsche, Regen | Schläge, Schritte auf Gras, Stoff, Metall und Regen, aus mehreren Aufnahmen geschichtet (u. a. Kenney) | [CC0-Public-Domain-Sounds](https://github.com/lavenderdotpet/CC0-Public-Domain-Sounds) |

## Schriften
Saira und Saira Condensed, The Saira Project Authors, SIL Open Font License 1.1, aus den npm-Paketen `@fontsource-variable/saira` und `@fontsource/saira-condensed`. Lizenztext: `src/fonts/OFL.txt`.
