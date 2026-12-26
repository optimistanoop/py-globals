'use strict';
// Python's itertools module. Everything is lazy, and a `break` leaves an iterator resumable.
const core = require('pyglobal/lib/core');
const py = require('pyglobal');

const { TypeError, ValueError } = py;
const { isNone, isInt, isObj, smallIndex, typeName, toIter, each, eq, truth, repr, PyTuple, PyIterator, splitKw, bind } = core;

const END = { value: undefined, done: true };
const item = (value) => ({ value, done: false });
const make = (name, step, text) => {
  const it = new PyIterator(`itertools.${name}`, step);
  if (text) Object.defineProperty(it, '__repr__', { value: text });
  return it;
};
const fromGen = (name, gen) => make(name, () => gen.next());
const tuple = (items) => PyTuple.make(items);
const call = (f, ...args) => {
  if (typeof f === 'function') return f(...args);
  if (isObj(f) && typeof f.__call__ === 'function') return f.__call__(...args);
  throw new TypeError(`'${typeName(f)}' object is not callable`);
};
const need = (name, args, min, max = min) => {
  if (args.length >= min && args.length <= max) return;
  const want = min === max ? min : args.length < min ? `at least ${min}` : `at most ${max}`;
  throw new TypeError(`${name} expected ${want} argument${(args.length < min ? min : max) === 1 ? '' : 's'}, got ${args.length}`);
};
function add(a, b) {
  if (typeof a === 'number' && typeof b === 'number') {
    const r = a + b;
    if (Number.isSafeInteger(r) || !Number.isInteger(r) || !isInt(a) || !isInt(b)) return r;
  }
  if (typeof a === 'string' && typeof b === 'string') return a + b;
  if (typeof a === 'string') throw new TypeError(`can only concatenate str (not "${typeName(b)}") to str`);
  return py.sum([b], a);
}

function count(...args) {
  const [start = 0, step = 1] = bind('count', args, ['start', 'step']);
  for (const v of [start, step]) if (!core.isNum(v) && !(v instanceof core.PyComplex)) throw new TypeError('a number is required');
  let n = core.unbool(start);
  return make('count', () => { const value = n; n = add(n, step); return item(value); },
    () => `count(${repr(n)}${eq(step, 1) ? '' : `, ${repr(step)}`})`);
}
function cycle(iterable) {
  const it = toIter(iterable);
  const saved = [];
  let i = -1;
  return make('cycle', () => {
    if (i < 0) {
      const r = it.next();
      if (!r.done) { saved.push(r.value); return r; }
      if (!saved.length) return END;
      i = 0;
    }
    const value = saved[i];
    i = (i + 1) % saved.length;
    return item(value);
  });
}
function repeat(...args) {
  const [object, times] = bind('repeat', args, ['object', 'times'], 1);
  let left = times === undefined ? Infinity : Math.max(0, smallIndex(times));
  return make('repeat', () => (left-- > 0 ? item(object) : ((left = 0), END)),
    () => `repeat(${repr(object)}${left === Infinity ? '' : `, ${left}`})`);
}

function accumulate(...args) {
  const [iterable, func, initial] = bind('accumulate', args, ['iterable', 'func', 'initial'], 1);
  const it = toIter(iterable);
  const f = isNone(func) ? add : (a, b) => call(func, a, b);
  let total, started = false;
  return make('accumulate', () => {
    if (!started && !isNone(initial)) { started = true; total = initial; return item(total); }
    const r = it.next();
    if (r.done) return r;
    total = started ? f(total, r.value) : r.value;
    started = true;
    return item(total);
  });
}
function batched(...args) {
  const [iterable, size] = bind('batched', args, ['iterable', 'n'], 2);
  const n = smallIndex(size);
  if (n < 1) throw new ValueError('n must be at least one');
  const it = toIter(iterable);
  return make('batched', () => {
    const out = [];
    while (out.length < n) { const r = it.next(); if (r.done) break; out.push(r.value); }
    return out.length ? item(tuple(out)) : END;
  });
}
function chainOf(iterables) {
  let current = null;
  return make('chain', () => {
    for (;;) {
      if (!current) { const r = iterables.next(); if (r.done) return r; current = toIter(r.value); }
      const r = current.next();
      if (!r.done) return r;
      current = null;
    }
  });
}
function chain(...iterables) { return chainOf(iterables[Symbol.iterator]()); }
chain.from_iterable = function from_iterable(iterable) { return chainOf(toIter(iterable)); };

