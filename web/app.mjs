import { scan, labels } from '../lib/scan.mjs';
import { makePatch } from '../lib/patch.mjs';
import { exampleProject } from './sample.mjs';
import { readFolder, readZip } from './import.mjs';

const $ = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const icon = name => `<svg class="ico" aria-hidden="true"><use href="#${name}"></use></svg>`;
const count = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's');
const types = { moved: 'moved', missing: 'broken', outside: 'alert', anchor: 'hash', encoding: 'alert', ok: 'good' };
const tile = code => `<span class="tile ${code}" aria-hidden="true">${code === 'case' ? 'Aa' : icon(types[code])}</span>`;
const descriptions = {
  case: 'The spelling matches a file, but the capitalisation differs. This link can break on a case-sensitive system.',
  missing: 'No file matches this path. Restore the file or look for its new location. There is no unique replacement to suggest.',
  moved: 'There is one file with this name in a different location. Check that it’s the file you intended before adding the fix.',
  encoding: 'This destination contains an invalid percent escape. Check the spelling or use %25 for a literal percent sign.',
  outside: 'This path leaves the project or uses an unsupported separator. Keep the link inside the repository and use forward slashes.',
  anchor: 'The section ID is missing from the destination document. Check for a renamed heading or a spelling error.',
  ok: 'The local destination exists in this project.'
};

let files, report, selected, visible, tab, demo;
let timer, loadSerial = 0;
const staged = new Set();
const dialog = $('popup');
const batchSize = 100;
let windowStart = 0;

function notify(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { $('notice').hidden = true; }, 3000);
}

function showDialog(title, html, wide = false) {
  $('dialogTitle').textContent = title;
  $('dialogBody').innerHTML = html;
  dialog.classList.toggle('wide', wide);
  if (!dialog.open) dialog.showModal();
}

function download(filename, type, data) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function useProject(next, title, kind) {
  const result = scan(next);
  files = next;
  report = result;
  demo = kind === 'Demo';
  staged.clear();
  $('query').value = '';
  $('projectName').textContent = title;
  $('projectName').title = title;
  $('sourceKind').textContent = kind;
  $('reset').textContent = demo ? 'Reset demo' : 'Clear & load demo';
  const { documents, checked, valid, skipped, issues, fixable } = result.summary;
  $('meta').innerHTML = [count(documents, 'Markdown file'), count(checked, 'local link'), skipped + ' external skipped']
    .map(value => '<span>' + value + '</span>').join('<i></i>');
  $('bar').style.background = checked ? '' : '#49636b';
  $('passing').style.width = (checked ? valid * 100 / checked : 0) + '%';
  $('counts').innerHTML = `<span>${icon('good')}${valid} valid</span><span>${icon('alert')}${count(issues, 'issue')}</span><span>${icon('wrench')}${fixable} fixable</span>`;
  tab = issues ? 'Issues' : 'All';
  filterRows();
  dialog.close();
}

function filterRows() {
  const query = $('query').value.toLowerCase().trim();
  const { issues, valid, checked } = report.summary;
  const totals = { Issues: issues, Passed: valid, All: checked };
  $('tabs').innerHTML = Object.entries(totals).map(([key, n]) =>
    `<button class="tab" data-tab="${key}" aria-pressed="${tab === key}">${key}<span class="badge">${n}</span></button>`).join('');
  visible = report.rows.filter(r => {
    if ((tab === 'Issues' && r.code === 'ok') || (tab === 'Passed' && r.code !== 'ok')) return false;
    return !query || [r.file, r.target, r.suggestion, labels[r.code]].join(' ').toLowerCase().includes(query);
  });
  windowStart = selected = 0;
  renderRows();
  $('results').scrollTo(0, 0);
}

function renderRows() {
  const results = $('results');
  $('stageCount').textContent = staged.size;
  if (!visible.length) {
    const clean = !report.summary.issues && !$('query').value;
    results.innerHTML = `<div class="empty">${icon(clean ? 'good' : 'search')}<h3>${clean ? 'No issues found' : 'No matching links'}</h3></div>`;
    $('detail').innerHTML = `<div class="empty"><h3>${!report.summary.checked ? 'No local destinations' : clean ? 'Every checked link passed' : 'Try another filter'}</h3><p>${!report.summary.checked ? 'Use a project with local Markdown links or images.' : 'Select All to see every local link in this project.'}</p><button id="showAll">Show all links</button></div>`;
    $('showAll').onclick = () => { tab = 'All'; $('query').value = ''; filterRows(); };
    return;
  }
  if (selected < windowStart || selected >= windowStart + batchSize) windowStart = selected - (selected % batchSize);
  const prior = windowStart > 0 ? `<button class="result" data-row="${windowStart - 1}">Previous links</button>` : '';
  const after = windowStart + batchSize < visible.length ? `<button class="result" data-row="${windowStart + batchSize}">Next links</button>` : '';
  const content = visible.slice(windowStart, windowStart + batchSize).map((row, i) => {
    const index = i + windowStart;
    return `<button class="result" data-row="${index}" aria-current="${index === selected}" title="${esc(labels[row.code] + ' · ' + row.target)}">
      ${tile(row.code)}<span class="linkname"><b>${esc(row.target)}</b><small>${esc(row.file)} · Line ${row.line}</small></span>
      ${staged.has(row) ? '<span class="staged" aria-label="In patch">' + icon('good') + '</span>' : icon('right')}</button>`;
  }).join('');
  results.innerHTML = prior + content + after;
  renderDetail(visible[selected]);
}

