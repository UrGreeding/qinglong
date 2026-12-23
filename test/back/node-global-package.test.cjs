const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  nodeGlobalPackageInfo,
} = require('../../back/shared/nodeGlobalPackage');

function home(t, layouts = ['5']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-pnpm-home-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const layout of layouts)
    fs.mkdirSync(path.join(root, 'global', layout, 'node_modules'), {
      recursive: true,
    });
  return root;
}

function install(root, name, manifest, dependencies) {
  const dir = path.join(root, 'global', '5');
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ dependencies }),
  );
  if (!manifest) return;
  const pkg = path.join(dir, 'node_modules', name);
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify(manifest));
}

test('reports a global dependency as pnpm ls -g lists it', async (t) => {
  const root = home(t);
  install(root, 'got', { name: 'got', version: '11.8.6' }, { got: '11' });
  assert.equal(await nodeGlobalPackageInfo('got', root), 'got 11.8.6');
  install(
    root,
    '@scope/tool',
    { name: '@scope/tool', version: '1.0.0' },
    { '@scope/tool': '^1.0.0' },
  );
  assert.equal(
    await nodeGlobalPackageInfo('@scope/tool', root),
    '@scope/tool 1.0.0',
  );
});

test('a package that is not a direct global dependency is not installed', async (t) => {
  const root = home(t);
  // Present on disk but absent from the global manifest, as after a removal.
  install(root, 'axios', { name: 'axios', version: '1.0.0' }, {});
  assert.equal(await nodeGlobalPackageInfo('axios', root), '');
  install(root, 'ws', undefined, { ws: '^8.0.0' });
  assert.equal(await nodeGlobalPackageInfo('ws', root), '');
  assert.equal(await nodeGlobalPackageInfo('toString', root), '');
});

test('uncertain layouts fall back to pnpm', async (t) => {
  assert.equal(await nodeGlobalPackageInfo('got', undefined), undefined);
  assert.equal(
    await nodeGlobalPackageInfo('got', path.join(os.tmpdir(), 'ql-none')),
    undefined,
  );
  assert.equal(await nodeGlobalPackageInfo('got', home(t, [])), undefined);
  assert.equal(
    await nodeGlobalPackageInfo('got', home(t, ['5', '6'])),
    undefined,
  );
  const root = home(t);
  install(
    root,
    'alias',
    { name: 'real-package', version: '2.0.0' },
    { alias: 'npm:real-package@2' },
  );
  assert.equal(await nodeGlobalPackageInfo('alias', root), undefined);
  for (const name of ['../etc', 'a/b/c', '', 'got; rm -rf /'])
    assert.equal(await nodeGlobalPackageInfo(name, root), undefined);
});
