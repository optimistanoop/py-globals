'use strict';
// Every expression in expected.json was evaluated by real CPython; see generate.py.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const scope = { ...require('pyglobal'), ...require('..') };

const file = process.env.EXPECTED || path.join(__dirname, 'expected.json');
const { python, cases } = JSON.parse(fs.readFileSync(file, 'utf8'));
const run = (src) => new Function('scope', `with(scope){return (${src})}`)(scope);

// JS cannot tell 2.0 from 2, so whole floats compare as ints.
const plain = (s) => s.replace(/(?<![\d.])(\d+)\.0(?!\d)/g, '$1').replace(/(?<![\w.])-0(?![\w.])/g, '0');
const NUMBER = /-?\d+(?:\.\d+)?(?:e[+-]\d+)?/g;
// "~" cases go through the platform's sin/log/exp, whose last digits vary between systems.
function close(a, b) {
  if (a.replace(NUMBER, '#') !== b.replace(NUMBER, '#')) return false;
  const y = b.match(NUMBER) || [];
  return (a.match(NUMBER) || []).every((v, i) => Math.abs(v - y[i]) <= Math.max(2e-13 * Math.abs(y[i]), 5e-16));
}
function outcome(src) {
  try { return scope.repr(run(src)); } catch (e) { return `!${e.name}: ${e.message}`; }
}

test(`matches CPython ${python} on ${cases.length} expressions`, () => {
  const bad = [];
  for (const [text, want] of cases) {
    const approx = text[0] === '~';
    const src = approx ? text.slice(1) : text;
    const got = outcome(src);
    if (plain(got) !== plain(want) && !(approx && close(plain(got), plain(want)))) {
      bad.push(`${src}\n    python: ${want}\n    js:     ${got}`);
    }
  }
  assert.ok(!bad.length, `${bad.length} differ:\n${bad.slice(0, Number(process.env.SHOW || 60)).join('\n')}`);
});
