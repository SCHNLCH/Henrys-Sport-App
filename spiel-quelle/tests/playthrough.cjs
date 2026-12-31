// Automatischer Durchlauf im Browser (Handygröße 390 px):
// spielt je eine ganze Partie Deal und Points gegen die KI (inkl. Finale 11 gegen 11), prüft Budget-Meldung,
// kein horizontales Scrollen, keine Fehler, Profil nach Reload.
// Start: Spiel mit "npm run dev" laufen lassen, dann "npm run e2e".
// Braucht Playwright: einmalig "npm i -D playwright && npx playwright install chromium".
const { chromium } = require('playwright');
const fs = require('node:fs');

const URL = process.env.BASE_URL || 'http://localhost:5173';
const OUT = 'test-results/';
// MODE=deal oder MODE=points spielt nur einen Modus (so laufen beide gleichzeitig)
const MODE = process.env.MODE;
fs.mkdirSync(OUT, { recursive: true });
let failures = 0;
/** Finale 11 gegen 11 spielen (ohne Eingabe, Anfang und Schlussphase) */
async function playFinale(page, scope, name) {
  await scope().locator('text=Finale spielen').click();
  await page.locator('.matchcard >> text=Anpfiff').click();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: OUT + name + '-finale.png' });
  // Die eigenen Mitspieler verteidigen auch ohne Eingabe mit: zur Schlussphase vorspulen (geht nur im Dev-Server)
  await page.evaluate(() => { if (window.__finale) window.__finale.time = 292; });
  for (let i = 0; i < 900; i++) {
    if (await page.locator('.matchcard >> text=Zum Endergebnis').count()) break;
    // Wiederholungen überspringen
    const skip = page.locator('.replaylayer');
    if (await skip.count()) await skip.click({ timeout: 1000 }).catch(() => {});
    await page.waitForTimeout(400);
  }
  const done = await page.locator('.matchcard >> text=Zum Endergebnis').count();
  check(done > 0, `${name}: Finale 11 gegen 11 beendet (${done ? await page.locator('.finalscore').innerText() : 'Zeit überschritten'})`);
  await page.locator('text=Zum Endergebnis').click();
  check(await scope().locator('.checks >> text=Finale').count() === 2, `${name}: Finale-Punkt steht in der Wertung`);
}

const check = (ok, text) => {
  console.log(`${ok ? '✔' : '✘'} ${text}`);
  if (!ok) failures++;
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const enter = () => page.locator('.titlebtn').click().then(() => page.locator('.title').waitFor({ state: 'detached' }));
  await enter();
  const scope = () => page.locator('.fill:not([hidden])');
  const noHScroll = async (where) => {
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    check(sw <= cw, `kein horizontales Scrollen (${where})`);
  };

  check((await page.locator('.navtab.active').innerText()).includes('Fußball'), 'Start-Tab Fußball ist markiert');
  await noHScroll('Fußball');

  // ---------- Deal ----------
  if (MODE !== 'points') {
  await page.click('nav >> text=Koffer');
  check((await page.locator('.navtab.active').innerText()).includes('Koffer'), 'Tab Koffer ist markiert');
  await scope().locator('.btn.big').click();
  await scope().locator('.case.pickable').first().click({ force: true });
  await page.reload();
  await enter();
  await page.click('nav >> text=Koffer');
  check(await scope().locator('.case.open').count() === 1, 'Neuladen mitten in der Partie: Partie läuft weiter');
  for (let i = 0; i < 300; i++) {
    if (await scope().locator('.result').count()) break;
    const next = scope().locator('.quick .btn.primary');
    if (await next.count()) { await next.click(); continue; }
    const deal = scope().locator('.quick .btn.deal');
    if (await deal.count()) {
      const nd = scope().locator('.quick .btn.nodeal');
      if ((await nd.isEnabled()) && Math.random() < 0.5) await nd.click();
      else await deal.click();
      continue;
    }
    const free = scope().locator('.case.pickable');
    if (await free.count()) { await free.first().click({ force: true }); continue; }
    await page.waitForTimeout(300);
  }
  check(await scope().locator('.result').count() > 0, 'Deal: ganze Partie (5 Spiele) durchgespielt');
  await playFinale(page, scope, 'deal');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: OUT + 'deal-ergebnis.png' });
  await noHScroll('Deal-Ergebnis');

  }

  // ---------- Points ----------
  if (MODE !== 'deal') {
  await page.click('nav >> text=Points');
  await scope().locator('.btn.big').click();
  await scope().locator('.chatinput input').fill('Ich biete 25');
  await scope().locator('.chatinput button').click();
  const err = await scope().locator('.bubble.error').last().textContent();
  check(/Budget/.test(err || ''), `Gebot über Budget wird abgelehnt („${err}“)`);
  for (let i = 0; i < 400; i++) {
    if (await scope().locator('.result').count()) break;
    const btns = scope().locator('.quick button:not([disabled])');
    if (await btns.count()) {
      const labels = await btns.allTextContents();
      const passIdx = labels.findIndex((l) => /haben|Passe/.test(l));
      await btns.nth(Math.random() < 0.6 || passIdx < 0 ? 0 : passIdx).click();
      continue;
    }
    await page.waitForTimeout(300);
  }
  check(await scope().locator('.result').count() > 0, 'Points: ganze Partie (5 Spiele) durchgespielt');
  await playFinale(page, scope, 'points');
  const budgets = await scope().locator('.pcard-player small.muted').allTextContents();
  check(budgets.every((t) => !/-\d/.test(t)), 'Budget nie negativ');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: OUT + 'points-ergebnis.png' });
  await noHScroll('Points-Ergebnis');

  }

  // ---------- Profil nach Reload ----------
  await page.reload();
  await enter();
  await page.click("nav >> text=I'm");
  const stats = await page.locator('.stats').innerText();
  const trikot = stats.split('\n').find((l) => l.startsWith('Trikot')) || '';
  const n = (trikot.match(/\d+/g) || []).map(Number).reduce((a, b) => a + b, 0);
  check(n >= 1, `Profil zählt Partien auch nach Reload (${trikot.replace(/\t/g, ' | ')})`);
  await page.screenshot({ path: OUT + 'profil.png' });

  check(errors.length === 0, `keine Fehler in der Konsole${errors.length ? ': ' + errors.join(' / ') : ''}`);
  await browser.close();
  console.log(failures ? `\n${failures} Prüfung(en) fehlgeschlagen` : '\nAlles bestanden. Screenshots in test-results/');
  process.exit(failures ? 1 : 0);
})();
