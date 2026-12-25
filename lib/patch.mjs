import { safeName } from './scan.mjs';

// A patch may contain several edits on one line. Validate every offset against
// the original text so an old result cannot silently replace a different URL.
export function rewriteLine(original, rows) {
  let right = original.length;
  let updated = original;
  for (const row of [...rows].sort((a, b) => b.column - a.column)) {
    const start = row.column - 1, end = start + row.target.length;
    if (!row.suggestion || /[\r\n]/.test(row.suggestion) || start < 0 || end > right ||
        original.slice(start, end) !== row.target) throw new Error('The original text has changed. Scan again.');
    updated = updated.slice(0, start) + row.suggestion + updated.slice(end);
    right = start;
  }
  return updated;
}

export function makePatch(files, rows) {
  const byFile = new Map();
  for (const row of rows) {
    if (!row.suggestion) continue;
    if (!safeName(row.file) || !files.has(row.file)) throw new Error('Invalid patch path');
    if (!byFile.has(row.file)) byFile.set(row.file, new Map());
    const changes = byFile.get(row.file), n = row.line - 1;
    if (!changes.has(n)) changes.set(n, []);
    changes.get(n).push(row);
  }
  const output = [];
  for (const [file, changes] of byFile) {
    const text = files.get(file);
    const lines = text.split('\n');
    const terminated = text.endsWith('\n');
    if (terminated) lines.pop();
    const ranges = [];
    for (const i of [...changes.keys()].sort((a, b) => a - b)) {
      if (i < 0 || i >= lines.length) throw new Error('Invalid patch line');
      const start = Math.max(i - 3, 0), end = Math.min(i + 4, lines.length);
      if (ranges.length && ranges.at(-1).end >= start) ranges.at(-1).end = end;
      else ranges.push({ start, end });
    }
    const tab = file.includes(' ') ? '\t' : '';
    output.push('--- a/' + file + tab, '+++ b/' + file + tab);
    for (const { start, end } of ranges) {
      const address = (start + 1) + ',' + (end - start);
      output.push('@@ -' + address + ' +' + address + ' @@');
      for (let i = start; i < end; i++) {
        const add = value => {
          output.push(value);
          if (i === lines.length - 1 && !terminated) output.push('\\ No newline at end of file');
        };
        if (changes.has(i)) {
          add('-' + lines[i]);
          add('+' + rewriteLine(lines[i], changes.get(i)));
        } else add(' ' + lines[i]);
      }
    }
  }
  return output.length ? output.join('\n') + '\n' : '';
}
