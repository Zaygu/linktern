#!/usr/bin/env node
import { readdir, readFile, stat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { isMarkdown } from '../lib/markdown.mjs';
import { scan, labels, shouldSkip } from '../lib/scan.mjs';
import { makePatch } from '../lib/patch.mjs';

const help = `Usage: linktern [directory] [--json | --patch | --github]

  default    Print issues and a summary
  --json     Print every checked target and the summary
  --patch    Write a suggested unified diff to stdout. Review before applying.
  --github   Emit annotations suitable for GitHub Actions
  --help     Show this message

Exit status: 0 clean, 1 issues, 2 input or usage error. No files are changed.
`;

async function collect(root) {
  const files = new Map();
  const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  async function visit(dir) {
    for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
      const name = dir ? dir + '/' + entry.name : entry.name;
      if (shouldSkip(name) || entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) { await visit(name); continue; }
      if (!entry.isFile()) continue;
      if (!isMarkdown(name)) { files.set(name, null); continue; }
      const path = join(root, name);
      if ((await stat(path)).size > 2 * 1024 * 1024) throw new Error('Document exceeds 2 MiB: ' + name);
      try { files.set(name, utf8.decode(await readFile(path))); }
      catch { throw new Error('Cannot read UTF-8 text from ' + name); }
    }
  }
  await visit('');
  return files;
}

function escaped(value, property = false) {
  let safe = value.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  if (property) safe = safe.replaceAll(':', '%3A').replaceAll(',', '%2C');
  return safe;
}

async function main(args) {
  if (args.includes('--help') || args.includes('-h')) { process.stdout.write(help); return 0; }
  const flags = args.filter(arg => arg.startsWith('-'));
  const paths = args.filter(arg => !arg.startsWith('-'));
  if (paths.length > 1 || flags.length > 1 || flags.some(flag => !['--json', '--patch', '--github'].includes(flag))) {
    throw new Error('Invalid arguments. See --help.');
  }
  const mode = flags[0], files = await collect(resolve(paths[0] ?? '.'));
  const report = scan(files);
  const { documents, checked, skipped, issues, fixable } = report.summary;
  if (mode === '--json') console.log(JSON.stringify(report, null, 2));
  else if (mode === '--patch') process.stdout.write(makePatch(files, report.rows));
  else {
    for (const row of report.rows) {
      if (row.code === 'ok') continue;
      const { file, line, column, code, target, suggestion } = row;
      const message = labels[code] + ' · ' + JSON.stringify(target) + (suggestion ? ' → ' + JSON.stringify(suggestion) : '');
      if (mode === '--github') {
        console.log(`::error file=${escaped(file, true)},line=${line},col=${column},title=LinkTern::${escaped(message)}`);
      } else console.log(`${file}:${line}:${column}  ${message}`);
    }
    console.log(`LinkTern: ${documents} documents, ${checked} local links, ${issues} issues, ${fixable} suggestions, ${skipped} external skipped.`);
  }
  return issues ? 1 : 0;
}

try { process.exitCode = await main(process.argv.slice(2)); }
catch (error) {
  console.error('LinkTern: ' + JSON.stringify(error.message));
  process.exitCode = 2;
}
