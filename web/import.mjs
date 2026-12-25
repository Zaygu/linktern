import { isMarkdown } from '../lib/markdown.mjs';
import { safeName, shouldSkip } from '../lib/scan.mjs';

const MAX_FILES = 30000;
const MIB = 1024 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

async function loadEntries(entries, stripWrapper) {
  if (entries.length > MAX_FILES) throw new Error('This project exceeds the 30,000 file browser limit. Try the CLI.');
  const visible = entries.filter(entry => !shouldSkip(entry.path));
  const prefix = visible[0]?.path.split('/')[0] + '/';
  const strip = stripWrapper && visible.every(entry => entry.path.startsWith(prefix));
  const files = new Map();
  let bytes = 0;
  for (const entry of visible) {
    const path = strip ? entry.path.slice(prefix.length) : entry.path;
    if (!safeName(path) || files.has(path)) throw new Error('Invalid or duplicate filename in project.');
    if (!isMarkdown(path)) { files.set(path, null); continue; }
    bytes += entry.size;
    if (entry.size > 2 * MIB || bytes > 24 * MIB) {
      throw new Error('Browser limit reached. Use UTF-8 documents under 2 MiB each and 24 MiB in total.');
    }
    const data = await entry.read();
    try { files.set(path, utf8.decode(data)); }
    catch { throw new Error('Convert ' + path + ' to UTF-8 and retry.'); }
  }
  if (![...files.keys()].some(isMarkdown)) throw new Error('No Markdown documents found. Choose the project root.');
  return files;
}

export async function readFolder(input) {
  const entries = Array.from(input, file => ({
    path: file.webkitRelativePath || file.name, size: file.size, read: () => file.arrayBuffer()
  }));
  return loadEntries(entries, Boolean(input[0]?.webkitRelativePath));
}

async function inflate(data, expected) {
  if (typeof DecompressionStream === 'undefined') throw new Error('Use a newer browser or open a folder instead.');
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = new Uint8Array(expected);
  let at = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (at + chunk.value.length > expected) throw new Error('ZIP size mismatch.');
      out.set(chunk.value, at);
      at += chunk.value.length;
    }
  } finally { await reader.cancel(); }
  if (at !== expected) throw new Error('Incomplete ZIP entry.');
  return out;
}

// Classic, single-disk ZIP only. Use browser streams for raw DEFLATE. No
// archive entry is written to disk or treated as HTML, script, or a URL.
export async function readZip(blob) {
  if (blob.size > 64 * MIB) throw new Error('ZIP exceeds 64 MiB. Open the project folder instead.');
  const data = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(data.buffer);
  const u16 = at => view.getUint16(at, true);
  const u32 = at => view.getUint32(at, true);
  const invalid = () => { throw new Error('Unsupported or damaged ZIP. Extract it and open the folder instead.'); };
  let end = data.length - 22;
  const first = Math.max(0, end - 65535);
  while (end >= first && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== data.length)) end--;
  if (end < first || u16(end + 4) || u16(end + 6) || u16(end + 8) !== u16(end + 10)) invalid();
  const count = u16(end + 10);
  let pos = u32(end + 16);
  if (count > MAX_FILES || pos + u32(end + 12) !== end) invalid();
  const central = pos;
  const entries = [];
  const decoded = (start, length) => utf8.decode(data.subarray(start, start + length));
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) invalid();
    const flags = u16(pos + 8), method = u16(pos + 10), crc = u32(pos + 16);
    const packed = u32(pos + 20), size = u32(pos + 24), nameLength = u16(pos + 28);
    const local = u32(pos + 42), type = u32(pos + 38) >>> 28;
    const path = decoded(pos + 46, nameLength);
    pos += 46 + nameLength + u16(pos + 30) + u16(pos + 32);
    if (pos > end || (flags & 1)) invalid();
    if (path.endsWith('/') || type === 10 || shouldSkip(path)) continue;
    if (!safeName(path)) invalid();
    entries.push({ path, size, async read() {
      if (local + 30 > central || u32(local) !== 0x04034b50 || u16(local + 8) !== method) invalid();
      const start = local + 30 + u16(local + 26) + u16(local + 28);
      if (start + packed > central || decoded(local + 30, u16(local + 26)) !== path) invalid();
      const compressed = data.subarray(start, start + packed);
      if (method !== 0 && method !== 8) invalid();
      const bytes = method === 8 ? await inflate(compressed, size) : compressed;
      if (bytes.length !== size) invalid();
      let check = -1;
      for (const byte of bytes) {
        check ^= byte;
        for (let b = 0; b < 8; b++) check = (check >>> 1) ^ (check & 1 ? 0xedb88320 : 0);
      }
      if ((~check >>> 0) !== crc) invalid();
      return bytes;
    } });
  }
  if (pos !== end) invalid();
  return loadEntries(entries, true);
}
