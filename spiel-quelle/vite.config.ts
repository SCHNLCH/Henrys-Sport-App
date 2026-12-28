/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-ignore Node-Typen sind hier nicht installiert
import { readFileSync } from 'node:fs';

/** Tonaufnahmen und Bilder als Text ins Paket legen: funktioniert offline und ohne eigene Netzabfrage */
const clips = {
  name: 'clips',
  enforce: 'pre' as const,
  load(id: string) {
    if (/\.(mp3|webp)\?clip$/.test(id)) return `export default ${JSON.stringify(readFileSync(id.slice(0, -5)).toString('base64'))}`;
  },
};

export default defineConfig({
  plugins: [clips, react()],
  base: './',
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
