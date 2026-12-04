#!/usr/bin/env node
// Prints the workflow script path and the limits the general works with.
// The mission text is not passed through the shell, so quotes in it cannot break anything.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const script = path.join(__dirname, '..', 'workflows', 'army.js').replace(/\\/g, '/');
const prep = path.join(__dirname, 'army-prep.js').replace(/\\/g, '/');
const specDir = path.join(os.tmpdir(), 'claude-army');
fs.mkdirSync(specDir, { recursive: true });
const spec = path.join(specDir, 'spec.json').replace(/\\/g, '/');

console.log([
  `army-prep.js: ${prep}`,
  `spec file: ${spec}`,
  `workflow script (template, only for manual runs): ${script}`,
  'limits: 1-1000 soldiers per /army call; army-prep splits them into battalions of about 120, one parallel workflow run each',
  'confirmation: below 50 none; 50-199 normal; 200 and more strict',
  'defaults: 10 soldiers, model haiku, effort low, read-only, squad size 25, 150 words per result, battalion size 120',
].join('\n'));
