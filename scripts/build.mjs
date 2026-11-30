import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
await mkdir(dist, { recursive: true });
const files = ['index.html', 'css/style.css', 'js/core.js', 'js/app.js', 'data/refrigerants.js', 'data/refrigerants.json', 'data/validation-report.json', 'assets/icon.svg', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'LICENSES/CoolProp-MIT.txt'];
for (const file of files) {
  await mkdir(path.dirname(path.join(dist, file)), { recursive: true });
  await copyFile(path.join(root, file), path.join(dist, file));
}
const contents = await Promise.all(files.map(f => readFile(path.join(root, f))));
const digest = createHash('sha256').update(Buffer.concat(contents)).digest('hex').slice(0, 12);
let html = await readFile(path.join(root, 'index.html'), 'utf8');
const license = await readFile(path.join(root, 'LICENSES/CoolProp-MIT.txt'), 'utf8');
const css = await readFile(path.join(root, 'css/style.css'), 'utf8');
html = html.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-offline="true">')
  .replace('<a class="brand" href="./"', '<a class="brand" href="#query-form"')
  .replace('  <link rel="stylesheet" href="./css/style.css">', `<style>${css}</style>`)
  .replace('  <link rel="icon" href="./assets/icon.svg" type="image/svg+xml">', '');
html = html.replace('<head>', `<head>\n<!-- Thermodynamic source: CoolProp 8.1.0.\n${license.replace(/--/g, '—')}\n-->`);
for (const src of ['data/refrigerants.js', 'js/core.js', 'js/app.js']) {
  const code = (await readFile(path.join(root, src), 'utf8')).replace(/<\/script/gi, '<\\/script');
  html = html.replace(`  <script defer src="./${src}"></script>`, '');
  html = html.replace('</body>', `<script>${code}</script>\n</body>`);
}
await writeFile(path.join(dist, 'refrigerant-pt-offline.html'), html);
await writeFile(path.join(dist, '.nojekyll'), '');
await writeFile(path.join(dist, 'build-info.json'), JSON.stringify({ version: '1.0.0', contentHash: digest }, null, 2)+'\n');
console.log(`Built dist/ (${digest}); includes the self-contained offline HTML.`);
