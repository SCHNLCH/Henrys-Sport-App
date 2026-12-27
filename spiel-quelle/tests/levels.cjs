// Bilder der Grafikstufen vom selben Moment. Vorher: npx vite --port 5173
//   node tests/levels.cjs --level 0,1,2 --at sprint|pass|schuss|<Bild> --view play|replay|flyover --size 1280x720
//   Zusätze: --licht 0|1|2  --wetter sonne|regen|schnee  --cam x,y,z,zx,zy,zz,fov  --out ordner  --name kürzel  --port 5173
//   --top 9  mit dieser Stufe vorspulen: prüft, dass LEVEL 0 auch nach dem Zurückschalten unverändert ist
//   --sonne azimut,höhe  feste Sonnenrichtung; --sonnen "0,14;45,14"  mehrere nacheinander; --solo 1  Figuren und Ringe ausblenden
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const a = {};
process.argv.slice(2).forEach((x, i, l) => x.startsWith('--') && (a[x.slice(2)] = l[i + 1]));
const [w, h] = (a.size || '844x390').split('x').map(Number);
const out = a.out || 'test-results/levels';
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: Number(a.dpr || 1) });
  p.setDefaultTimeout(110000);
  p.on('pageerror', (e) => console.log('✘', e.message.slice(0, 600)));
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|Automatic fallback/i.test(m.text()) && console.log('·', m.text().slice(0, 1500)));
  await p.goto(`http://localhost:${a.port || 5173}/film.html?level=0&licht=${a.licht ?? 1}&wetter=${a.wetter || 'sonne'}&grafik=${a.grafik || 'hoch'}`);
  await p.waitForFunction(() => window.film);
  await p.evaluate(() => document.fonts.ready);
  const at = await p.evaluate(() => window.film.start());
  const levels = String(a.level ?? 0).split(',').map(Number);
  const spots = { sprint: at.sprint + 50, pass: at.pass + 8, schuss: at.shot + 6, tor: at.end + 4 };
  const top = a.top ? Number(a.top) : Math.max(...levels);
  for (const s of String(a.at || 'sprint').split(',')) {
    const to = spots[s] ?? Number(s);
    // mit der höchsten Stufe vorspulen, damit auch ihre Teilchen schon da sind
    await p.evaluate(([n, to, v]) => { const f = window.film; if ('level' in f.scene) f.scene.level = n; f.quiet = true; f.go(to); f.quiet = false; if (v !== f.view) f.setView(v); }, [top, to, a.view || 'play']);
    for (const l of levels) for (const sun of String(a.sonnen || a.sonne || '').split(';')) {
      const t0 = Date.now();
      await p.evaluate(([n, cam, sun, solo]) => { const f = window.film; f.cam = cam; if ('level' in f.scene) f.scene.level = n; if (f.scene.world) f.scene.world.sky.test = sun; if (solo) f.solo(); f.draw(true); f.draw(true); }, [l, a.cam ? a.cam.split(',').map(Number) : null, sun ? sun.split(',').map(Number) : null, !!a.solo]);
      const file = path.join(out, `${a.name || s}-L${l}${a.sonnen ? '-' + sun.replace(',', '-') : ''}.png`);
      await p.screenshot({ path: file });
      console.log(file, `${Date.now() - t0} ms`);
    }
  }
  await b.close();
})().catch((e) => { console.log('✘', e.message.slice(0, 600)); process.exit(1); });
