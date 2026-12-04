#!/usr/bin/env node
// Builds the army's orders from a small spec and writes one ready-to-run workflow script per
// battalion, with the orders embedded. The general writes a short spec instead of typing
// hundreds of orders, and launches all battalions at once so they run in parallel.
//
// Usage: node army-prep.js <spec.json>
//
// spec.json:
// {
//   "mission": "shared context for every soldier",          required
//   "template": "order text with {item} and {i}",            with items / glob / lines / count
//   "items": ["a", "b"],                                     explicit items
//   "glob": "src/**/*.ts",                                   items = matching files (relative to root)
//   "root": "C:/path/to/project",                            root for glob, default: current directory
//   "lines": "C:/path/items.txt",                            items = non-empty lines of a file
//   "count": 500,                                            items = 1..count
//   "orders": [{ "order": "...", "files": [] }],            fully written orders instead of a template
//   "limit": 960,                                            use at most this many items
//   "model": "haiku", "effort": "low", "write": false,
//   "squadSize": 25, "words": 150, "wave": 1,
//   "battalionSize": 120,                                    soldiers per parallel workflow run
//   "agentType": "army:soldier"                              null for the default workflow agent
// }
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_TOTAL = 1000;
const SKIP_DIRS = new Set(['node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', '.next', '.gradle', '__pycache__', '.venv', 'venv', 'target']);

function fail(msg) {
  console.log(`ARMY PREP FAILED: ${msg}`);
  process.exit(1);
}

const specPath = process.argv[2];
if (!specPath) fail('usage: node army-prep.js <spec.json>');
let spec;
try {
  spec = JSON.parse(fs.readFileSync(specPath, 'utf8').replace(/^\uFEFF/, ''));
} catch (e) {
  fail(`cannot read spec ${specPath}: ${e.message}`);
}

const mission = String(spec.mission || '').trim();
if (!mission) fail('spec.mission is required');
const write = spec.write === true;

function globToRegex(glob) {
  let re = '';
  const g = glob.replace(/\\/g, '/').replace(/^\.\//, '');
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        re += g[i + 2] === '/' ? '(?:.*/)?' : '.*';
        i += g[i + 2] === '/' ? 2 : 1;
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') {
      const end = g.indexOf('}', i);
      if (end < 0) { re += '\\{'; continue; }
      re += '(?:' + g.slice(i + 1, end).split(',').map(p => p.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')).join('|') + ')';
      i = end;
    } else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re + '$', process.platform === 'win32' ? 'i' : '');
}

function walk(root, rel, out) {
  let entries;
  try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(root, r, out); }
    else if (e.isFile()) out.push(r);
  }
}

let items = null;
let orders = null;
if (Array.isArray(spec.orders) && spec.orders.length) {
  orders = spec.orders.map((o, i) => (typeof o === 'string' ? { order: o } : o))
    .map((o, i) => ({ id: i + 1, order: String(o.order || ''), files: Array.isArray(o.files) ? o.files : [] }));
} else {
  if (!spec.template) fail('give spec.template (with items, glob, lines or count) or spec.orders');
  if (Array.isArray(spec.items)) items = spec.items.map(String);
  else if (spec.glob) {
    const root = path.resolve(spec.root || process.cwd());
    const all = [];
    walk(root, '', all);
    const re = globToRegex(String(spec.glob));
    items = all.filter(f => re.test(f)).sort();
  } else if (spec.lines) {
    items = fs.readFileSync(spec.lines, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  } else if (Number(spec.count) > 0) {
    items = Array.from({ length: Number(spec.count) }, (_, i) => String(i + 1));
  } else fail('the template needs items, glob, lines or count');
  if (!items.length) fail('no items matched');
  orders = items.map((item, i) => ({
    id: i + 1,
    order: String(spec.template).split('{item}').join(item).split('{i}').join(String(i + 1)),
    files: write && spec.glob ? [item] : [],
  }));
}

const found = orders.length;
const limit = Math.min(MAX_TOTAL, Number(spec.limit) > 0 ? Number(spec.limit) : MAX_TOTAL);
if (orders.length > limit) orders = orders.slice(0, limit);
orders = orders.filter(o => o.order.trim());
if (!orders.length) fail('every order is empty');

if (write) {
  const owner = new Map();
  for (const o of orders) {
    if (!o.files.length) fail(`write mode needs files on every order; order ${o.id} has none`);
    for (const f of o.files) {
      const key = String(f).replace(/\\/g, '/').toLowerCase();
      if (owner.has(key)) fail(`file ${f} is assigned to orders ${owner.get(key)} and ${o.id}`);
      owner.set(key, o.id);
    }
  }
}

const squadSize = Math.max(5, Math.min(100, Number(spec.squadSize) || 25));
let battalionSize = Math.max(squadSize, Number(spec.battalionSize) || 120);
battalionSize = Math.min(960, Math.ceil(battalionSize / squadSize) * squadSize);
const battalions = [];
for (let i = 0; i < orders.length; i += battalionSize) battalions.push(orders.slice(i, i + battalionSize));

const template = fs.readFileSync(path.join(__dirname, '..', 'workflows', 'army.js'), 'utf8');
if (!template.includes('// @@EMBED@@')) fail('workflow template has no embed marker');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = path.join(os.tmpdir(), 'claude-army', stamp);
fs.mkdirSync(outDir, { recursive: true });

const scripts = battalions.map((b, i) => {
  const args = {
    mission,
    orders: b,
    model: spec.model || 'haiku',
    effort: spec.effort || 'low',
    write,
    squadSize,
    words: spec.words || 150,
    wave: spec.wave || 1,
    battalion: battalions.length > 1 ? i + 1 : 0,
    ...(spec.agentType !== undefined ? { agentType: spec.agentType } : {}),
  };
  const file = path.join(outDir, `battalion-${i + 1}.js`).replace(/\\/g, '/');
  // JSON is valid JavaScript; escape U+2028/2029 so old parsers cannot choke on them.
  const literal = JSON.stringify(args).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  fs.writeFileSync(file, template.replace('// @@EMBED@@', `const EMBEDDED_ARGS = ${literal}`));
  return { file, soldiers: b.length, ids: `${b[0].id}-${b[b.length - 1].id}` };
});

console.log([
  'ARMY PREP OK',
  `items found: ${found}${found > orders.length ? ` (using the first ${orders.length})` : ''}`,
  `soldiers: ${orders.length}`,
  `battalions: ${scripts.length} (launch all of them in ONE message, one Workflow call each, no args)`,
  ...scripts.map((s, i) => `  battalion ${i + 1}: ${s.soldiers} soldiers, ids ${s.ids}: ${s.file}`),
  'sample orders:',
  ...[orders[0], orders[Math.floor(orders.length / 2)], orders[orders.length - 1]]
    .filter((o, i, arr) => o && arr.indexOf(o) === i)
    .map(o => `  #${o.id}: ${o.order.length > 220 ? o.order.slice(0, 220) + '...' : o.order}`),
].join('\n'));
