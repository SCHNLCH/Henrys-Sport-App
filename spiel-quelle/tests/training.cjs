// Spielt jede Übung per Berührung im echten Browser (Vite auf 5173). Aufruf: node tests/training.cjs [Übung] [quer]
const { chromium } = require('playwright');
const NAMES = { elfmeter: 'Elfmeter schießen', parade: 'Schüsse halten', passen: 'Passen', zirkel: 'Zirkeltraining', lauf: 'Mannschaftslauf' };
const [, , id = 'elfmeter', wide] = process.argv;
const out = process.env.OUT || 'test-results';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: wide ? { width: 844, height: 390 } : { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
  const err = [];
  p.on('pageerror', (e) => err.push(e.message));
  let bad = 0;
  const ok = (c, t) => { console.log(c ? '✔' : '✘', `${id}${wide ? ' quer' : ''}: ${t}`); if (!c) bad++; };
  await p.goto(process.env.URL || 'http://localhost:5173/');
  await p.evaluate(() => localStorage.setItem('fussball-deal.settings.v1', JSON.stringify({ quality: 'sparsam', sound: true, light: 'tag' })));
  await p.reload();
  await p.click('.titlebtn');
  await p.click('.seg.wide >> text=Training');
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/tr-menu.png` });
  const before = await p.evaluate(() => localStorage.getItem('fussball-deal.team.v1'));
  await p.click(`text=${NAMES[id]}`);
  await p.click('text=Los geht’s', { timeout: 40000 });
  const get = (f) => p.evaluate(f);
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const t0 = Date.now();
  let shot = 0;
  const H = wide ? 390 : 844, W = wide ? 844 : 390;
  let held = false;
  while (Date.now() - t0 < 75000 && !(await p.$('.stars'))) {
    const d = await get(() => { const d = window.__drill; if (!d) return null; const me = d.s.players[d.me], c = d.s.players[d.called], g = d.gates[d.marks.length]; return { ph: d.phase, pt: d.pt, n: d.marks.length, target: d.target, tapped: !!d.tapped, me: [me.x, me.y], c: c && [c.x, c.y], g, beat: d.beatT }; });
    if (!d || d.ph === 'over') { await p.waitForTimeout(30); continue; }
    if (d.n >= 1 && !shot++) await p.screenshot({ path: `${out}/tr-${id}${wide ? '-quer' : ''}.png` });
    if (id === 'elfmeter' && d.ph === 'aim' && d.pt > 0.2) {
      const [x, y] = [W * (d.n % 2 ? 0.62 : 0.38), H * 0.5];
      await touch('touchStart', x, y); await p.waitForTimeout(350);
      if (d.n === 1) await p.screenshot({ path: `${out}/tr-elfmeter-ziel${wide ? '-quer' : ''}.png` });
      await touch('touchEnd'); await p.waitForTimeout(500);
    } else if (id === 'parade' && d.ph === 'fly' && !d.tapped) {
      await get(() => { const e = document.querySelector('.drilltouch'); const r = e.getBoundingClientRect(); window.__tap = [r.width / 2, r.height / 2]; });
      await touch('touchStart', W / 2, H * 0.47); await touch('touchEnd');
    } else if ((id === 'passen' && d.ph === 'aim') || id === 'zirkel') {
      const [tx, ty] = id === 'passen' ? d.c : [d.g.x + 1, Math.max(d.g.y - 1, Math.min(d.g.y + 1, d.me[1]))];
      const a = Math.atan2(ty - d.me[1], tx - d.me[0]);
      const [bx, by] = wide ? [130, 290] : [100, 700];
      if (!held) { await touch('touchStart', bx, by); held = true; }
      await touch('touchMove', bx + Math.sin(a) * (id === 'zirkel' ? 80 : 44), by - Math.cos(a) * (id === 'zirkel' ? 80 : 44));
      if (id === 'passen' && d.pt > 0.4) { await touch('touchEnd'); held = false; await p.evaluate(() => document.querySelector('.kick.shot').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))); await p.waitForTimeout(200); }
    } else if (id === 'lauf' && !d.tapped && Math.abs(d.beat) < 0.08) { await touch('touchStart', W / 2, H / 2); await touch('touchEnd'); }
    await p.waitForTimeout(15);
  }
  ok(!!(await p.$('.stars')), `zu Ende gespielt in ${((Date.now() - t0) / 1000).toFixed(0)} s, Sterne ${await p.evaluate(() => document.querySelectorAll('.stars .on').length)}`);
  await p.screenshot({ path: `${out}/tr-${id}-ende.png` });
  const stars = await p.evaluate(() => document.querySelectorAll('.stars .on').length);
  const after = await p.evaluate(() => localStorage.getItem('fussball-deal.team.v1'));
  ok(stars ? before !== after : before === after, stars ? 'Werte verbessert und gespeichert' : 'ohne Stern keine Verbesserung');
  await p.click('text=Fertig');
  ok(!!(await p.$('.drills')), 'zurück im Trainingsmenü');
  ok(!err.length, 'keine Fehler ' + err.join('; '));
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('✘', id, e.message.slice(0, 300)); process.exit(1); });
