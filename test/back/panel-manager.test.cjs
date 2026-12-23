const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Runs share.sh panel helpers with recording stubs for pm2 and process tools.
function run(t, manager, body) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ql-panel-manager-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  fs.mkdirSync(bin);
  for (const name of ['pm2', 'pkill', 'pgrep', 'node']) {
    const exit = name === 'pgrep' ? 1 : 0;
    fs.writeFileSync(
      path.join(bin, name),
      `#!/bin/bash\necho "${name} $*" >> "$CALLS"\nexit ${exit}\n`,
      { mode: 0o755 },
    );
  }
  const calls = path.join(root, 'calls');
  fs.writeFileSync(calls, '');
  const script = `
. shell/share.sh
t() { :; }
restore_env_vars() { :; }
load_node_runtime_args() { ql_node_runtime_args=(); }
dir_root="$ROOT"
dir_log="$ROOT"
${body}
wait
`;
  const result = spawnSync('bash', ['-c', script], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      CALLS: calls,
      ROOT: root,
      QL_CONTAINER: 'false',
      QL_PANEL_MANAGER: manager,
    },
  });
  assert.equal(result.status, 0, result.stderr);
  return fs
    .readFileSync(calls, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split(' ')[0]);
}

test('direct panel manager never starts the PM2 daemon', (t) => {
  const calls = run(t, 'node', 'delete_pm2; reload_pm2');
  assert.equal(calls.includes('pm2'), false, calls.join(','));
  assert.ok(calls.includes('node'), 'backend is started directly');
  assert.ok(calls.includes('pkill'), 'old backend is stopped');
});

test('PM2 stays the default panel manager', (t) => {
  const calls = run(t, '', 'delete_pm2; reload_pm2');
  assert.ok(calls.includes('pm2'), calls.join(','));
  assert.equal(calls.includes('node'), false, 'PM2 started the backend');
});
