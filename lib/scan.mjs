import { isMarkdown, parseMarkdown } from './markdown.mjs';

const ignored = new Set(['.git', '.hg', '.svn', 'node_modules', '__MACOSX', '.venv']);
export function shouldSkip(path) {
  return path.split('/').some(part => ignored.has(part));
}

export function safeName(path) {
  return typeof path === 'string' && !/[\u0000-\u001f\u007f\\]/.test(path) &&
    !/^[a-z]:/i.test(path) && !path.split('/').some(s => !s || s === '.' || s === '..' || /^\.git$/i.test(s));
}

function normalize(from, path) {
  if (!path) return from;
  const parts = path.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/');
}

function urlPath(from, to, original) {
  const dest = to ? to.split('/') : [];
  const source = from.split('/').slice(0, -1);
  if (original.startsWith('/')) return '/' + dest.map(encodePart).join('/');
  while (dest.length && dest[0] === source[0]) { dest.shift(); source.shift(); }
  const prefix = source.length ? '../'.repeat(source.length) : original.startsWith('./') ? './' : '';
  let result = prefix + dest.map(encodePart).join('/');
  if (original.endsWith('/') && result && !result.endsWith('/')) result += '/';
  return result || './';
}

function encodePart(part) {
  return encodeURIComponent(part).replace(/[()']/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
}

function addUnique(index, key, value) {
  if (!index.has(key)) index.set(key, value);
  else if (index.get(key) !== value) index.set(key, null);
}

// Only a single close match is offered. A tied answer is left to the author.
function closeHeading(fragment, anchors) {
  const needle = fragment.toLowerCase();
  if (anchors.has(needle)) return needle;
  if (needle.length > 112 || anchors.size > 1500) return null;
  const threshold = needle.length >= 8 ? 2 : needle.length >= 4 ? 1 : 0;
  let best = threshold + 1, winner = null;
  for (const id of anchors) {
    if (Math.abs(needle.length - id.length) > threshold) continue;
    const words = id.toLowerCase();
    let row = Array.from({ length: words.length + 1 }, (_, i) => i);
    for (let i = 1; i <= needle.length; i++) {
      const next = [i];
      for (let j = 1; j <= words.length; j++) {
        next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(needle[i-1] !== words[j-1]));
      }
      row = next;
    }
    const distance = row[words.length];
    if (distance === best) winner = null;
    else if (distance < best) { winner = id; best = distance; }
  }
  return winner;
}

function inspect(file, link, index) {
  const target = link.target.replace(/\\([\\()[\] #])/g, '$1').replaceAll('&amp;', '&');
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target.trim())) return null;
  const [, pathPart, query = '', hash = ''] = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(target);
  const base = { file, ...link };
  let raw, fragment;
  try {
    raw = decodeURIComponent(pathPart);
    fragment = decodeURIComponent(hash.slice(1));
  } catch {
    return { ...base, code: 'encoding' };
  }
  const path = normalize(file, raw);
  if (path === null || raw.includes('\\') || raw.includes('\0')) return { ...base, code: 'outside' };
  const { paths, names, lower, documents, directories } = index;
  let found = path, code = 'ok', suggestion = null;
  if (!paths.has(path) || (raw.endsWith('/') && !directories.has(path))) {
    const folded = lower.get(path.toLowerCase());
    const moved = names.get(path.split('/').at(-1).toLowerCase());
    if (folded != null && folded !== path) {
      found = folded;
      code = 'case';
    } else if (moved && moved !== path && !raw.endsWith('/') && !lower.has(path.toLowerCase())) {
      found = moved;
      code = 'moved';
    } else return { ...base, code: 'missing' };
    if (raw.endsWith('/') && !directories.has(found)) return { ...base, code: 'missing' };
    suggestion = urlPath(file, found, pathPart) + query + hash;
  }
  const anchors = documents.get(found)?.anchors;
  if (fragment && anchors && !anchors.has(fragment)) {
    const nearest = closeHeading(fragment, anchors);
    const dest = code === 'ok' ? pathPart : urlPath(file, found, pathPart);
    suggestion = nearest ? dest + query + '#' + encodePart(nearest) : null;
    code = 'anchor';
  }
  return { ...base, code, resolved: found, suggestion, fragmentChecked: Boolean(fragment && anchors) };
}

// Inputs are portable repository paths and UTF-8 text. A non-document only needs a name.
export function scan(files) {
  const paths = new Set(['']);
  const directories = new Set(['']);
  const names = new Map(), lower = new Map(), documents = new Map();
  for (const file of [...files.keys()].sort()) {
    if (shouldSkip(file)) continue;
    if (!safeName(file)) throw new Error('Unsupported path in input: ' + file);
    paths.add(file);
    const parts = file.split('/');
    addUnique(names, parts.pop().toLowerCase(), file);
    let dir = '';
    for (const part of parts) {
      dir = dir ? dir + '/' + part : part;
      directories.add(dir);
      paths.add(dir);
    }
    if (isMarkdown(file)) {
      const source = files.get(file);
      if (typeof source !== 'string') throw new Error('Missing Markdown text for ' + file);
      documents.set(file, parseMarkdown(source));
    }
  }
  for (const path of paths) addUnique(lower, path.toLowerCase(), path);
  const index = { paths, directories, names, lower, documents };
  const rows = [];
  let skipped = 0, issues = 0, fixable = 0;
  for (const [file, doc] of documents) {
    for (const link of doc.links) {
      const result = inspect(file, link, index);
      if (!result) { skipped++; continue; }
      if (result.code !== 'ok') issues++;
      if (result.suggestion) fixable++;
      rows.push(result);
    }
  }
  return { summary: { documents: documents.size, checked: rows.length, valid: rows.length - issues,
    issues, fixable, skipped }, rows };
}

export const labels = {
  case: 'Case mismatch',
  moved: 'Moved file',
  anchor: 'Missing heading',
  missing: 'Missing file',
  encoding: 'Invalid encoding',
  outside: 'Invalid path',
  ok: 'Valid link'
};
