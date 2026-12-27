// Prüft: Nach der Vorbereitung entsteht im Spiel kein neues Grafikprogramm mehr. Vorher: npx vite --port 5173
//   node tests/warm.cjs [Stufe] [Grafik] [Licht]
const { chromium } = require('playwright');
const [, , level = '7', quality = 'sparsam', light = '1'] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 320, height: 148 } });
  p.setDefaultTimeout(110000);
  const err = [];
  p.on('pageerror', (e) => err.push(e.message.slice(0, 300)));
  p.on('console', (m) => m.type() === 'error' && err.push(m.text().slice(0, 300)));
  await p.goto(`http://localhost:5173/film.html?licht=${light}&grafik=${quality}&level=${level}`);
  await p.waitForFunction(() => window.film);
  const r = await p.evaluate(async () => {
    const f = window.film, out = [], steps = [];
    let t = performance.now(), gap = 0, tick = t;
    const id = setInterval(() => { const n = performance.now(); gap = Math.max(gap, n - tick); tick = n; }, 5);
    const at = await f.ready((k) => { const n = performance.now() - t; steps.push(`${Math.round(k * 100)}% ${Math.round(n)}`); });
    clearInterval(id);
    const R = f.scene.renderer, gl = R.getContext(), px = new Uint8Array(4);
    out.push(`Vorbereitung ${Math.round(performance.now() - t)} ms, längster Stillstand ${Math.round(gap)} ms, ${R.info.programs.length} Programme`, steps.filter((_, i) => i % Math.ceil(steps.length / 14) === 0).join(' | '));
    let known = new Set(R.info.programs.map((q) => q.id)), fresh = 0;
    f.quiet = true;
    const shot = (name, dt = 1 / 60) => {
      t = performance.now(); f.draw(true, dt); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const neu = R.info.programs.filter((q) => !known.has(q.id)); neu.forEach((q) => known.add(q.id)); fresh += neu.length;
      out.push(`${name}: ${Math.round(performance.now() - t)} ms${neu.length ? `, NEU ${neu.length}: ${neu.map((q) => q.name + ' ' + q.cacheKey.replace(/\s+/g, ' ').slice(0, 40)).join(' / ')}` : ''}`);
    };
    shot('Anflug'); f.scene.setView('play'); shot('Spielbild 1'); shot('Spielbild 2');
    for (const [n, k] of [['Pass', at.pass], ['nach dem Pass', at.pass + 2], ['Lauf', at.shot - 5], ['Schuss', at.shot + 3], ['Ende', at.end]]) { f.go(k); shot(n); }
    const s = f.run.frames[f.frame];
    f.scene.event({ type: 'goal', team: 0, by: s.controlled }, s); f.scene.setView('celebrate'); shot('Jubel'); shot('Jubel 2');
    f.scene.setView('replay'); shot('Wiederholung');
    f.scene.setView('play');
    for (const [n, c, d] of [['Regen', { wet: 1, rain: 1, cover: 0, snow: 0 }, 1], ['Schnee', { wet: 0, rain: 0, cover: 1, snow: 1 }, 1], ['Nacht', { wet: 0.3, rain: 0, cover: 0, snow: 0 }, 2], ['Tag', { wet: 0, rain: 0, cover: 0, snow: 0 }, 0]]) { f.run.frames[f.frame] = { ...s, cond: { ...s.cond, ...c } }; f.scene.daylight = d; shot(n); }
    out.push(`Neue Programme im Spiel: ${fresh}`, JSON.stringify(f.scene.stats()));
    return out.join('\n');
  });
  console.log(`--- Stufe ${level} ${quality}\n${r}\nFehler: ${err.length} ${err.slice(0, 3).join(' | ')}`);
  await b.close();
})().catch((e) => { console.log('✘', e.message.slice(0, 500)); process.exit(1); });
