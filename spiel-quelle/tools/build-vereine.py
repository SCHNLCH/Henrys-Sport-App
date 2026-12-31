# Baut src/data/clubs.json und src/data/zeichen.json: die erfundene Vereinswelt des Spiels.
# Aufruf: python3 tools/build-vereine.py <Ordner mit den Zeichen (@phosphor-icons/core, assets/fill)>
# Regel: keine echten Vereine, Sponsoren oder Ausrüster, auch nicht angelehnt. Der Sponsor passt als Rätsel zum Vereinsnamen, der Ausrüster zur Gegend.
import json, os, re, sys
WELT = {'Küste': ('Plitschonk', 'waves'), 'Wald': ('Wurzopp', 'leaf'), 'Berge': ('Kraxlonk', 'mountains'), 'Hitze': ('Glühwumm', 'flame'), 'Himmel': ('Fluffonk', 'cloud'), 'Technik': ('Kurbelonk', 'gear-six')}
# Welt | id | Kürzel | Name | Heim | Auswärts | Muster | Schild | Zeichen | Sponsor | sein Zeichen | Stil
V = '''
Küste|krb|KRH|Krabbenhafen|Koralle Marine|Creme Koralle|ringe|rund|shrimp|Schlickburger|hamburger|0
Küste|ank|AKB|Ankerbucht|Marine Türkis|Weiß Marine|schaerpe|spitz|anchor|Knotenknurps|lifebuoy|1
Küste|leu|LTN|Leuchtturm Nordsand|Weiß Koralle|Marine Gelb|ringe|breit|lighthouse|Blinkebold|lightbulb|2
Küste|seg|SGW|Segelwinder|Türkis Weiß|Orange Marine|haelften|spitz|sailboat|Flatterwumms|wind|0
Küste|ins|INK|Inselkicker|Gelb Türkis|Lila Creme|winkel|rund|island|Kokosmotzka|coffee|2
Küste|tro|TRP|Tropfenstein|Hellblau Marine|Koralle Weiß|verlauf|spitz|drop|Pfützenplopp|boot|1
Wald|eic|EIC|Eichelwald|Braun Limette|Creme Grün|streifen|breit|acorn|Nussknurpsel|cookie|0
Wald|tan|TNG|Tannengrund|Grün Creme|Weinrot Creme|nadel|spitz|tree-evergreen|Harzheini|jar|1
Wald|tat|TZB|Tatzenberg|Braun Orange|Weiß Braun|punkte|rund|paw-print|Honigtapser|jar-label|2
Wald|kae|KFH|Käferheide|Weinrot Schwarz|Limette Schwarz|punkte|rund|bug-beetle|Krabbelkutscho|bus|0
Wald|far|FAR|Farnschlucht|Limette Marine|Lila Weiß|schaerpe|spitz|leaf|Schleichpostel|envelope|2
Wald|fal|FLW|Falterwiese|Lila Koralle|Gelb Lila|haelften|breit|butterfly|Blütenblubb|flower|1
Berge|gle|GLS|Gletscherspalt|Hellblau Lila|Orange Weiß|zacken|spitz|snowflake|Zapfenschleck|ice-cream|0
Berge|gip|GPF|Gipfelsturm|Grau Koralle|Marine Weiß|winkel|breit|mountains|Jodelrassel|alarm|1
Berge|law|LAW|Lawinental|Weiß Petrol|Schwarz Petrol|verlauf|rund|cloud-snow|Schippenfritz|shovel|2
Berge|mur|MRM|Murmelstein|Creme Weinrot|Petrol Creme|ringe|spitz|diamond|Glupschino|eyeglasses|0
Berge|nor|NDL|Nordlichter|Marine Lila Limette|Weiß Lila|verlauf|rund|star-four|Schnarchsocko|sock|2
Berge|hue|HTK|Hüttenkoller|Braun Creme|Hellblau Braun|streifen|breit|house-line|Käsezieho|cheese|1
Hitze|glu|GLN|Glutnest|Orange Schwarz|Türkis Schwarz|verlauf|spitz|flame|Löschblubb|fire-extinguisher|0
Hitze|kak|KAK|Kaktusfeld|Grün Pink|Creme Pink|nadel|rund|cactus|Piekspapp|bandaids|2
Hitze|wue|WSO|Wüstensonne|Gelb Koralle|Petrol Gelb|winkel|rund|sun|Schattolino|umbrella-simple|1
Hitze|fun|FKL|Funkenlager|Marine Orange|Creme Orange|schaerpe|breit|campfire|Stockbrotzel|bread|0
Hitze|pfe|PFS|Pfefferstadt|Rot Limette|Schwarz Limette|zacken|spitz|pepper|Milchmopsel|cow|2
Hitze|oas|OAS|Oasenhain|Creme Türkis|Weinrot Türkis|streifen|breit|tree-palm|Höckerkoffer|suitcase|1
Himmel|wol|WKS|Wolkenstadt|Hellblau Pink|Marine Pink|punkte|rund|cloud|Flauschkino|popcorn|0
Himmel|bli|BLZ|Blitzhausen|Gelb Lila|Schwarz Pink|zacken|spitz|lightning|Ploppstöpsel|ear|1
Himmel|mon|MKR|Mondkrater|Grau Marine|Creme Schwarz|punkte|rund|moon-stars|Traumzipfelo|bed|2
Himmel|rak|RKH|Raketenhügel|Weiß Orange|Petrol Orange|schaerpe|spitz|rocket|Helmwischel|sparkle|0
Himmel|ste|STS|Sternschnuppe|Marine Pink|Weiß Pink|verlauf|breit|shooting-star|Wunschzettula|scroll|2
Himmel|pap|PFL|Papierflieger|Türkis Pink|Weiß Türkis|winkel|spitz|paper-plane-tilt|Knickofalt|spiral|1
Technik|zah|ZRS|Zahnradstadt|Petrol Orange|Weiß Petrol|haelften|rund|gear-six|Öltröpfelo|gas-can|0
Technik|rob|ROB|Robotingen|Grau Limette|Schwarz Türkis|ringe|breit|robot|Akkuhappen|battery-charging|1
Technik|mag|MGN|Magnetberg|Rot Grau|Petrol Weiß|haelften|spitz|magnet|Schraubidrehs|screwdriver|2
Technik|dam|DMR|Dampfross|Weinrot Grau|Creme Weinrot|streifen|breit|train|Fensterguckel|ticket|1
Technik|lam|LMP|Lampenfieber|Gelb Petrol|Pink Petrol|nadel|rund|lightbulb|Dunkelguck|sunglasses|0
Technik|puz|PUZ|Puzzlingen|Pink Limette Weiß|Marine Limette|karo|spitz|puzzle-piece|Würfelpurzel|dice-five|2
'''
# Gegner der Pokal-Tour: Muster und Zeichen (Namen und Farben stehen in src/game/tour.ts)
POKAL = '''
Bolzplatzbande|streifen|breit|ping-pong|Schlickburger|Kurbelonk
Hafenkicker|ringe|spitz|boat|Knotenknurps|Plitschonk
Waldgeister|nadel|rund|ghost|Harzheini|Wurzopp
Dünenflitzer|winkel|spitz|sneaker|Schattolino|Glühwumm
Frostfüchse|zacken|rund|thermometer-cold|Zapfenschleck|Kraxlonk
Nebelkrähen|schaerpe|spitz|feather|Dunkelguck|Fluffonk
Vulkanelf|verlauf|breit|fire|Löschblubb|Glühwumm
Sternenjäger|punkte|spitz|planet|Wunschzettula|Fluffonk
'''
src = sys.argv[1]
icons, clubs, spons = {}, [], {}
def icon(n):
    svg = open(os.path.join(src, n + '-fill.svg')).read()
    icons[n] = ''.join(re.findall(r'<path d="([^"]+)"', svg))
    assert icons[n], n
    return n
