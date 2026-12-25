import { readFile, writeFile } from 'node:fs/promises';

const file = path => new URL('../' + path, import.meta.url);
const read = path => readFile(file(path), 'utf8');

// No bundler or network access needed. The small modules use named imports
// and distinct top-level names. The generated script runs as one local module.
const order = ['lib/markdown.mjs', 'lib/scan.mjs', 'lib/patch.mjs', 'web/import.mjs', 'web/sample.mjs', 'web/app.mjs'];
const modules = await Promise.all(order.map(async name => {
  const code = (await read(name)).replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  return '// ' + name + '\n' + code.trim();
}));
const source = modules.join('\n\n').replace(/<\/script/gi, '<\\/script');
const styles = await read('web/style.css');
const scene = await read('web/scene.svg');
const result = (await read('web/template.html'))
  .replace('/* STYLES */', () => styles)
  .replace('<!-- SCENE -->', () => scene)
  .replace('/* LOGIC */', () => '\n' + source + '\n');
if (process.argv.includes('--check')) {
  if ((await read('index.html')) !== result) throw new Error('index.html is stale. Run npm run build.');
} else {
  await writeFile(file('index.html'), result);
  console.log('Built index.html');
}