function moveTo(index, keyboard = false) {
  if (index < 0 || index >= visible.length) return;
  selected = index;
  const node = $('results').querySelector('button[aria-current="true"]');
  if (node) node.setAttribute('aria-current', 'false');
  if (selected < windowStart || selected >= windowStart + batchSize) renderRows();
  else renderDetail(visible[selected]);
  const current = $('results').querySelector(`[data-row="${index}"]`);
  current.setAttribute('aria-current', 'true');
  if (keyboard) current.focus({ preventScroll: true });
  const list = $('results');
  const rect = current.getBoundingClientRect(), parent = list.getBoundingClientRect();
  if (rect.top < parent.top || rect.bottom > parent.bottom) list.scrollTop += rect.top - parent.top;
  if (rect.left < parent.left || rect.right > parent.right) list.scrollLeft += rect.left - parent.left;
}

function renderDetail(row) {
  const { code, file, target, line, column, suggestion } = row;
  const source = files.get(file).split(/\r?\n/)[line - 1];
  const offset = column - 1;
  const preview = (value, symbol, cls) =>
    `<div class="diffLine ${cls}"><i>${symbol}</i><code>${esc(source.slice(0, offset))}<mark>${esc(value)}</mark>${esc(source.slice(offset + target.length))}</code></div>`;
  const inPatch = staged.has(row);
  let description = descriptions[code];
  if (code === 'ok' && row.fragmentChecked) description += ' The heading or explicit anchor also exists.';
  if (code === 'ok' && target.includes('#') && !row.fragmentChecked) description += ' The fragment was not checked.';
  if (code === 'anchor' && suggestion) description += ' A similar heading is available.';
  $('detail').innerHTML = `
    <div class="detailTop">
      <h3 class="label">${tile(code)}${labels[code]}</h3>
      <div class="pager"><span>${selected+1} of ${visible.length}</span>
        <button id="prev" class="square" aria-label="Previous link" ${selected === 0 ? 'disabled' : ''}>${icon('left')}</button>
        <button id="next" class="square" aria-label="Next link" ${selected === visible.length - 1 ? 'disabled' : ''}>${icon('right')}</button>
      </div>
    </div>
    <p>${esc(description)}</p>
    <div class="source">${icon('file')}<b>${esc(file)}</b> · Line ${line} · Col ${column}</div>
    <div class="diff">${preview(target, suggestion ? '−' : '', suggestion ? 'minus' : '')}${suggestion ? preview(suggestion, '+', 'plus') : ''}</div>
    <div class="fixBar">
      <button class="plain" id="copyLink">${icon('copy')}${suggestion ? 'Copy fix' : 'Copy target'}</button>
      ${suggestion ? `<button id="stage" class="${inPatch ? 'fixed' : 'primary'}">${icon(inPatch ? 'check' : 'plus')}${inPatch ? 'Remove from patch' : 'Add to patch'}</button>` : ''}
    </div>`;
  $('prev').onclick = () => moveTo(selected - 1);
  $('next').onclick = () => moveTo(selected + 1);
  $('copyLink').onclick = async () => {
    const value = suggestion || target;
    try { await navigator.clipboard.writeText(value); notify('Copied to clipboard'); }
    catch { showDialog('Copy link', `<p>Select and copy the text below.</p><pre>${esc(value)}</pre>`); }
  };
  if (suggestion) $('stage').onclick = () => {
    if (inPatch) staged.delete(row); else staged.add(row);
    renderRows();
    $('stage').focus({ preventScroll: true });
    notify(inPatch ? 'Removed from patch' : 'Added to patch · ' + staged.size + (staged.size === 1 ? ' fix' : ' fixes'));
  };
}

function reviewPatch() {
  const patch = makePatch(files, report.rows.filter(row => staged.has(row)));
  const available = report.summary.fixable;
  showDialog('Review patch', `
    <p class="dialogText">${demo ? 'This demo uses fictional files. ' : ''}${patch ? 'Check each change before applying the downloaded patch. The original files stay untouched.' : available ? 'Add individual suggestions from the report or preview all suggested changes here.' : 'No automatic suggestions for this project.'}</p>
    ${patch ? `<pre>${esc(patch)}</pre><p>From the project root, run <code>git apply --check linktern.patch</code> before <code>git apply linktern.patch</code>.</p>` : ''}
    <div class="footActions">
      ${staged.size ? '<button class="plain" id="emptyPatch">Clear</button>' : ''}
      ${staged.size < available ? `<button id="allPatch">Add all ${available} suggestions</button>` : ''}
      ${patch ? `<button class="primary" id="downloadPatch">${icon('download')}Download patch</button>` : '<button id="back" class="primary">Back to report</button>'}
    </div>`, true);
  if ($('emptyPatch')) $('emptyPatch').onclick = () => { staged.clear(); renderRows(); reviewPatch(); };
  if ($('allPatch')) $('allPatch').onclick = () => {
    for (const row of report.rows) if (row.suggestion) staged.add(row);
    renderRows();
    reviewPatch();
  };
  if ($('downloadPatch')) $('downloadPatch').onclick = () => download('linktern.patch', 'text/plain', patch);
  if ($('back')) $('back').onclick = () => dialog.close();
}

