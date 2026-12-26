'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');
const py = require('pyglobal');
const { math, random, itertools, collections } = require('..');

const throws = (fn, name, re = /^/) => assert.throws(fn, (e) => e.name === name && re.test(e.message));

test('every public name in the Python modules is here', () => {
  const names = {
    math: `acos acosh asin asinh atan atan2 atanh cbrt ceil comb copysign cos cosh degrees dist e erf erfc exp exp2 expm1
      fabs factorial floor fmod frexp fsum gamma gcd hypot inf isclose isfinite isinf isnan isqrt lcm ldexp lgamma log
      log10 log1p log2 modf nan nextafter perm pi pow prod radians remainder sin sinh sqrt sumprod tan tanh tau trunc ulp`,
    random: `Random SystemRandom betavariate binomialvariate choice choices expovariate gammavariate gauss getrandbits
      getstate lognormvariate normalvariate paretovariate randbytes randint random randrange sample seed setstate shuffle
      triangular uniform vonmisesvariate weibullvariate`,
    itertools: `accumulate batched chain combinations combinations_with_replacement compress count cycle dropwhile
      filterfalse groupby islice pairwise permutations product repeat starmap takewhile tee zip_longest`,
    collections: 'ChainMap Counter OrderedDict defaultdict deque namedtuple',
  };
  for (const [mod, list] of Object.entries(names)) {
    assert.deepStrictEqual(Object.keys(require('..')[mod]).sort(), list.split(/\s+/).sort(), mod);
    assert.strictEqual(require(`py-globals/${mod}`), require('..')[mod]);
  }
});

test('random: state, separate generators and system randomness', () => {
  random.seed(1);
  random.gauss();
  const state = random.getstate();
  const a = [random.random(), random.gauss()];
  random.setstate(state);
  assert.deepStrictEqual([random.random(), random.gauss()], a);
  const r = new random.Random(42);
  random.random();
  assert.strictEqual(r.random(), 0.6394267984578837);
  assert.notStrictEqual(new random.Random().random(), new random.Random().random());
  const s = new random.SystemRandom();
  for (let i = 0; i < 200; i++) {
    const x = s.random(), n = s.randint(1, 6);
    assert.ok(x >= 0 && x < 1 && n >= 1 && n <= 6);
  }
  throws(() => s.getstate(), 'NotImplementedError');
  assert.strictEqual(s.randbytes(5).length, 5);
});

test('itertools are lazy and survive a break', () => {
  let calls = 0;
  const it = itertools.takewhile(() => { calls++; return true; }, itertools.count());
  assert.strictEqual(calls, 0);
  for (const x of it) if (x === 2) break;
  assert.strictEqual(py.next(it), 3);
  assert.strictEqual(py.next(itertools.product(py.range(50), { repeat: 4 }))[0], 0);
  const source = py.iter([1, 2, 3, 4, 5, 6]);
  assert.deepStrictEqual(py.list(itertools.islice(source, 2)), [1, 2]);
  assert.strictEqual(py.next(source), 3);
  const [a, b] = itertools.tee(py.iter([1, 2, 3]));
  assert.deepStrictEqual([py.next(a), py.next(a), py.next(b), py.next(a), py.next(b)], [1, 2, 1, 3, 2]);
});

test('Counter changes in place', () => {
  const c = collections.Counter('aab');
  c.update('bc', { a: 5 });
  assert.strictEqual(py.repr(c), "Counter({'a': 7, 'b': 2, 'c': 1})");
  c.subtract({ a: 7 });
  assert.strictEqual(c.get('a'), 0);
  assert.ok(c.has('a') && !c.has('zzz'));
  assert.strictEqual(c.get('zzz'), 0);
  assert.ok(!c.has('zzz'));
  assert.ok(c instanceof collections.Counter && c instanceof Map);
});

test('defaultdict creates on get(key) only', () => {
  const d = collections.defaultdict(py.list);
  d.get('x').push(1);
  d.get('x').push(2);
  assert.strictEqual(d.get('nope', null), null);
  assert.strictEqual(py.repr(d), "defaultdict(<class 'list'>, {'x': [1, 2]})");
  assert.ok(collections.defaultdict(Map).get(1) instanceof Map);
  assert.strictEqual(collections.defaultdict(() => 7).get('q'), 7);
});

