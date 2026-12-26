# py-globals

Four of Python's standard modules for JavaScript: `math`, `random`, `itertools` and `collections`, with the
same names, parameters and results.

```
npm install py-globals
```

```js
const { math, random, itertools, collections } = require('py-globals');
// or: import { combinations } from 'py-globals/itertools'

random.seed(42);
random.random();                                 // 0.6394267984578837, the same as in Python
random.sample(['a', 'b', 'c', 'd'], 2);

[...itertools.combinations([1, 2, 3], 2)];       // (1, 2), (1, 3), (2, 3)
math.comb(100, 50);                              // 100891344545564193334812497256n

collections.Counter('banana').most_common(1);    // [('a', 3)]
const Point = collections.namedtuple('Point', 'x y');
Point(3, 4).x;                                   // 3
```

Results and error messages are tested against real CPython 3.12. For Python's built-in functions (`range`,
`zip`, `sorted`, `print` and the rest), see [pyglobal](https://www.npmjs.com/package/pyglobal), which this
package builds on.

## Modules

| Module | Contents |
| --- | --- |
| `math` | All of it. Integer functions such as `comb`, `factorial` and `isqrt` are exact at any size. |
| `random` | All of it, with Python's own generator: the same seed gives the same results. |
| `itertools` | All of it, and lazy, so `count()` and `cycle()` are safe to use. |
| `collections` | `Counter`, `OrderedDict`, `defaultdict`, `deque`, `ChainMap`, `namedtuple`. |

Keyword arguments go in an object at the end: `random.choices(items, { weights: [3, 1], k: 5 })`,
`itertools.product([0, 1], { repeat: 3 })`. Classes work with or without `new`.

## Where it differs from Python

- JavaScript has no `d[key]` for dicts, so use `get`. On a `Counter`, `get(key)` gives 0 if missing. On a
  `defaultdict`, `get(key)` creates the default, and `get(key, x)` only looks.
- JavaScript has no operators for objects: use `a.add(b)`, `a.sub(b)`, `a.and(b)` and `a.or(b)` on Counters.
- For a `deque`, use `at(i)`, or Python's `__getitem__`, `__setitem__` and `__delitem__`.
- JavaScript cannot tell `2.0` from `2`, so whole floats show as ints. Ints past 2**53 - 1 are BigInts.
- `sin`, `exp`, `gamma` and similar can differ from Python in the last digits, as they do between systems.
  Random functions built on them, such as `gauss`, can too.
- pyglobal 2.0.0's `isinstance(p, tuple)` is false for a namedtuple. Use `Array.isArray(p)`.
- `UserDict`, `UserList` and `UserString` are not included: extend `Map`, `Array` or `String` instead.

`random` is not for passwords or keys. Use `new random.SystemRandom()` for those.

## Upgrading from 1.x

Version 1.x had only `range` and `max`. Both now live in `pyglobal`, and 2.0 is a new API. If you still need
the old one, install `py-globals@1`.

## Development

`npm test` needs only Node.js. To record new cases from `test/cases.txt`, run `python test/generate.py` with
Python 3.12.

## Licence

ISC. `random.js` is derived from CPython and is also covered by [LICENSE-PYTHON.txt](LICENSE-PYTHON.txt).
