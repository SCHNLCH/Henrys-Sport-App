// Handball im Browser: Menü, Anwurf, Bilder aus dem Spiel, Fehler. Vorher: npx vite --port 5173
//   node tests/handball.cjs <Ordner> [Breite Höhe] [Schärfe] [Grafik]
const { chromium } = require('playwright');
const [, , out = 'test-results', w = '390', h = '844', dpr = '1', quality = 'auto'] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr });
  p.setDefaultTimeout(60000);
  const err = [];
  p.on('pageerror', (e) => err.push(e.message.slice(0, 300)));
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|KHR_parallel/.test(m.text()) && err.push(m.text().slice(0, 400)));
  await p.addInitScript((q) => localStorage.setItem('fussball-deal.settings.v1', JSON.stringify({ quality: q, sound: false })), quality);
  await p.goto('http://localhost:5173');
  await p.locator('.titlebtn').click();
  await p.locator('.navtab', { hasText: 'Handball' }).click();
  const wide = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}/menue-${w}.png` });
  await p.locator('.handball >> text=Spiel starten').click();
  await p.locator('text=Anwurf').waitFor();
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/intro-${w}.png` });
  await p.locator('text=Anwurf').click();
  for (const [name, ms] of [['a', 3500], ['b', 2500], ['c', 2500]]) {
    await p.waitForTimeout(ms);
    await p.screenshot({ path: `${out}/spiel-${w}-${name}.png` });
  }
  // Bedienung: laufen, springen, werfen, passen, Pause
  await p.keyboard.down(+w > +h ? 'ArrowRight' : 'ArrowUp');
  await p.waitForTimeout(1500);
  await p.keyboard.down(' ');
  const jumped = await p.waitForFunction(() => { const s = window.__hand; return s.players[s.controlled].jump > 0 || s.players.some((q) => q.block > 0) || s.phase !== 'play' || s.side === 1; }).then(() => true);
  await p.waitForTimeout(500);
  await p.keyboard.up(' ');
  await p.keyboard.up(+w > +h ? 'ArrowRight' : 'ArrowUp');
  await p.keyboard.press('x');
  await p.keyboard.press('Escape');
  await p.locator('text=Weiterspielen').click();
  // Schluss vorziehen: Abpfiff, Ergebnis, Bilanz im Menü
  await p.evaluate(() => { const r = window.__handState; r.current = { ...r.current, half: 2, time: 179.9, score: [21, 19] }; });
  await p.locator('.matchcard >> text=Weiter').waitFor();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/ende-${w}.png` });
  await p.locator('.matchcard >> text=Weiter').click();
  await p.locator('text=1 Sieg,').first().waitFor();
  const saved = await p.evaluate(() => localStorage.getItem('fussball-deal.handball.v1'));
  console.log('Bilanz', saved, 'Sprung', jumped);
  const s = await p.evaluate(() => ({ t: window.__hand.t, phase: window.__hand.phase, score: window.__hand.score }));
  console.log(`${w}x${h} ${JSON.stringify(s)} quer scrollen: ${wide} Fehler: ${err.length} ${[...new Set(err)].slice(0, 4).join(' | ')}`);
  await b.close();
  process.exit(err.length || wide ? 1 : 0);
})().catch((e) => { console.error(e.message.slice(0, 400)); process.exit(1); });
