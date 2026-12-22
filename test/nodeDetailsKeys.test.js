'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// Two sibling components with the same key make React keep old copies when another
// node is chosen (the "Mät svarstid" button was shown many times).
test('the components in the node details have different keys', () => {
  const file = path.join(__dirname, '..', 'web-ui', 'src', 'components', 'NodeDetails.jsx');
  const keys = [...fs.readFileSync(file, 'utf8').matchAll(/<(Node\w+)\s+key=\{([^}]+)\}/g)].map((m) => m[2]);
  assert.ok(keys.length >= 5);
  assert.strictEqual(new Set(keys).size, keys.length, `same key used twice: ${keys.join(', ')}`);
});
