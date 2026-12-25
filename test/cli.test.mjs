import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';

const cli = fileURLToPath(new URL('../bin/linktern.mjs', import.meta.url));
function fixture(t, source = '[a](wrong.md)', name = 'Read me.md') {
  const dir = mkdtempSync(join(tmpdir(), 'linktern-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'docs'));
  writeFileSync(join(dir, 'docs', 'good.md'), '# Start\n');
  writeFileSync(join(dir, name), source);
  return {
    run(...args) { return spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: 'utf8' }); },
    apply(patch) {
      for (const options of [['--check'], []]) {
        const result = spawnSync('git', ['apply', ...options, '-'], { input: patch, cwd: dir, encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr);
      }
    },
    read() { return readFileSync(join(dir, name), 'utf8'); }
  };
}

test('CLI returns actionable positions, machine-readable results and correct status', t => {
  const { run } = fixture(t);
  const plain = run();
  assert.equal(plain.status, 1);
  assert.match(plain.stdout, /Read me\.md:1:5/);
  assert.equal(JSON.parse(run('--json').stdout).rows[0].code, 'missing');
  assert.match(run('--github').stdout, /::error file=Read me.md,line=1,col=5/);
  assert.equal(run('--patch').stdout, '');
  assert.equal(run('--json', '--patch').status, 2);
  assert.equal(run('nonexistent').status, 2);
  assert.equal(run('--help').status, 0);
});

for (const eol of ['\n', '\r\n']) {
  for (const last of [true, false]) {
    test(`git apply round trip · ${JSON.stringify(eol)} · final newline ${last}`, t => {
      const original = ['[a](DOCS/good.md) [b](docs/Good.md)', ...Array(10).fill('Text'), '[c](old/good.md#start)'].join(eol) + (last ? eol : '');
      const { run, apply, read } = fixture(t, original);
      const patch = run('--patch');
      assert.equal(patch.status, 1);
      assert.equal(read(), original);
      apply(patch.stdout);
      assert.equal(read(), original.replaceAll('DOCS/', 'docs/').replaceAll('Good.md', 'good.md').replace('old/', 'docs/'));
      assert.equal(run().status, 0);
      assert.equal(run('--patch').stdout, '');
    });
  }
}

test('GitHub annotations escape file delimiters and message percent signs', t => {
  const { run } = fixture(t, '[a](bad%20path)', 'a,b%.md');
  assert.match(run('--github').stdout, /file=a%2Cb%25.md,.*bad%2520path/);
});

test('rejects invalid UTF-8 and reports input error', t => {
  const { run } = fixture(t, Buffer.from([0xff]));
  assert.equal(run('--json').status, 2);
});
