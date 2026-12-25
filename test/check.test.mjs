import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown } from '../lib/markdown.mjs';
import { scan } from '../lib/scan.mjs';
import { makePatch, rewriteLine } from '../lib/patch.mjs';

function check(text, others = {}) {
  return scan(new Map(Object.entries({ 'README.md': text, ...others })));
}

test('checks local destinations and counts skipped schemes', () => {
  const report = check('[a](a.md) [b](https://test.invalid) [c](mailto:a@b) [d](//example.org/a) [e](data:text/plain,ok)', { 'a.md': '' });
  assert.deepEqual(report.summary, { documents: 2, checked: 1, valid: 1, issues: 0, fixable: 0, skipped: 4 });
});

test('finds nested, relative and root paths, directories and encoded names', () => {
  const result = check('# Intro', {
    'docs/guide.md': '[a](../README.md#intro) [b](/docs/) ![](img/Map%20A.png) [c](../) [d](./guide.md?raw=true)',
    'docs/img/Map A.png': null
  });
  assert.equal(result.summary.valid, 5);
});

test('handles duplicate headings, explicit HTML ids, link text, and setext', () => {
  const doc = '# My [API](#setup) & `CLI`!\n## Setup\n## Setup\n## Setup-1\n## Setup\nKey index\n---\n<a name="keep"></a>';
  const { anchors } = parseMarkdown(doc);
  assert.deepEqual([...anchors], ['my-api--cli', 'setup', 'setup-1', 'setup-1-1', 'setup-2', 'key-index', 'keep']);
});

test('moves only when a basename has a unique destination', () => {
  const { rows } = check('[a](old/news.md#updates) [b](img.png)', {
    'blog/news.md': '## Updates', 'a/img.png': null, 'b/img.png': null
  });
  assert.equal(rows[0].suggestion, 'blog/news.md#updates');
  assert.equal(rows[1].code, 'missing');
  assert.equal(rows[1].suggestion, undefined);
});

test('preserves case-sensitive siblings', () => {
  const { rows } = check('[a](a.png) [b](a.PnG)', { 'a.png': null, 'A.PNG': null });
  assert.equal(rows[0].code, 'ok');
  assert.equal(rows[1].code, 'missing');
  assert.equal(rows[1].suggestion, undefined);
});

test('fixes path and fragment together and preserves the query', () => {
  const [row] = check('[a](./Doc.MD?raw=1#installtion)', { 'doc.md': '## Installation' }).rows;
  assert.equal(row.suggestion, './doc.md?raw=1#installation');
  assert.equal(row.code, 'anchor');
});

test('never suggests a path fix with a still-broken Markdown heading', () => {
  const [row] = check('[a](Doc.md#unsupported)', { 'doc.md': '## Intro' }).rows;
  assert.equal(row.code, 'anchor');
  assert.equal(row.suggestion, null);
});

test('case suggestions retain root paths and percent encoding', () => {
  const report = check('[a](/docs/SET%20UP.md#setup)', { 'Docs/Set Up.md': '# Setup' });
  assert.equal(report.rows[0].suggestion, '/Docs/Set%20Up.md#setup');
});

test('does not propose a tied spelling correction', () => {
  const report = check('# Cards\n# Cares\n[test](#carxs)');
  assert.equal(report.rows[0].suggestion, null);
});

test('skips code fences of both types, inline code, comments and escapes', () => {
  const source = [
    '`[a](a)`   ````', '```', '[b](b)', '```', '~~~~js', '[c](c)', '~~~', '[d](d)', '~~~~',
    '    [e](e)', '<!-- [f](f)', 'ignored --> [here](ok)', '\\[g](g)'
  ].join('\n');
  // Inline spans of unequal tick length are not fences in this example.
  assert.deepEqual(parseMarkdown(source).links.map(l => l.target), ['ok']);
});

test('handles nested links, angle destinations, definitions, titles and images', () => {
  const doc = '[![img](a.png)](file(test).md "the file")\n[ref]: <file name.md>\n<img src="map.gif"> <a href="link">text</a>';
  const { links } = parseMarkdown(doc);
  assert.deepEqual(links.map(l => l.target), ['a.png', 'file(test).md', 'file name.md', 'map.gif', 'link']);
  assert.deepEqual(links.map(l => l.kind), ['image', 'link', 'reference', 'image', 'link']);
  for (const entry of links) {
    assert.equal(doc.split('\n')[entry.line - 1].slice(entry.column - 1, entry.column - 1 + entry.target.length), entry.target);
  }
});

test('distinguishes invalid paths from bad percent escapes', () => {
  const result = check('[a](../bad) [b](%zz) [c](%2e%2e/private) [d](x%00y)');
  assert.deepEqual(result.rows.map(l => l.code), ['outside', 'encoding', 'outside', 'outside']);
});

test('checks only file presence for a non-Markdown fragment', () => {
  const [row] = check('[a](diagram.svg#icon)', { 'diagram.svg': null }).rows;
  assert.equal(row.code, 'ok');
  assert.equal(row.fragmentChecked, false);
});

test('handles international anchors and path names', () => {
  const result = check('[a](%C3%A9.md#快速-開始)', { 'é.md': '# 快速 開始' });
  assert.equal(result.summary.valid, 1);
});

test('ignores generated dependency trees and version-control data', () => {
  const result = check('plain', { 'node_modules/l/README.md': '[b](bad)', '.git/o.md': '[a](bad)' });
  assert.equal(result.summary.documents, 1);
});

test('rejects untrusted source paths and impossible or overlapping patches', () => {
  assert.throws(() => check('', { '../local.md': '' }), /Unsupported/);
  const [row] = check('[a](a.md)', { 'A.md': '' }).rows;
  assert.throws(() => rewriteLine('[a](b.md)', [row]), /changed/);
  assert.throws(() => rewriteLine('[a](a.md)', [row, row]), /changed/);
  assert.throws(() => makePatch(new Map(), [row]), /Invalid/);
});
