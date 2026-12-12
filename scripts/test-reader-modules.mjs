/** Smoke test for actual ES module URLs and reader entry-point linkage. */
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
const base = new URL('../wwwroot/js/features/reader/', import.meta.url);
const files = (await readdir(base)).filter(name => name.endsWith('.mjs'));
const canvas = { getContext: () => ({}) };
globalThis.window = globalThis;
globalThis.document = { getElementById: () => canvas };
// No browser DOM interactions here; those are covered by the Chromium suite.
globalThis.__pdfReaderBooted = true;
await import(new URL('reader.mjs', base));
assert.equal(files.length, 22);
const imported = new Set();
for (const file of files) {
    const src = await readFile(new URL(file, base), 'utf8');
    for (const match of src.matchAll(/from ['"]\.\/([\w-]+\.mjs)\?v=1\.4\.2['"]/g)) {
        assert.ok(files.includes(match[1]), `${file} imports missing ${match[1]}`);
        imported.add(match[1]);
    }
    if (file !== 'reader.mjs') await import(new URL(file + '?v=1.4.2', base));
}
assert.equal(imported.size, files.length - 1, 'All modules except entry are connected');
const { normalizeText } = await import(new URL('search-index.mjs?v=1.4.2', base));
assert.equal(normalizeText('  كتاب ۱۲۳ '), 'کتاب 123');
const { transformRect } = await import(new URL('geometry.mjs?v=1.4.2', base));
const r = transformRect({ x: .1, y: .2, width: .3, height: .4 }, 90);
assert.ok(Math.abs(r.x - .4) < 1e-10 && Math.abs(r.y - .1) < 1e-10);
console.log('PASS: native ES module graph, all 22 imports, Persian search normalization and rotation geometry');
