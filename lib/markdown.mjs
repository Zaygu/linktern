// Extract source positions for the common single-line Markdown forms we can patch.
// Every column is a one-based UTF-16 position in the original source line.
export const isMarkdown = path => /\.(?:md|markdown|mdx|mdown)$/i.test(path);

function blankCode(line, state) {
  const out = [];
  let i = 0;
  while (i < line.length) {
    if (state.comment || line.startsWith('<!--', i)) {
      const end = line.indexOf('-->', i + (state.comment ? 0 : 4));
      state.comment = end < 0;
      const stop = end < 0 ? line.length : end + 3;
      out.push(' '.repeat(stop - i));
      i = stop;
    } else if (line[i] === '\\') {
      out.push(line.slice(i, i + 2));
      i += 2;
    } else if (line[i] === '`') {
      let start = i;
      while (line[i] === '`') i++;
      const ticks = line.slice(start, i);
      let end = line.indexOf(ticks, i);
      while (end !== -1 && line[end + ticks.length] === '`') {
        end += ticks.length;
        while (line[end] === '`') end++;
        end = line.indexOf(ticks, end);
      }
      if (end < 0) out.push(ticks);
      else {
        i = end + ticks.length;
        // Keep the text in headings, but hide link punctuation in code.
        out.push(line.slice(start, i).replace(/[[\]()<>]/g, ' '));
      }
    } else out.push(line[i++]);
  }
  return out.join('');
}

function extractHeading(text) {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*+|~~|`+)(.+?)\1/g, '$2')
    .replace(/(^|\s)_{1,2}(.+?)_{1,2}(?=$|\s)/g, '$1$2')
    .replace(/&(?:amp|gt|lt|quot|apos|#\d+);/gi, '')
    .trim().toLowerCase()
    .replace(/[^\p{Letter}\p{Number}\p{Mark}\p{Connector_Punctuation} -]/gu, '')
    .replaceAll(' ', '-');
}

function readDestination(line, start, inline) {
  let i = start;
  while (line[i] === ' ' || line[i] === '\t') i++;
  const angle = line[i] === '<';
  if (angle) i++;
  const first = i;
  let depth = 0;
  for (; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && i + 1 < line.length) { i++; continue; }
    if (angle) {
      if (ch === '>') break;
    } else if (/\s/.test(ch)) break;
    else if (ch === '(') depth++;
    else if (ch === ')') {
      if (depth === 0) break;
      depth--;
    }
  }
  if (depth || (angle && line[i] !== '>')) return;
  const end = i;
  if (angle) i++;
  if (inline && line[i] !== ')') {
    const suffix = line.slice(i).match(/^\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\([^)]*\))?\s*\)/);
    if (!suffix) return;
    i += suffix[0].length - 1;
  }
  return { first, end, stop: i };
}

export function parseMarkdown(source) {
  const links = [];
  const anchors = new Set();
  const generated = new Set();
  const counts = new Map();
  const state = { comment: false };
  let fence = null;
  let previous = '';
  function heading(text) {
    const stem = extractHeading(text);
    let suffix = counts.get(stem) || 0;
    let id = suffix ? stem + '-' + suffix : stem;
    while (generated.has(id)) id = stem + '-' + ++suffix;
    counts.set(stem, suffix);
    generated.add(id);
    if (id) anchors.add(id);
  }
  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    const line = index === 0 ? raw.replace(/^\uFEFF/, ' ') : raw;
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      continue;
    }
    if (marker && !state.comment) { fence = marker[1]; previous = ''; continue; }
    if (!state.comment && /^(?: {4}|\t)/.test(line)) { previous = ''; continue; }
    const body = blankCode(line, state);
    const hash = /^ {0,3}#{1,6}[ \t]+(.+?)\s*$/.exec(body);
    const underline = /^ {0,3}(?:=+|-+)\s*$/.test(body);
    if (hash) heading(hash[1].replace(/\s+#+$/, ''));
    else if (previous && underline) heading(previous);
    previous = (hash || underline) ? '' : body.trim();

    function record(first, end, kind) {
      const target = line.slice(first, end);
      if (target) links.push({ target, kind, line: index + 1, column: first + 1 });
    }
    const ref = /^ {0,3}\[[^\]]+\]:\s*/.exec(body);
    if (ref) {
      const pos = readDestination(body, ref[0].length, false);
      if (pos) record(pos.first, pos.end, 'reference');
      continue;
    }
    const opens = [];
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '\\') { i++; continue; }
      if (body[i] === '[') opens.push(i);
      if (body[i] === ']' && opens.length) {
        const start = opens.pop();
        if (body[i + 1] !== '(') continue;
        const pos = readDestination(body, i + 2, true);
        if (!pos) continue;
        record(pos.first, pos.end, body[start - 1] === '!' ? 'image' : 'link');
        i = pos.stop;
      }
      if (body[i] === '<') {
        const tag = /^<(a|img|[a-z][\w-]*)\s+([^>]*)>/i.exec(body.slice(i));
        if (!tag) continue;
        const name = tag[1].toLowerCase();
        for (const attr of tag[0].matchAll(/\s(href|src|id|name)\s*=\s*(["'])(.*?)\2/gi)) {
          const key = attr[1].toLowerCase();
          if (key === 'id' || (name === 'a' && key === 'name')) anchors.add(attr[3]);
          if ((name === 'a' && key === 'href') || (name === 'img' && key === 'src')) {
            const first = i + attr.index + attr[0].indexOf(attr[2]) + 1;
            record(first, first + attr[3].length, name === 'img' ? 'image' : 'link');
          }
        }
        i += tag[0].length - 1;
      }
    }
  }
  return { links, anchors };
}
