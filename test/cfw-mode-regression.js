const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');
const worker = require('../server/worker.js');

const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const errors = [];
const vc = new VirtualConsole();
vc.on('error', error => errors.push(String(error)));
vc.on('jsdomError', error => errors.push(String(error)));
const dom = new JSDOM(read('public/index.html'), {
  url: 'http://localhost/index.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc
});
const w = dom.window;
const env = { ASSETS: { fetch: async request => {
  const file = path.basename(new URL(request.url).pathname);
  try { return new Response(fs.readFileSync(path.join(root, 'public/cfw/bases', file))); }
  catch { return new Response('missing', { status: 404 }); }
} } };
w.fetch = async (url, options) => {
  if (url === '/api/cfw/build') return worker.fetch(new Request('http://localhost' + url, options), env, { waitUntil() {} });
  return { ok: true, status: 200, json: async () => ({ ok: true, features: { cfw: 1, tire: 1, vxfw: 0 } }) };
};
w.localStorage.setItem('vexora.access', JSON.stringify({ exp: Date.now() + 60000 }));
w.localStorage.setItem('vexora.legal2', '1');
w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {}, set: () => true });
const nav = [...w.document.querySelectorAll('script:not([src])')].find(s => s.textContent.includes('function showView(name)'));
w.eval(nav.textContent);
for (const file of ['public/assets/vexora.js', 'public/cfw/assets/cfw.js', 'public/assets/app.js']) w.eval(read(file));

(async () => {
  // Flush the mocked feature responses before exercising a mode transition.
  await new Promise(resolve => setTimeout(resolve, 0));
  const q = selector => w.document.querySelector(selector);
  const order = selector => [...w.document.querySelector(selector).children];
  const cfwOrder = order('#view-cfw');
  const motorOrder = order('#view-motor');
  assert.equal(q('#panelFwk').hidden, false);
  assert.equal(q('#panelUltra').hidden, true);
  w.Vexora.applyVxfwMode(true);
  w.showView('vxfw');
  // Standard presets must not overwrite optional tuning controls.
  const optional = w.document.createElement('input');
  optional.id = 'eco'; optional.value = '31'; w.document.body.appendChild(optional);
  q('[data-pstd="22"]').click();
  assert.equal(q('#n-sport').value, '22');
  assert.equal(optional.value, '31');
  q('#presetBest').click();
  assert.equal(q('#presetBest').classList.contains('is-on'), true);
  assert.equal(q('#presetSafe').classList.contains('is-on'), false);
  q('#mcu-cap').value = '80';
  q('#mcu-cap').dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(q('[data-for="mcu-cap"]').textContent, '80');
  assert.equal(q('#panelFwk').closest('.view').id, 'view-vxfw');
  const built = await w.VexoraCfw.build('mcu');
  assert.equal(built.part, 'mcu');
  const decoded = worker._internal.TEA.unwrap(new Uint8Array(built.enc));
  assert.equal(decoded.ok, true);
  assert.equal(decoded.body[59350], 80);
  // The gate hides firmware controls while the scooter is disconnected.
  for (const el of w.document.querySelectorAll('#view-vxfw [data-vxfw-lock]')) el.hidden = true;
  w.Vexora.applyVxfwMode(false);
  assert.deepEqual(order('#view-cfw'), cfwOrder);
  assert.deepEqual(order('#view-motor'), motorOrder);
  assert.equal(q('#panelFwk').hidden, false);
  assert.equal(q('#panelUltra').hidden, true);
  assert.equal(q('#view-cfw').classList.contains('active'), true);
  assert.deepEqual(errors, []);
  console.log('CFW mode: preset, slider labels, firmware build, gate restoration and card order passed');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => dom.window.close());
