const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vexora-build-test-'));
const put = (name, content) => {
  const file = path.join(tmp, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};
const run = () => spawnSync(process.execPath, ['build-protect.js'], { cwd: tmp, encoding: 'utf8', timeout: 120000 });
try {
  fs.copyFileSync(path.join(root, 'build-protect.js'), path.join(tmp, 'build-protect.js'));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(tmp, 'node_modules'), 'dir');
  for (const file of [
    'assets/vexora.js', 'assets/i18n.js', 'assets/consent.js', 'assets/flasher.js',
    'assets/sim.js', 'assets/live.js', 'assets/app.js', 'assets/extra.js',
    'assets/polish.js', 'assets/tire.js', 'cfw/assets/cfw.js'
  ]) put('public/' + file, 'console.log("fixture");');
  put('public/index.html', '<html><head><script src="forge/assets/zip3.js"></script></head><body>App</body></html>');
  for (const file of ['cfw/index.html', '404.html', 'admin.html']) put('public/' + file, '<html><body>Fixture</body></html>');
  put('public/sw.js', 'self.addEventListener("fetch", () => {});');
  put('server/worker.js', 'const VexoraServer = { fetch() { return new Response("fixture"); } };');

  put('public/forge/index.html', '<html><body>Forge</body></html>');
  let result = run();
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Forge incompleto/);
  assert.equal(fs.existsSync(path.join(tmp, 'protected')), false);

  put('public/forge/assets/zip3.js', 'var ZIP3 = {};');
  put('public/forge/assets/app.js', 'console.log("forge");');
  result = run();
  assert.equal(result.status, 0, result.stderr);
  for (const file of ['forge/index.html', 'forge/assets/zip3.js', 'forge/assets/app.js', '_worker.js']) {
    assert.equal(fs.existsSync(path.join(tmp, 'protected', file)), true, file);
  }
  assert.match(fs.readFileSync(path.join(tmp, 'protected/index.html'), 'utf8'), /forge\/assets\/zip3\.js/);

  fs.rmSync(path.join(tmp, 'public/forge'), { recursive: true });
  result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Forge no incluido/);
  assert.doesNotMatch(fs.readFileSync(path.join(tmp, 'protected/index.html'), 'utf8'), /forge\/assets\/zip3\.js/);
  for (const file of ['forge/assets/vendor/jszip.min.js', 'forge/assets/vendor/JSZIP-LICENSE.txt', 'forge/assets/vendor/PAKO-LICENSE.txt']) {
    assert.equal(fs.existsSync(path.join(tmp, 'protected', file)), true, file);
  }
  fs.unlinkSync(path.join(tmp, 'public/assets/i18n.js'));
  result = run();
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /i18n\.js/);
  console.log('Build: absent Forge skipped, partial Forge rejected, complete Forge included, missing core asset rejected');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
