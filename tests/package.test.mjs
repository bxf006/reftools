import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('all root page assets are relative and present (GitHub project subpaths)',()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const paths=[...html.matchAll(/(?:src|href)="(\.\/[^"#]+)"/g)].map(m=>m[1]);
  for(const resource of paths) {
    const file=resource.split('?')[0];
    if(!file.endsWith('refrigerant-pt-offline.html')) assert.ok(fs.existsSync(path.join(root,file)),file);
  }
  assert.ok(!html.includes('src="/'));
});
test('deployed runtime assets have build-specific URLs to invalidate old browser caches',()=>{
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'dist/build-info.json'),'utf8'));
  const html=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
  const runtime=[...html.matchAll(/(?:src|href)="(\.\/(?:css\/[^\"]+|data\/[^\"]+|js\/[^\"]+))"/g)].map(m=>m[1]);
  assert.equal(runtime.length,4);
  for(const resource of runtime) {
    const url=new URL(resource,'https://example.github.io/reftools/');
    assert.equal(url.searchParams.get('v'),manifest.contentHash);
    assert.ok(fs.existsSync(path.join(root,'dist',resource.split('?')[0])));
  }
  assert.equal(manifest.version,JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version);
});
test('offline build embeds scripts after the DOM and does not load external assets',()=>{
  const file=path.join(root,'dist/refrigerant-pt-offline.html');
  assert.ok(fs.existsSync(file),'Run npm run build before npm test');
  const html=fs.readFileSync(file,'utf8');
  assert.ok(html.includes('data-offline="true"'));
  assert.ok(!/<script[^>]+src=/.test(html));
  assert.ok(!/<link[^>]+rel="stylesheet"/.test(html));
  assert.ok(html.indexOf('id="settings-dialog"')<html.indexOf('globalThis.REFRIGERANT_DATA ='));
  assert.ok(html.indexOf('globalThis.REFRIGERANT_DATA =')<html.indexOf('Shared pure functions'));
  assert.ok(html.includes('temperatureC":20'));
});