function compress(...args) {
  const [data, selectors] = bind('compress', args, ['data', 'selectors'], 2);
  const d = toIter(data), s = toIter(selectors);
  return make('compress', () => {
    for (;;) {
      const r = d.next();
      if (r.done) return r;
      const pick = s.next();
      if (pick.done) return pick;
      if (truth(pick.value)) return r;
    }
  });
}
function dropwhile(...args) {
  need('dropwhile', args, 2);
  const [predicate, iterable] = args;
  const it = toIter(iterable);
  let dropping = true;
  return make('dropwhile', () => {
    for (;;) {
      const r = it.next();
      if (r.done || !dropping) return r;
      if (!truth(call(predicate, r.value))) { dropping = false; return r; }
    }
  });
}
function takewhile(...args) {
  need('takewhile', args, 2);
  const [predicate, iterable] = args;
  const it = toIter(iterable);
  return make('takewhile', () => {
    const r = it.next();
    return r.done || truth(call(predicate, r.value)) ? r : END;
  });
}
function filterfalse(...args) {
  need('filterfalse', args, 2);
  const [predicate, iterable] = args;
  const it = toIter(iterable);
  return make('filterfalse', () => {
    for (;;) {
      const r = it.next();
      if (r.done || !truth(isNone(predicate) ? r.value : call(predicate, r.value))) return r;
    }
  });
}
function starmap(...args) {
  need('starmap', args, 2);
  const [fn, iterable] = args;
  const it = toIter(iterable);
  return make('starmap', () => { const r = it.next(); return r.done ? r : item(call(fn, ...each(r.value))); });
}
function pairwise(iterable) {
  const it = toIter(iterable);
  let prev = null;
  return make('pairwise', () => {
    if (!prev) { prev = it.next(); if (prev.done) return prev; }
    const r = it.next();
    if (r.done) return r;
    const value = tuple([prev.value, r.value]);
    prev = r;
    return item(value);
  });
}

function islice(...args) {
  need('islice', args, 2, 4);
  const [iterable, ...rest] = args;
  const [start, stop, step] = rest.length === 1 ? [null, rest[0], null] : [rest[0], rest[1], rest[2]];
  const check = (v, message) => {
    if (isNone(v)) return null;
    if (!isInt(v) || v < 0) throw new ValueError(message);
    return Number(v);
  };
  const indices = 'must be None or an integer: 0 <= x <= sys.maxsize.';
  const end = check(stop, `Stop argument for islice() ${indices}`);
  let next = check(start, `Indices for islice() ${indices}`) || 0;
  const by = check(step, 'Step for islice() must be a positive integer or None.');
  if (by === 0) throw new ValueError('Step for islice() must be a positive integer or None.');
  const limit = end === null ? Infinity : end;
  const it = toIter(iterable);
  let at = 0;
  return make('islice', () => {
    for (; at < next; at++) if (it.next().done) return END;
    if (at >= limit) return END;
    const r = it.next();
    if (r.done) return r;
    at++;
    next = Math.min(next + (by || 1), limit);
    return r;
  });
}

function groupby(...args) {
  const [iterable, key] = bind('groupby', args, ['iterable', 'key'], 1);
  const it = toIter(iterable);
  let cur = null, curKey, group = null;
  const advance = () => {
    cur = it.next();
    if (!cur.done) curKey = isNone(key) ? cur.value : call(key, cur.value);
  };
  return make('groupby', () => {
    if (!cur) advance();
    else if (group) { const k = group.key; while (!cur.done && eq(k, curKey)) advance(); }
    if (cur.done) return END;
    const mine = { key: curKey };
    group = mine;
    const members = new PyIterator('itertools._grouper', () => {
      if (group !== mine || cur.done || !eq(mine.key, curKey)) return END;
      const { value } = cur;
      advance();
      return item(value);
    });
    return item(tuple([mine.key, members]));
  });
}
function tee(...args) {
  need('tee', args, 1, 2);
  const n = args.length > 1 ? smallIndex(args[1]) : 2;
  if (n < 0) throw new ValueError('n must be >= 0');
  const it = toIter(args[0]);
  const head = {}; // a linked list, so items every copy has passed can be freed
  const copy = (node) => new PyIterator('itertools._tee', () => {
    if (!node.r) { node.r = it.next(); node.next = {}; }
    const { r } = node;
    if (!r.done) node = node.next;
    return r;
  });
  return tuple(Array.from({ length: n }, () => copy(head)));
}
function zip_longest(...args) {
  const [iterables, { fillvalue = null }] = splitKw('zip_longest', args, ['fillvalue']);
  const its = iterables.map(toIter);
  let active = its.length;
  return make('zip_longest', () => {
    if (!active) return END;
    const out = its.map((it, i) => {
      if (!it) return fillvalue;
      const r = it.next();
      if (!r.done) return r.value;
      its[i] = null;
      active--;
      return fillvalue;
    });
    return active ? item(tuple(out)) : END;
  });
}

