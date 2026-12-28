/** Läuft das Spiel als letzte Seite in Henrys Sport-App? Dann ohne Titelbild und mit der Menüleiste oben. */
export const EMBED = new URLSearchParams(location.search).has('app') && window.parent !== window;

/** Der Sport-App sagen, ob gerade eine Partie läuft: Dann blendet sie ihr Menü aus */
export function tellApp(playing: boolean) {
  if (EMBED) window.parent.postMessage({ spiel: playing ? 'an' : 'aus' }, location.origin);
}

/** Ganzer Bildschirm ohne Statuszeile und Randstreifen. Geht nur direkt nach einem Tipp, deshalb bei jedem Anpfiff und Weiterspielen. */
export function askFull() {
  if (EMBED) window.parent.postMessage({ spiel: 'voll' }, location.origin);
  else if (matchMedia('(pointer: coarse)').matches && !document.fullscreenElement) void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
}

type FixtureCb = (home: string, away: string) => void;
let listener: FixtureCb | null = null;
/** Paarung, die ankam, bevor jemand angemeldet war */
let waiting: [string, string] | null = null;
if (EMBED)
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const d = e.data as { paarung?: unknown; rand?: unknown } | null;
    // Platz für Kamera und abgerundete Ecken: Den kennt nur die Sport-App, nicht das eingebettete Spiel
    if (Array.isArray(d?.rand)) d.rand.slice(0, 4).forEach((v, i) => document.documentElement.style.setProperty(['--st', '--sr', '--sb', '--sl'][i], `${Number(v) || 0}px`));
    if (!Array.isArray(d?.paarung) || d.paarung.length !== 2) return;
    const pair: [string, string] = [String(d.paarung[0]), String(d.paarung[1])];
    if (listener) listener(...pair);
    else waiting = pair;
  });

/** Die Sport-App schickt eine echte Paarung zum Nachspielen (Vereins-IDs aus cl.json) */
export function onFixture(cb: FixtureCb): () => void {
  if (!EMBED) return () => {};
  listener = cb;
  if (waiting) cb(...waiting);
  waiting = null;
  window.parent.postMessage({ spiel: 'bereit' }, location.origin);
  return () => {
    if (listener === cb) listener = null;
  };
}

/** Querformat ohne Umweg über die Handy-Einstellungen. Meldet false, wenn das Gerät es nicht erlaubt. */
export async function playWide(): Promise<boolean> {
  if (EMBED) window.parent.postMessage({ spiel: 'quer' }, location.origin);
  else
    try {
      await document.documentElement.requestFullscreen();
      await (screen.orientation as ScreenOrientation & { lock(o: string): Promise<void> }).lock('landscape');
    } catch {
      /* z. B. iPhone: dann hilft nur Drehen von Hand */
    }
  await new Promise((r) => setTimeout(r, 1200));
  return window.innerWidth > window.innerHeight;
}
export function endWide() {
  if (!EMBED && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}
