// Prüft die APK im Emulator: Live-Seite, Ergebnisse, Spiel, Start ohne Internet. Läuft in .github/workflows/apk.yml
const { execSync } = require('node:child_process');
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
  const page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((p) => p.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; });
  const res = await new Promise((r) => {
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d); };
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } }));
  });
  ws.close();
  return res.result.exceptionDetails ? 'FEHLER ' + JSON.stringify(res.result.exceptionDetails).slice(0, 300) : res.result.result.value;
}
const start = async (s) => { sh(`adb shell am force-stop ${APP}`); sh(`adb shell am start -W -n ${APP}/.MainActivity`); await wait(s); };
const net = (on) => { sh(`adb shell cmd connectivity airplane-mode ${on ? 'disable' : 'enable'}`); };
(async () => {
  sh('adb install -r app-debug.apk');
  net(false); await wait(5); await start(15); shot('1-erster-start-ohne-netz');
  ok(String(await js('document.body.innerText')).includes('Beim ersten Start'), 'erster Start ohne Internet: Hinweis');
  net(true); await wait(15); await start(30); shot('2-live');
  const url = await js('location.href');
  ok(url.startsWith('https://schnlch.github.io/Henrys-Sport-App'), 'lädt die Live-Seite: ' + url);
  ok(await js('document.querySelectorAll("#rail button").length') === 8, 'acht Seiten');
  ok(await js('Capacitor.isNativePlatform()&&!!Capacitor.Plugins.LocalNotifications'), 'native Benachrichtigungen verfügbar');
  const lig = await js('fetchJSON("getbltable/bl1/2026","https://api.openligadb.de/").then(x=>x.length).catch(e=>String(e))');
  ok(lig === 18, 'OpenLigaDB antwortet: ' + lig);
  const ss = await js('ssMatches("ss-fb-cl").then(x=>x.length).catch(e=>String(e))');
  ok(ss > 0, 'Sportschau-Ergebnisse (nur in der APK möglich): ' + ss + ', Offline-Speicher aktiv: ' + (await js('!!navigator.serviceWorker.controller')));
  await js('localStorage.setItem("probe","1");go("spiel")'); await wait(20); shot('3-spiel');
  ok(await js('!!document.querySelector("#game iframe").contentDocument.querySelector(".football")'), 'Spielseite geladen');
  await js('[...document.querySelector("#game iframe").contentDocument.querySelectorAll("button")].find(b=>b.textContent==="Spiel starten").click()'); await wait(40); shot('4-partie');
  ok(await js('document.querySelector("#device").classList.contains("playing")'), 'Partie startet');
  net(false); await wait(5); await start(20); shot('5-ohne-netz');
  ok(await js('document.querySelectorAll("#rail button").length') === 8, 'startet danach ohne Internet');
  ok(await js('localStorage.getItem("probe")') === '1', 'Speicher bleibt erhalten');
  net(true); console.log(bad ? bad + ' Fehler' : 'Alles bestanden'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ABBRUCH', e); try { shot('abbruch'); } catch {} process.exit(1); });
