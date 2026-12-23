/** Läuft das Spiel als letzte Seite in Henrys Sport-App? Dann ohne Titelbild und mit der Menüleiste oben. */
export const EMBED = new URLSearchParams(location.search).has('app') && window.parent !== window;

/** Der Sport-App sagen, ob gerade eine Partie läuft: Dann blendet sie ihr Menü aus */
export function tellApp(playing: boolean) {
  if (EMBED) window.parent.postMessage({ spiel: playing ? 'an' : 'aus' }, location.origin);
}

/** Die Sport-App schickt eine echte Paarung zum Nachspielen (Vereins-IDs aus cl.json) */
export function onFixture(cb: (home: string, away: string) => void): () => void {
  if (!EMBED) return () => {};
  const on = (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const d = e.data as { paarung?: unknown } | null;
    if (Array.isArray(d?.paarung) && d.paarung.length === 2) cb(String(d.paarung[0]), String(d.paarung[1]));
  };
  window.addEventListener('message', on);
  window.parent.postMessage({ spiel: 'bereit' }, location.origin);
  return () => window.removeEventListener('message', on);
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
