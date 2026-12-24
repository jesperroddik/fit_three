import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.webmanifest', root), 'utf8'));

test('the app starts and stays in its own folder, wherever it is hosted', () => {
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
});

test('every icon is a PNG file of the size the manifest gives', () => {
  for (const { src, sizes } of manifest.icons) {
    const png = readFileSync(new URL(src, root));
    assert.equal(png.toString('latin1', 1, 4), 'PNG', src);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
});

test('phones get the icon sizes they need, also for their own icon shape', () => {
  for (const purpose of ['any', 'maskable'])
    for (const sizes of ['192x192', '512x512'])
      assert.ok(manifest.icons.some(i => i.purpose === purpose && i.sizes === sizes), `${purpose} ${sizes}`);
});