for z in V.strip().splitlines():
    w, i, kurz, name, heim, aus, muster, schild, zeichen, sp, sz, stil = z.split('|')
    clubs.append(dict(id=i, kurz=kurz, name=name, gegend=w, ausruester=WELT[w][0], trikotsponsor=sp, heimFarben=heim.split(), auswaertsFarben=aus.split(), muster=muster, schild=schild, zeichen=icon(zeichen)))
    spons[sp] = dict(zeichen=icon(sz), stil=int(stil))
pokal = {}
for z in POKAL.strip().splitlines():
    n, m, s, i, sp, b = z.split('|'); assert sp in spons
    pokal[n] = dict(muster=m, schild=s, zeichen=icon(i), trikotsponsor=sp, ausruester=b)
d = dict(hinweis='Alles erfunden: Vereine, Sponsoren und Ausrüster gibt es nicht. Gebaut mit tools/build-vereine.py', clubs=clubs, sponsoren=spons, ausruester={b: dict(zeichen=icon(z)) for b, z in WELT.values()}, pokal=pokal)
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'data')
json.dump(d, open(os.path.join(here, 'clubs.json'), 'w'), ensure_ascii=False, indent=1)
json.dump(icons, open(os.path.join(here, 'zeichen.json'), 'w'), indent=0)
print(len(clubs), 'Vereine,', len(spons), 'Sponsoren,', len(icons), 'Zeichen')