function openProject(error = '') {
  showDialog('Open a project', `
    <p class="dialogText">Select a repository root or a ZIP from GitHub. LinkTern reads Markdown and indexes filenames on this device.</p>
    ${error ? `<p role="alert">${esc(error)}</p>` : ''}
    <button class="fileButton" id="chooseFolder">${icon('folder')}<b>Choose folder<small>Scan the complete project directory</small></b>${icon('right')}</button>
    <button class="fileButton" id="chooseZip">${icon('zip')}<b>Open ZIP<small>Standard ZIP archive, up to 64 MiB</small></b>${icon('right')}</button>
    <p>${staged.size ? 'Opening another project clears the current patch.' : 'No network requests. No changes to source files.'}</p>
    <button id="loadDemo">Try the demo</button>`);
  $('chooseFolder').onclick = () => $('folderPicker').click();
  $('chooseZip').onclick = () => $('zipPicker').click();
  $('loadDemo').onclick = resetDemo;
}

async function loadProject(input, zip) {
  const items = Array.from(input.files);
  input.value = '';
  if (!items.length) return;
  const id = ++loadSerial;
  showDialog('Checking links', '<p class="dialogText">Reading your project locally…</p>');
  try {
    const title = zip ? items[0].name.replace(/\.zip$/i, '') : items[0].webkitRelativePath?.split('/')[0];
    const next = zip ? await readZip(items[0]) : await readFolder(items);
    if (id === loadSerial && dialog.open) useProject(next, title || 'My project', zip ? 'ZIP' : 'Folder');
  } catch (err) {
    if (id === loadSerial && dialog.open) openProject(err.message);
  }
}

function resetDemo() {
  loadSerial++;
  useProject(exampleProject(), 'harbor-kit', 'Demo');
}

for (const node of document.querySelectorAll('[data-icon]')) node.insertAdjacentHTML('afterbegin', icon(node.dataset.icon));
$('open').onclick = () => openProject();
$('folderPicker').onchange = event => loadProject(event.target, false);
$('zipPicker').onchange = event => loadProject(event.target, true);
$('report').onclick = () => download('linktern-report.json', 'application/json', JSON.stringify(report, null, 2) + '\n');
$('review').onclick = reviewPatch;
$('reset').onclick = () => {
  if (!staged.size || confirm('Clear the current patch and load the demo?')) resetDemo();
};
$('closeDialog').onclick = () => dialog.close();
dialog.addEventListener('close', () => { loadSerial++; });
$('query').oninput = filterRows;
$('tabs').onclick = event => {
  const key = event.target.closest('button')?.dataset.tab;
  if (key) { tab = key; filterRows(); }
};
$('results').onclick = event => {
  const item = event.target.closest('button');
  if (item) moveTo(Number(item.dataset.row), true);
};
document.addEventListener('keydown', event => {
  if (dialog.open || event.metaKey || event.altKey || event.ctrlKey) return;
  if (event.target === $('query')) {
    if (event.key === 'Escape') { $('query').value = ''; filterRows(); $('query').blur(); }
    return;
  }
  if (event.key === '/') { event.preventDefault(); $('query').focus(); }
  if (event.key === 'j' || event.key === 'k') moveTo(selected + (event.key === 'j' ? 1 : -1), true);
});
$('guide').onclick = () => showDialog('Using LinkTern', `
  <h3>1. Open the repository root</h3>
  <p>Select a local folder or a GitHub ZIP. A browser may call this an upload. Everything is processed on your device. The sample project is fictional.</p>
  <h3>2. Review each link</h3>
  <p>Check file names, letter case, moved assets and Markdown heading IDs. External URLs are skipped. Custom site routes and generated headings can need manual review.</p>
  <h3>3. Export only the changes you want</h3>
  <p>Use Add to patch, then Review patch to inspect and download a unified diff. Use Export JSON for a complete report. Both exports can contain private paths.</p>
  <h3>Keyboard</h3>
  <p>Press <kbd>/</kbd> to search, <kbd>j</kbd> and <kbd>k</kbd> to move between links, or <kbd>Esc</kbd> to close this guide.</p>
  <h3>Browser limits</h3>
  <p>UTF-8 Markdown, 2 MiB per file, 24 MiB of text, 30,000 entries. For large repositories try the command-line checker.</p>`);
resetDemo();
