#!/usr/bin/env node
/**
 * collect_i18n_keys.js — i18n audit for the Matra project.
 *
 * 1. Collects every key used by the UI:
 *      - data-i18n="key"            (text)
 *      - data-i18n-attrs="attr=key" (attributes, ;-separated)
 *      - t('key' / tr('key' / libTr('key'  (JS calls)
 *      - ViewData["Title"] = "key::text"   (page titles)
 * 2. Verifies fa/en dictionary parity (same key sets).
 * 3. Reports keys USED but missing from the dictionary, plus dictionary
 *    keys never referenced (informational; dynamic prefixes excluded).
 *
 * Usage: node scripts/collect_i18n_keys.js [--verbose]
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PAGES = path.join(ROOT, 'Pages');
const WWW = path.join(ROOT, 'wwwroot');
const TR_FILE = path.join(WWW, 'js', 'core', 'translations.js');

function walk(dir, exts, out) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, exts, out);
        else if (exts.some(x => e.name.endsWith(x))) out.push(p);
    }
    return out;
}

const used = new Map(); // key -> [locations]
function note(key, where) {
    if (!used.has(key)) used.set(key, []);
    used.get(key).push(where);
}

const files = [
    ...walk(PAGES, ['.cshtml'], []),
    ...walk(path.join(WWW, 'js'), ['.js', '.mjs'], []),
];
for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const rel = path.relative(ROOT, f);
    for (const m of src.matchAll(/data-i18n="([a-zA-Z0-9_.\-]+)"/g)) note(m[1], rel);
    for (const m of src.matchAll(/data-i18n="@\([^\n]*?\)"/g)) {
        for (const k of m[0].matchAll(/"([a-zA-Z0-9_.\-]+)"/g)) note(k[1], rel);
    }
    for (const m of src.matchAll(/data-i18n-attrs="([^"]+)"/g)) {
        for (const pair of m[1].split(';')) {
            const kv = pair.split('=');
            if (kv.length === 2) note(kv[1].trim(), rel);
        }
    }
    for (const m of src.matchAll(/\b(?:t|tr|libTr)\(\s*['"]([a-zA-Z0-9_.\-]+)['"]/g)) {
        // keys ending with '.' are dynamic-prefix concatenations (e.g. 'study.status.' + s);
        // their concrete values are asserted via the DYNAMIC list below.
        if (!m[1].endsWith('.')) note(m[1], rel);
    }
    for (const m of src.matchAll(/ViewData\["Title"\]\s*=\s*"([a-zA-Z0-9_.\-]+)::/g)) note(m[1], rel);
}

// Dynamic keys whose concrete values must exist
const DYNAMIC = [
    'blog.cat.reading-skills', 'blog.cat.summarization', 'blog.cat.research-management', 'blog.cat.collaboration',
    'study.status.Queued', 'study.status.Reading', 'study.status.Completed',
    'share.permission.View', 'share.permission.ViewComment',
    'role.Student', 'role.Supervisor', 'role.Administrator', 'role.guest',
    'error.403_title', 'error.404_title', 'error.500_title',
];
DYNAMIC.forEach(k => note(k, '(dynamic)'));

// Parse dictionary
const trSrc = fs.readFileSync(TR_FILE, 'utf8');
function keysOf(block) {
    const set = new Set();
    for (const m of block.matchAll(/"([a-zA-Z0-9_.\-]+)":\s*"/g)) set.add(m[1]);
    return set;
}
function dupKeys(block) {
    const seen = new Map(), dups = new Set();
    for (const m of block.matchAll(/"([a-zA-Z0-9_.\-]+)":\s*"/g)) {
        if (seen.has(m[1])) dups.add(m[1]);
        seen.set(m[1], true);
    }
    return [...dups];
}
const faBlock = trSrc.split('fa: {')[1].split('\n    en: {')[0];
const enBlock = trSrc.split('\n    en: {')[1];
const fa = keysOf(faBlock);
const en = keysOf(enBlock);

let fail = 0;
const onlyFa = [...fa].filter(k => !en.has(k));
const onlyEn = [...en].filter(k => !fa.has(k));
if (onlyFa.length || onlyEn.length) {
    fail = 1;
    console.error('PARITY FAIL — fa-only:', onlyFa, 'en-only:', onlyEn);
} else {
    console.log(`fa/en parity: OK (${fa.size} keys each)`);
}

const missing = [...used.keys()].filter(k => !fa.has(k) && !en.has(k));
if (missing.length) {
    fail = 1;
    console.error('\nMISSING KEYS (used in UI but not in dictionary):');
    for (const k of missing.sort()) console.error('  ' + k + '  ← ' + [...new Set(used.get(k))].join(', '));
} else {
    console.log('missing keys: 0 (all ' + used.size + ' used keys are defined)');
}

const dFa = dupKeys(faBlock), dEn = dupKeys(enBlock);
if (dFa.length || dEn.length) { fail = 1; console.error('DUPLICATE KEYS — fa:', dFa, 'en:', dEn); }
else console.log('duplicate keys: none');

const unused = [...fa].filter(k => !used.has(k));
console.log(`unused dictionary keys (informational): ${unused.length}`);
if (process.argv.includes('--verbose')) unused.sort().forEach(k => console.log('  ~ ' + k));

process.exit(fail);
