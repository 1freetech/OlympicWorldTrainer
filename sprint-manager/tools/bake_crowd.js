// node tools/bake_crowd.js <dir written by build_athletes.py --crowd>   (needs Playwright)
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path');
const root = path.join(__dirname, '..'), crowd = path.resolve(process.argv[2]);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((q, s) => { const u = decodeURIComponent(q.url.split('?')[0]), f = u.startsWith('/crowd/') ? path.join(crowd, u.slice(7)) : path.join(root, u); fs.readFile(f, (e, b) => { s.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); s.end(e ? '' : b); }); });
srv.listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 900)));
  try { await p.goto(`http://localhost:${srv.address().port}/tools/bake_crowd.html`); await p.waitForFunction('window.ready', null, { timeout: 15000 }); const u = await p.evaluate(() => bake()); fs.writeFileSync(path.join(root, 'assets/crowd.webp'), Buffer.from(u.split(',')[1], 'base64')); console.log('assets/crowd.webp written'); } catch (e) { console.log(e.message); process.exitCode = 1; }
  await b.close(); srv.close();
});
