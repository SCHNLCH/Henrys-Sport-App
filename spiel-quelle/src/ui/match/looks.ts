// Bilder für Haut, Haare und Stoff. Gebaut mit tools/build-human.py aus MakeHuman-Vorlagen (CC0), siehe docs/QUELLEN.md.
// Sie stecken im Paket selbst, damit das Spiel auch ohne Netz vollständig ist.
import * as THREE from 'three';

const FILES = import.meta.glob('./bilder/*.webp', { query: '?clip', import: 'default' }) as Record<string, () => Promise<string>>;

/** Hauttöne (Reihenfolge wie SKIN) und Frisuren */
export const TONES = 5;
export const HAIRS = 5; // 0 bis 3 aus hair.json, 4 = kurz geschoren (nur Haut)
const images: Record<string, HTMLImageElement> = {};
let job: Promise<void> | null = null;

/** einmal vor dem ersten Spiel aufrufen */
export function loadLooks(): Promise<void> {
  return (job ??= Promise.all(
    Object.entries(FILES).map(async ([path, get]) => {
      const img = new Image();
      img.src = `data:image/webp;base64,${await get()}`;
      await img.decode();
      images[path.slice(path.lastIndexOf('/') + 1, -5)] = img;
    }),
  ).then(() => undefined));
}

export const image = (name: string) => images[name];

/** Neue Textur auf dem gemeinsamen Bild; wer sie holt, gibt sie auch frei */
export function picture(name: string, colour = true): THREE.Texture {
  const t = new THREE.Texture(images[name]);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
