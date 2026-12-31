// Prüft die APK im Emulator. Läuft in .github/workflows/apk.yml
// pruef.apk lädt den Stand des Zweigs von diesem Rechner, app-debug.apk ist die richtige APK mit der Live-Seite.
const { execSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const APP = 'de.henry.ergebnisse';
const sh = (c) => execSync(c, { encoding: 'utf8', maxBuffer: 5e7 });
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
let bad = 0;
const ok = (c, t) => { console.log(c ? 'OK    ' : 'FEHLER', t); if (!c) bad++; };
const shot = (n) => { fs.mkdirSync('bilder', { recursive: true }); fs.writeFileSync(`bilder/${n}.png`, execSync('adb exec-out screencap -p', { maxBuffer: 5e7 })); };
async function js(code) {
  const pid = sh(`adb shell pidof ${APP}`).trim();
  sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
  const page = (await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(60000) })).json()).find((p) => p.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; });
  const res = await new Promise((r, x) => {
    setTimeout(() => x(new Error('keine Antwort nach 90 s: ' + code.slice(0, 60))), 90000).unref();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d); };
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } }));
  });
  ws.close();
  return res.result.exceptionDetails ? 'FEHLER ' + JSON.stringify(res.result.exceptionDetails).slice(0, 300) : res.result.result.value;
}
const start = async (s, nochmal = true) => {
  sh('adb logcat -c'); sh(`adb shell am force-stop ${APP}`); sh(`adb shell am start -W -n ${APP}/.MainActivity`); await wait(s);
  if (sh(`adb shell pidof ${APP} || true`).trim()) return;
  // Im frischen Emulator starten die Google-Play-Dienste neu und reißen Apps mit. Nur dann noch ein Versuch, ein echter Absturz bleibt ein Fehler
  const fremd = /Killing \d+:de\.henry\.ergebnisse.*depends on provider com\.google\.android\.gms/.test(sh('adb logcat -d'));
  if (!fremd || !nochmal) throw new Error('App läuft nicht mehr');
  console.log('Hinweis: von den Play-Diensten beendet, zweiter Start'); await start(s, false);
};
let server = null;
const net = (on) => {
  sh(`adb shell cmd connectivity airplane-mode ${on ? 'disable' : 'enable'}`);
  if (on && !server) server = spawn('python3', ['-m', 'http.server', '8080'], { stdio: 'ignore' });
  if (!on && server) { server.kill(); server = null; }
};
(async () => {
  sh('adb install -r pruef.apk'); sh('adb reverse tcp:8080 tcp:8080');
  net(false); await wait(5); await start(15); shot('1-erster-start-ohne-netz');
  ok(String(await js('document.body.innerText')).includes('Beim ersten Start'), 'erster Start ohne Internet: Hinweis');
  net(true); await wait(15); await start(30); shot('2-live');
  const url = await js('location.href');
  ok(url.startsWith('http://127.0.0.1:8080/'), 'lädt den Stand des Zweigs: ' + url);
  ok(await js('document.querySelectorAll("#rail button").length') === 5, 'fünf Felder unten');
  ok(await js('Capacitor.isNativePlatform()&&!!Capacitor.Plugins.LocalNotifications'), 'native Benachrichtigungen verfügbar');
  const lig = await js('fetchJSON("getbltable/bl1/2026","https://api.openligadb.de/").then(x=>x.length).catch(e=>String(e))');
  ok(lig === 18, 'OpenLigaDB antwortet: ' + lig);
  const ss = await js('ssMatches("ss-fb-cl").then(x=>x.length).catch(e=>String(e))');
  ok(ss > 0, 'Sportschau-Ergebnisse (nur in der APK möglich): ' + ss + ', Offline-Speicher aktiv: ' + (await js('!!navigator.serviceWorker.controller')));
  const px = sh('adb shell wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
  const voll = async (t) => { const [w, h] = JSON.parse(await js('JSON.stringify([innerWidth*devicePixelRatio,innerHeight*devicePixelRatio])')); ok(Math.abs(w * h - px[0] * px[1]) < px[0] * px[1] * 0.004, `${t}: ganzer Bildschirm, ${Math.round(w)}x${Math.round(h)} von ${px.join('x')}`); };
  await voll('Ergebnisse');
  await js('go("tabelle")'); await wait(6); shot('2b-tabelle'); await js('go("liga")'); await wait(3); shot('2c-liga');
  // Der Emulator hat keinen Grafikchip: sparsamste Grafik, sonst steht die Seite minutenlang
  await js('localStorage.setItem("probe","1");localStorage.setItem("fussball-deal.level.v1","0");localStorage.setItem("fussball-deal.settings.v1",JSON.stringify({quality:"sparsam"}));go("spiel")'); await wait(20); shot('3-spiel');
  ok(await js('!!document.querySelector("#game iframe").contentDocument.querySelector(".football")'), 'Spielseite geladen');
  await js('[...document.querySelector("#game iframe").contentDocument.querySelectorAll("button")].find(b=>b.textContent==="Spiel starten").click()'); await wait(40); shot('4-partie');
  ok(await js('document.querySelector("#device").classList.contains("playing")'), 'Partie startet');
  await voll('Partie');
  await js('quer()'); await wait(6); shot('4b-quer');
  ok(await js('innerWidth>innerHeight'), 'dreht die Partie ins Querformat'); await voll('Partie quer');
  net(false); await wait(5); await start(20); shot('5-ohne-netz');
  ok(await js('document.querySelectorAll("#rail button").length') === 5, 'startet danach ohne Internet');
  ok(await js('localStorage.getItem("probe")') === '1', 'Speicher bleibt erhalten');
  net(true); await wait(15);
  sh(`adb uninstall ${APP}`); sh('adb install app-debug.apk'); await start(30); shot('6-live');
  const live = await js('location.href+" "+document.querySelectorAll("#rail button").length');
  ok(/^https:\/\/schnlch\.github\.io\/Henrys-Sport-App\/ [58]$/.test(live), 'richtige APK lädt die Live-Seite: ' + live);
  server.kill(); console.log(bad ? bad + ' Fehler' : 'Alles bestanden'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ABBRUCH', e); try { console.log(sh(`adb logcat -d | grep -E "${APP}|AndroidRuntime|lmkd|Fatal signal" | grep -v AppsFilter | tail -70 | cut -c1-260`)); shot('abbruch'); } catch {} process.exit(1); });
