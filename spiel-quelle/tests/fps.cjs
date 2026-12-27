// Bilder je Sekunde für jede Grafikstufe (Wirkzeit eines Bildes inklusive Warten auf die Grafikeinheit). Vorher: npx vite --port 5173
const { chromium } = require('playwright');
(async () => {
  const [w, h] = (process.argv[2] || '844x390').split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.setDefaultTimeout(110000);
  await p.goto(`http://localhost:5173/film.html?licht=1&grafik=${process.argv[3] || 'hoch'}`);
  await p.waitForFunction(() => window.film);
  const r = await p.evaluate(async () => {
    const f = window.film, out = []; f.start();
    const gl = f.scene.renderer.getContext(), px = new Uint8Array(4);
    const frame = () => { f.frame++; f.draw(true, 1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    f.frame = 60;
    for (let l = 0; l < 8; l++) { f.scene.level = l; frame(); frame(); const t = performance.now(); for (let i = 0; i < 6; i++) frame(); out.push([l, ((performance.now() - t) / 6).toFixed(0), f.scene.renderer.info.render.triangles]); await 0; }
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    return { out, gpu: e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL) };
  });
  console.log(r.gpu); for (const [l, ms] of r.out) console.log(`LEVEL ${l}: ${ms} ms = ${(1000 / ms).toFixed(1)} Bilder/s`);
  await b.close();
})();
