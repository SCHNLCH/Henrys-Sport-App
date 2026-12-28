// Echte Aufnahmen, Herkunft und Lizenzen in docs/QUELLEN.md. Eigenes Paket: wird erst mit dem Stadion geladen.
const FILES = import.meta.glob('../audio/*.mp3', { query: '?clip', import: 'default' }) as Record<string, () => Promise<string>>;
export type Clip = 'anpfiff' | 'gesang' | 'graetsche' | 'kurve' | 'netz' | 'ooh' | 'pass1' | 'pass2' | 'pass3' | 'pfiff-kurz' | 'pfiff-lang' | 'pfosten' | 'raunen1' | 'raunen2' | 'raunen3' | 'regen' | 'schuss1' | 'schuss2' | 'schuss3' | 'tor1' | 'tor2' | 'tor3';

export async function decodeClips(): Promise<Partial<Record<Clip, AudioBuffer>>> {
  // Entpacken geht schon vor dem ersten Tippen, Abspielen erst danach
  const c = new OfflineAudioContext(1, 1, 32000);
  const out: Partial<Record<Clip, AudioBuffer>> = {};
  await Promise.all(
    Object.entries(FILES).map(async ([path, get]) => {
      const bin = atob(await get());
      const bytes = Uint8Array.from(bin, (x) => x.charCodeAt(0));
      out[path.slice(path.lastIndexOf('/') + 1, -4) as Clip] = await c.decodeAudioData(bytes.buffer);
    }),
  );
  return out;
}
