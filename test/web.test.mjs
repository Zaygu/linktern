import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readZip, readFolder } from '../web/import.mjs';
import { exampleProject } from '../web/sample.mjs';
import { scan } from '../lib/scan.mjs';
import { makePatch } from '../lib/patch.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.split('<script type="module">')[1].split('</script>')[0];

function fakeFile(path, contents) {
  const blob = new Blob([contents]);
  return { webkitRelativePath: path, size: blob.size, arrayBuffer: () => blob.arrayBuffer() };
}

test('folder input strips the selected folder prefix and loads only documents', async () => {
  const img = { webkitRelativePath: 'sample/a.jpg', size: 1000, arrayBuffer: () => assert.fail('Unexpected binary read') };
  const result = await readFolder([fakeFile('sample/docs/note.md', '![](../a.jpg)'), img]);
  assert.equal(scan(result).summary.valid, 1);
  assert.equal(result.get('a.jpg'), null);
});

test('invalid and oversized inputs produce an error, never a false green check', async () => {
  await assert.rejects(readZip(new Blob(['not a zip'])), /ZIP/);
  await assert.rejects(readFolder([fakeFile('dir/../data.md', 'x')]), /Invalid/);
  await assert.rejects(readFolder([fakeFile('root/f.txt', 'text')]), /No Markdown/);
  await assert.rejects(readFolder([{ webkitRelativePath: 'root/a.md', size: 2097153 }]), /limit/);
});

// A stored ZIP containing kit-main/README.md with the text "# Kit\n".
const tinyZip = 'UEsDBBQAAAAAAPeAmV1Ag65RBgAAAAYAAAASAAAAa2l0LW1haW4vUkVBRE1FLm1kIyBLaXQKUEsBAhQDFAAAAAAA94CZXUCDrlEGAAAABgAAABIAAAAAAAAAAAAAAIABAAAAAGtpdC1tYWluL1JFQURNRS5tZFBLBQYAAAAAAQABAEAAAAA2AAAAAAA=';
test('imports a classic ZIP, checks its integrity and strips the GitHub wrapper', async () => {
  const bytes = Buffer.from(tinyZip, 'base64');
  const entries = await readZip(new Blob([bytes]));
  assert.equal(entries.get('README.md'), '# Kit\n');
  bytes[bytes.indexOf('# Kit')] = 42;
  await assert.rejects(readZip(new Blob([bytes])), /damaged/);
});

test('demo includes only reproducible results and one unresolved item', () => {
  const repo = exampleProject();
  const result = scan(repo);
  assert.deepEqual(result.summary, { documents: 9, checked: 40, valid: 35, issues: 5, fixable: 4, skipped: 3 });
  assert.match(makePatch(repo, result.rows), /\+Read the \[Quick start\]\(docs\/quickstart.md\)/);
});

test('offline bundle has unique static element IDs, no remote assets and no remaining imports', () => {
  const ids = [...html.matchAll(/\bid="([\w-]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//);
  assert.doesNotMatch(script, /^(?:import|export) /m);
  assert.match(html, /connect-src 'none'/);
});

// Exercise actual bundled event handlers against a small, deterministic test
// double. This is a startup and state test, not a browser layout test.
test('bundle starts, stages one fix, reviews the patch and filters results', async () => {
  const nodes = new Map();
  function get(id) {
    if (!nodes.has(id)) {
      const node = {
        id, value: '', innerHTML: '', style: {}, classList: { toggle() {} },
        scrollTo() {}, focus() {}, addEventListener() {},
        showModal() { this.open = true; }, close() { this.open = false; }
      };
      nodes.set(id, node);
    }
    return nodes.get(id);
  }
  const document = { getElementById: get, querySelectorAll: () => [], addEventListener() {} };
  const clipboard = { async writeText(text) { this.value = text; } };
  const start = new Function('document', 'navigator', 'setTimeout', 'clearTimeout', '"use strict";\n' + script);
  start(document, { clipboard }, () => {}, () => {});
  assert.equal(get('projectName').textContent, 'harbor-kit');
  assert.match(get('detail').innerHTML, /Case mismatch/);
  await get('copyLink').onclick();
  assert.equal(clipboard.value, 'docs/quickstart.md');
  get('stage').onclick();
  assert.equal(get('stageCount').textContent, 1);
  get('review').onclick();
  assert.match(get('dialogBody').innerHTML, /--- a\/README.md/);
  get('allPatch').onclick();
  assert.equal(get('stageCount').textContent, 4);
  get('emptyPatch').onclick();
  assert.equal(get('stageCount').textContent, 0);
  get('query').value = 'briefing';
  get('query').oninput();
  assert.match(get('detail').innerHTML, /Missing file/);
  get('open').onclick();
  const demoInput = { files: [fakeFile('root/README.md', '[name](<b&c.md>)')] };
  await get('folderPicker').onchange({ target: demoInput });
  assert.equal(get('projectName').textContent, 'root');
  assert.match(get('results').innerHTML, /b&amp;c\.md/);
});
