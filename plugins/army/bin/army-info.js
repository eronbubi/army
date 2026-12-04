#!/usr/bin/env node
// Prints the workflow script path and the limits the general works with.
// The mission text is not passed through the shell, so quotes in it cannot break anything.
'use strict';

const path = require('path');

const script = path.join(__dirname, '..', 'workflows', 'army.js').replace(/\\/g, '/');

console.log([
  `workflow script: ${script}`,
  'limits: 1-1000 soldiers per /army call; at most 960 per workflow run (the runtime allows 1000 agents per run, sergeants included)',
  'waves: above 960 soldiers, split into waves of at most 500, one workflow run per wave',
  'confirmation: below 50 none; 50-199 normal; 200 and more strict',
  'defaults: 10 soldiers, model haiku, effort low, read-only, squad size 25, 150 words per result',
].join('\n'));
