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

if (EMBED)
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const d = e.data as { rand?: unknown } | null;
    // Platz für Kamera und abgerundete Ecken: Den kennt nur die Sport-App, nicht das eingebettete Spiel
    if (Array.isArray(d?.rand)) d.rand.slice(0, 4).forEach((v, i) => document.documentElement.style.setProperty(['--st', '--sr', '--sb', '--sl'][i], `${Number(v) || 0}px`));
  });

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