// ---- combinatorics ---------------------------------------------------------------
const pool = (iterable) => [...each(iterable)];
const size = (r) => {
  const n = smallIndex(r);
  if (n < 0) throw new ValueError('r must be non-negative');
  return n;
};
function combinations(...args) {
  const [iterable, r] = bind('combinations', args, ['iterable', 'r'], 2);
  const p = pool(iterable), k = size(r), n = p.length;
  return fromGen('combinations', (function* gen() {
    if (k > n) return;
    const ix = Array.from({ length: k }, (_, i) => i);
    for (;;) {
      yield tuple(ix.map((i) => p[i]));
      let i = k - 1;
      while (i >= 0 && ix[i] === i + n - k) i--;
      if (i < 0) return;
      ix[i]++;
      for (let j = i + 1; j < k; j++) ix[j] = ix[j - 1] + 1;
    }
  }()));
}
function combinations_with_replacement(...args) {
  const [iterable, r] = bind('combinations_with_replacement', args, ['iterable', 'r'], 2);
  const p = pool(iterable), k = size(r), n = p.length;
  return fromGen('combinations_with_replacement', (function* gen() {
    if (!n && k) return;
    const ix = new Array(k).fill(0);
    for (;;) {
      yield tuple(ix.map((i) => p[i]));
      let i = k - 1;
      while (i >= 0 && ix[i] === n - 1) i--;
      if (i < 0) return;
      ix.fill(ix[i] + 1, i);
    }
  }()));
}
function permutations(...args) {
  const [iterable, r] = bind('permutations', args, ['iterable', 'r'], 1);
  const p = pool(iterable), n = p.length;
  if (!isNone(r) && !isInt(r)) throw new TypeError('Expected int as r');
  const k = isNone(r) ? n : size(r);
  return fromGen('permutations', (function* gen() {
    if (k > n) return;
    const ix = p.map((_, i) => i);
    const cycles = Array.from({ length: k }, (_, i) => n - i);
    yield tuple(ix.slice(0, k).map((i) => p[i]));
    for (;;) {
      let i = k - 1;
      for (; i >= 0; i--) {
        if (--cycles[i] === 0) {
          ix.push(ix.splice(i, 1)[0]);
          cycles[i] = n - i;
        } else {
          const j = n - cycles[i];
          [ix[i], ix[j]] = [ix[j], ix[i]];
          yield tuple(ix.slice(0, k).map((x) => p[x]));
          break;
        }
      }
      if (i < 0) return;
    }
  }()));
}
function product(...args) {
  const [iterables, kw] = splitKw('product', args, ['repeat']);
  const times = kw.repeat === undefined ? 1 : smallIndex(kw.repeat);
  if (times < 0) throw new ValueError('repeat argument cannot be negative');
  const once = iterables.map(pool);
  const pools = [];
  for (let i = 0; i < times; i++) pools.push(...once);
  return fromGen('product', (function* gen() {
    if (pools.some((p) => !p.length)) return;
    const ix = new Array(pools.length).fill(0);
    for (;;) {
      yield tuple(ix.map((i, j) => pools[j][i]));
      let j = pools.length - 1;
      while (j >= 0 && ix[j] === pools[j].length - 1) ix[j--] = 0;
      if (j < 0) return;
      ix[j]++;
    }
  }()));
}

module.exports = {
  accumulate, batched, chain, combinations, combinations_with_replacement, compress, count, cycle, dropwhile,
  filterfalse, groupby, islice, pairwise, permutations, product, repeat, starmap, takewhile, tee, zip_longest,
};