test('OrderedDict order', () => {
  const d = collections.OrderedDict([['a', 1], ['b', 2], ['c', 3]]);
  d.move_to_end('a');
  assert.deepStrictEqual([...d.keys()], ['b', 'c', 'a']);
  d.move_to_end('c', { last: false });
  assert.deepStrictEqual([...d.keys()], ['c', 'b', 'a']);
  const swapped = collections.OrderedDict([['a', 1], ['b', 2]]);
  const { eq } = require('pyglobal/lib/core');
  assert.ok(!eq(swapped, collections.OrderedDict([['b', 2], ['a', 1]])));
  assert.ok(eq(swapped, py.dict([['b', 2], ['a', 1]])));
});

test('deque behaves like a list under random operations', () => {
  const r = new random.Random(7);
  for (const max of [null, 5]) {
    const d = collections.deque([], max);
    let model = [];
    for (let i = 0; i < 4000; i++) {
      const op = r.randrange(9);
      if (op <= 1) { d.append(i); model.push(i); if (max && model.length > max) model.shift(); }
      else if (op <= 3) { d.appendleft(i); model.unshift(i); if (max && model.length > max) model.pop(); }
      else if (op === 4 && model.length) assert.strictEqual(d.pop(), model.pop());
      else if (op === 5 && model.length) assert.strictEqual(d.popleft(), model.shift());
      else if (op === 6 && model.length) {
        const n = r.randint(-12, 12), k = ((n % model.length) + model.length) % model.length;
        d.rotate(n);
        model = [...model.slice(model.length - k), ...model.slice(0, model.length - k)];
      } else if (op === 7 && model.length) {
        const j = r.randrange(model.length);
        d.__setitem__(j, -i); model[j] = -i;
        d.__delitem__(j); model.splice(j, 1);
      } else if (op === 8 && model.length !== max) { const j = r.randint(0, model.length); d.insert(j, i); model.splice(j, 0, i); }
      assert.deepStrictEqual([...d], model);
      assert.strictEqual(d.at(-1), model[model.length - 1]);
    }
  }
  const d = collections.deque([1, 2, 3]);
  d.reverse(); d.extendleft([9, 8]); d.remove(2);
  assert.deepStrictEqual([...d], [8, 9, 3, 1]);
  throws(() => { for (const x of d) d.append(x); }, 'RuntimeError', /mutated during iteration/);
});

test('ChainMap writes to its first map', () => {
  const base = { a: 1, b: 2 }, top = {};
  const m = collections.ChainMap(top, base);
  m.set('a', 10);
  assert.deepStrictEqual([m.get('a'), base.a, top.a, m.size], [10, 1, 10, 2]);
  m.delete('a');
  assert.strictEqual(m.get('a'), 1);
  throws(() => m.delete('b'), 'KeyError');
});

test('namedtuple', () => {
  const Point = collections.namedtuple('Point', 'x y');
  const p = Point(3, 4);
  const [x, y] = p;
  assert.deepStrictEqual([x, y, p.x, p[1], p.length], [3, 4, 3, 4, 2]);
  assert.ok(p instanceof Point && new Point(1, 2) instanceof Point);
  assert.throws(() => { p.x = 5; }, TypeError);
  assert.strictEqual(py.dict([[p, 'hit']]).get(py.tuple([3, 4])), 'hit');
  class Vec extends collections.namedtuple('Vec', 'x y') { len() { return math.hypot(this.x, this.y); } }
  assert.strictEqual(new Vec(3, 4).len(), 5);
});

test('ES module imports', () => {
  const code = "import { math, random } from 'py-globals'; import { combinations } from 'py-globals/itertools';" +
    "import collections, { deque } from 'py-globals/collections'; random.seed(42);" +
    "console.log([math.comb(5, 2), random.random(), [...combinations([1,2,3],2)].length, deque === collections.deque].join(' '))";
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', cwd: path.join(__dirname, '..') });
  assert.strictEqual(r.stdout.trim(), '10 0.6394267984578837 3 true', r.stderr);
});
