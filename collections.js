'use strict';
// Python's collections module. Classes work with or without `new`.
const core = require('pyglobal/lib/core');
const py = require('pyglobal');

const { TypeError, ValueError, KeyError, IndexError, RuntimeError } = py;
const {
  isNone, isDict, isPlain, smallIndex, typeName, repr, eq, compare, each, isClass, typeNames,
  has: own, PyTuple, PyDict, PyIterator, dictPairs, splitKw, NotImplemented, Kwargs,
} = core;

const INSPECT = Symbol.for('nodejs.util.inspect.custom');
/** Let Python-style calls such as deque([1, 2]) work without `new`. */
function pythonic(C) {
  const P = new Proxy(C, { apply: (_, self, args) => new P(...args) });
  Object.defineProperty(C.prototype, 'constructor', { value: P, writable: true, configurable: true });
  return P;
}
const hidden = (o, props) => {
  for (const k of Object.keys(props)) Object.defineProperty(o, k, { value: props[k], writable: true, configurable: true });
};
const kwOf = (args) => {
  const last = args[args.length - 1];
  return last instanceof Kwargs ? args.pop() : args.length > 1 && isPlain(last) ? args.pop() : {};
};
const plus = (a, b) => (Number.isSafeInteger(a + b) || !Number.isInteger(a) || !Number.isInteger(b) ? a + b : py.sum([a, b]));
const minus = (a, b) => plus(a, -b);

// ---- Counter ---------------------------------------------------------------------------
const Counter = pythonic(class Counter extends PyDict {
  constructor(...args) {
    super();
    this.update(...args);
  }
  /** The count, or 0 if missing (Python's c[key]). */
  get(k, dflt = 0) { return super.get(k, dflt); }
  _merge(args, f) {
    const kw = kwOf(args);
    if (args.length > 1) throw new TypeError(`expected at most 1 positional argument, got ${args.length}`);
    const src = args[0];
    if (isDict(src)) for (const [k, v] of dictPairs(src)) this.set(k, f(this.get(k), v));
    else if (!isNone(src)) for (const k of each(src)) this.set(k, f(this.get(k), 1));
    for (const k of Object.keys(kw)) this.set(k, f(this.get(k), kw[k]));
  }
  update(...args) { this._merge(args, plus); }
  subtract(...args) { this._merge(args, minus); }
  elements() {
    const pairs = super.entries();
    let key, left = 0;
    return new PyIterator('itertools.chain', () => {
      while (left <= 0) {
        const r = pairs.next();
        if (r.done) return r;
        [key, left] = r.value;
      }
      left--;
      return { value: key, done: false };
    });
  }
  most_common(n) {
    const all = [...super.entries()].map((p) => PyTuple.make(p)).sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0));
    return isNone(n) ? all : all.slice(0, Math.max(0, smallIndex(n)));
  }
  total() { return py.sum([...super.values()]); }
  copy() { return new Counter(this); }
  _combine(other, f) {
    if (!(other instanceof Counter)) return NotImplemented;
    const out = new Counter();
    for (const k of new Set([...this.keys(), ...[...other.keys()].filter((x) => !this.has(x))])) {
      const v = f(this.get(k), other.get(k));
      if (v > 0) out.set(k, v);
    }
    return out;
  }
  __add__(o) { return this._combine(o, plus); }
  __sub__(o) { return this._combine(o, minus); }
  __and__(o) { return this._combine(o, (a, b) => (a < b ? a : b)); }
  __or__(o) { return this._combine(o, (a, b) => (a > b ? a : b)); }
  add(o) { return need(this.__add__(o), '+', this, o); }
  sub(o) { return need(this.__sub__(o), '-', this, o); }
  and(o) { return need(this.__and__(o), '&', this, o); }
  or(o) { return need(this.__or__(o), '|', this, o); }
  __eq__(o) {
    if (!(o instanceof Counter)) return NotImplemented;
    return [...this.keys(), ...o.keys()].every((k) => eq(this.get(k), o.get(k)));
  }
  __repr__() {
    if (!this.size) return 'Counter()';
    return `Counter({${this.most_common().map(([k, v]) => `${repr(k)}: ${repr(v)}`).join(', ')}})`;
  }
});
function need(r, op, a, b) {
  if (r === NotImplemented) throw new TypeError(`unsupported operand type(s) for ${op}: '${typeName(a)}' and '${typeName(b)}'`);
  return r;
}

// ---- OrderedDict and defaultdict --------------------------------------------------------
const plainRepr = (d) => `{${[...d.entries()].map(([k, v]) => `${repr(k)}: ${repr(v)}`).join(', ')}}`;
const nested = [];
const guard = (d, text, body) => {
  if (nested.includes(d)) return text;
  nested.push(d);
  try { return body(); } finally { nested.pop(); }
};
function fill(d, args) {
  const kw = kwOf(args);
  if (args.length > 1) throw new TypeError(`expected at most 1 argument, got ${args.length}`);
  if (args.length) for (const [k, v] of dictPairs(args[0])) d.set(k, v);
  for (const k of Object.keys(kw)) d.set(k, kw[k]);
}

const OrderedDict = pythonic(class OrderedDict extends PyDict {
  constructor(...args) { super(); fill(this, args); }
  popitem(...args) {
    const [pos, kw] = splitKw('popitem', args, ['last'], 0);
    const last = pos.length ? pos[0] : kw.last === undefined || kw.last;
    if (!this.size) throw new KeyError("'dictionary is empty'");
    const pair = last ? [...this.entries()].pop() : this.entries().next().value;
    this.delete(pair[0]);
    return PyTuple.make(pair);
  }
  move_to_end(key, last = true) {
    if (isPlain(last)) last = last.last;
    if (!this.has(key)) throw new KeyError(repr(key));
    const value = this.get(key);
    const rest = last ? [] : [...this.entries()].filter(([k]) => !eq(k, key));
    this.delete(key);
    this.set(key, value);
    for (const [k, v] of rest) { this.delete(k); this.set(k, v); }
  }
  copy() { return new OrderedDict(this); }
  __eq__(o) {
    if (!(o instanceof OrderedDict)) return NotImplemented;
    const a = [...this.entries()], b = [...o.entries()];
    return a.length === b.length && a.every(([k, v], i) => eq(k, b[i][0]) && eq(v, b[i][1]));
  }
  __repr__() { return guard(this, '...', () => (this.size ? `OrderedDict(${plainRepr(this)})` : 'OrderedDict()')); }
});

const defaultdict = pythonic(class defaultdict extends PyDict {
  constructor(...args) {
    super();
    const factory = args.shift();
    if (!isNone(factory) && !py.callable(factory)) throw new TypeError('first argument must be callable or None');
    hidden(this, { default_factory: isNone(factory) ? null : factory });
    if (args.length === 1 && args[0] instanceof Kwargs) args.unshift({});
    fill(this, args);
  }
  /** get(key) adds and returns the default, like Python's d[key]; get(key, x) only looks. */
  get(k, ...dflt) {
    if (this.has(k)) return super.get(k);
    if (dflt.length) return dflt[0];
    return this.__missing__(k);
  }
  __missing__(k) {
    const f = this.default_factory;
    if (f === null) throw new KeyError(repr(k));
    const value = isClass(f) && !typeNames.has(f) ? new f() : f(); // eslint-disable-line new-cap
    this.set(k, value);
    return value;
  }
  copy() { return new defaultdict(this.default_factory, this); }
  __repr__() { return guard(this, '...', () => `defaultdict(${repr(this.default_factory)}, ${plainRepr(this)})`); }
});

// ---- deque --------------------------------------------------------------------------------
const deque = pythonic(class deque {
  constructor(...args) {
    const [pos, kw] = splitKw('deque', args, ['iterable', 'maxlen'], 0);
    const iterable = pos.length ? pos[0] : kw.iterable;
    const maxlen = pos.length > 1 ? pos[1] : kw.maxlen;
    if (!isNone(maxlen) && smallIndex(maxlen) < 0) throw new ValueError('maxlen must be non-negative');
    // A ring buffer: both ends are O(1). `ver` detects changes during iteration.
    hidden(this, { _buf: new Array(8), _head: 0, _n: 0, _ver: 0, _max: isNone(maxlen) ? null : smallIndex(maxlen) });
    if (iterable !== undefined) this.extend(iterable);
  }
  get maxlen() { return this._max; }
  get length() { return this._n; }
  _slot(i) { return (this._head + i) & (this._buf.length - 1); }
  _grow() {
    if (this._n < this._buf.length) return;
    const items = [...this];
    this._buf = items.concat(new Array(items.length));
    this._head = 0;
  }
  append(x) {
    if (this._max === 0) return;
    if (this._n === this._max) this.popleft();
    this._grow();
    this._buf[this._slot(this._n++)] = x;
    this._ver++;
  }
  appendleft(x) {
    if (this._max === 0) return;
    if (this._n === this._max) this.pop();
    this._grow();
    this._head = this._slot(-1);
    this._buf[this._head] = x;
    this._n++;
    this._ver++;
  }
  pop() {
    if (!this._n) throw new IndexError('pop from an empty deque');
    const at = this._slot(--this._n), x = this._buf[at];
    this._buf[at] = undefined;
    this._ver++;
    return x;
  }
  popleft() {
    if (!this._n) throw new IndexError('pop from an empty deque');
    const x = this._buf[this._head];
    this._buf[this._head] = undefined;
    this._head = this._slot(1);
    this._n--;
    this._ver++;
    return x;
  }
  extend(iterable) { for (const x of iterable === this ? [...this] : each(iterable)) this.append(x); }
  extendleft(iterable) { for (const x of iterable === this ? [...this] : each(iterable)) this.appendleft(x); }
  rotate(n = 1) {
    n = smallIndex(n);
    if (this._n < 2) return;
    n = ((n % this._n) + this._n) % this._n;
    if (n <= this._n / 2) while (n--) this.appendleft(this._take(true));
    else for (n = this._n - n; n--;) this.append(this._take(false));
  }
  _take(right) { return right ? this.pop() : this.popleft(); }
  clear() { while (this._n) this.pop(); this._ver++; }
  copy() { return new deque(this, this._max); }
  reverse() { const items = [...this].reverse(); this.clear(); this.extend(items); }
  _find(x, from = 0, to = this._n) {
    for (let i = from; i < to; i++) {
      const v = this._buf[this._slot(i)];
      if (v === x || eq(v, x)) return i;
    }
    return -1;
  }
  count(x) { let n = 0; for (const v of this) if (v === x || eq(v, x)) n++; return n; }
  index(x, start = 0, stop = this._n) {
    const fix = (i) => (i < 0 ? Math.max(0, i + this._n) : Math.min(i, this._n));
    const i = this._find(x, fix(smallIndex(start)), fix(smallIndex(stop)));
    if (i < 0) throw new ValueError(`${repr(x)} is not in deque`);
    return i;
  }
  includes(x) { return this._find(x) >= 0; }
  insert(i, x) {
    if (this._n === this._max) throw new IndexError('deque already at its maximum size');
    const items = [...this];
    items.splice(smallIndex(i), 0, x);
    this.clear();
    this.extend(items);
  }
  remove(x) {
    const i = this._find(x);
    if (i < 0) throw new ValueError(`${repr(x)} is not in deque`);
    this.__delitem__(i);
  }
  _at(i) {
    i = smallIndex(i);
    if (i < 0) i += this._n;
    if (i < 0 || i >= this._n) throw new IndexError('deque index out of range');
    return i;
  }
  /** Item at i (negative counts from the end), or undefined, like Array's at(). */
  at(i) { if (i < 0) i += this._n; return i >= 0 && i < this._n ? this._buf[this._slot(i)] : undefined; }
  __getitem__(i) { return this._buf[this._slot(this._at(i))]; }
  __setitem__(i, x) { this._buf[this._slot(this._at(i))] = x; }
  __delitem__(i) {
    const items = [...this];
    items.splice(this._at(i), 1);
    this.clear();
    this.extend(items);
  }
  __len__() { return this._n; }
  _iter(name, pick) {
    const ver = this._ver;
    let i = 0;
    return new PyIterator(name, () => {
      if (this._ver !== ver) throw new RuntimeError('deque mutated during iteration');
      return i < this._n ? { value: this._buf[this._slot(pick(i++))], done: false } : { value: undefined, done: true };
    });
  }
  [Symbol.iterator]() { return this._iter('_collections._deque_iterator', (i) => i); }
  __reversed__() { return this._iter('_collections._deque_reverse_iterator', (i) => this._n - 1 - i); }
  __eq__(o) { return o instanceof deque ? eq([...this], [...o]) : NotImplemented; }
  __lt__(o) { return o instanceof deque ? compare('<', [...this], [...o]) : NotImplemented; }
  __gt__(o) { return o instanceof deque ? compare('>', [...this], [...o]) : NotImplemented; }
  __add__(o) {
    if (!(o instanceof deque)) throw new TypeError(`can only concatenate deque (not "${typeName(o)}") to deque`);
    const d = this.copy();
    d.extend(o);
    return d;
  }
  __hash__() { throw new TypeError("unhashable type: 'collections.deque'"); }
  __repr__() {
    return guard(this, '[...]', () => `deque([${Array.from(this, repr).join(', ')}]${this._max === null ? '' : `, maxlen=${this._max}`})`);
  }
  toJSON() { return [...this]; }
  toString() { return this.__repr__(); }
  [INSPECT]() { return this.__repr__(); }
});

// ---- ChainMap --------------------------------------------------------------------------------
const holds = (m, k) => (m instanceof Map ? m.has(k) : own(m, k));
const read = (m, k) => (m instanceof Map ? m.get(k) : m[k]);
const ChainMap = pythonic(class ChainMap extends Map {
  static get [Symbol.species]() { return Map; }
  constructor(...maps) {
    super();
    for (const m of maps) if (!isDict(m)) throw new TypeError(`'${typeName(m)}' object is not a mapping`);
    hidden(this, { maps: maps.length ? maps : [new PyDict()] });
  }
  get size() { return this._keys().size; }
  get parents() { return new ChainMap(...this.maps.slice(1)); }
  new_child(m) { return new ChainMap(isNone(m) ? new PyDict() : m, ...this.maps); }
  _keys() {
    const d = new PyDict();
    for (const m of [...this.maps].reverse()) for (const k of each(m)) d.set(k, null);
    return d;
  }
  has(k) { return this.maps.some((m) => holds(m, k)); }
  get(k, dflt = null) { const m = this.maps.find((x) => holds(x, k)); return m ? read(m, k) : dflt; }
  set(k, v) {
    const [m] = this.maps;
    if (m instanceof Map) m.set(k, v);
    else Object.defineProperty(m, k, { value: v, writable: true, enumerable: true, configurable: true });
    return this;
  }
  delete(k) {
    const [m] = this.maps;
    if (!holds(m, k)) throw new KeyError(repr(`Key not found in the first mapping: ${repr(k)}`));
    return m instanceof Map ? m.delete(k) : delete m[k];
  }
  pop(k, ...dflt) {
    if (holds(this.maps[0], k)) { const v = read(this.maps[0], k); this.delete(k); return v; }
    if (dflt.length) return dflt[0];
    throw new KeyError(repr(`Key not found in the first mapping: ${repr(k)}`));
  }
  clear() { if (!this.maps) return; for (const k of [...each(this.maps[0])]) this.delete(k); }
  keys() { return this._keys().keys(); }
  * entries() { for (const k of this.keys()) yield [k, this.get(k)]; }
  * values() { for (const k of this.keys()) yield this.get(k); }
  items() { return new PyIterator('dict_items', (() => { const it = this.entries(); return () => { const r = it.next(); return r.done ? r : { value: PyTuple.make(r.value), done: false }; }; })()); }
  forEach(f, self) { for (const [k, v] of this.entries()) f.call(self, v, k, this); }
  [Symbol.iterator]() { return this.entries(); }
  copy() { return new ChainMap(new PyDict(dictPairs(this.maps[0])), ...this.maps.slice(1)); }
  __repr__() { return `ChainMap(${this.maps.map(repr).join(', ')})`; }
  toString() { return this.__repr__(); }
  [INSPECT]() { return this.__repr__(); }
});

// ---- namedtuple ---------------------------------------------------------------------------------
const KEYWORDS = new Set(`False None True and as assert async await break class continue def del elif else except finally
  for from global if import in is lambda nonlocal not or pass raise return try while with yield`.split(/\s+/));
const isIdentifier = (s) => /^[\p{ID_Start}_][\p{ID_Continue}]*$/u.test(s);

function namedtuple(...args) {
  const [pos, kw] = splitKw('namedtuple', args, ['rename', 'defaults', 'module'], 2);
  if (pos.length !== 2) throw new TypeError(`namedtuple() takes 2 positional arguments but ${pos.length} were given`);
  const typename = String(pos[0]);
  let fields = typeof pos[1] === 'string' ? pos[1].replace(/,/g, ' ').split(/\s+/).filter(Boolean) : [...each(pos[1])].map(String);
  if (kw.rename) {
    const seen = new Set();
    fields = fields.map((f, i) => {
      const bad = !isIdentifier(f) || KEYWORDS.has(f) || f[0] === '_' || seen.has(f);
      seen.add(f);
      return bad ? `_${i}` : f;
    });
  }
  for (const n of [typename, ...fields]) {
    if (!isIdentifier(n)) throw new ValueError(`Type names and field names must be valid identifiers: ${repr(n)}`);
    if (KEYWORDS.has(n)) throw new ValueError(`Type names and field names cannot be a keyword: ${repr(n)}`);
  }
  const seen = new Set();
  for (const f of fields) {
    if (f[0] === '_' && !kw.rename) throw new ValueError(`Field names cannot start with an underscore: ${repr(f)}`);
    if (seen.has(f)) throw new ValueError(`Encountered duplicate field name: ${repr(f)}`);
    seen.add(f);
  }
  const defaults = isNone(kw.defaults) ? [] : [...each(kw.defaults)];
  if (defaults.length > fields.length) throw new TypeError('Got more default values than field names');
  const firstDefault = fields.length - defaults.length;

  const build = (values) => {
    const t = Reflect.construct(PyTuple, [], C); // eslint-disable-line no-use-before-define
    for (const v of values) t.push(v);
    return Object.freeze(t);
  };
  const Base = {
    [typename]: class extends PyTuple {
      constructor(...given) {
        super();
        const [positional, named] = splitKw(typename, given, fields, 0);
        const fail = (m) => new TypeError(`${typename}.__new__() ${m}`);
        if (positional.length > fields.length) {
          const most = fields.length + 1;
          throw fail(`takes ${defaults.length ? `from ${firstDefault + 1} to ${most}` : most} positional argument${most === 1 ? '' : 's'} but ${positional.length + 1} were given`);
        }
        const missing = [];
        const values = fields.map((f, i) => {
          if (i < positional.length) {
            if (own(named, f)) throw fail(`got multiple values for argument '${f}'`);
            return positional[i];
          }
          if (own(named, f)) return named[f];
          if (i >= firstDefault) return defaults[i - firstDefault];
          missing.push(`'${f}'`);
          return undefined;
        });
        if (missing.length) {
          const list = missing.length === 1 ? missing[0]
            : missing.length === 2 ? missing.join(' and ') : `${missing.slice(0, -1).join(', ')}, and ${missing[missing.length - 1]}`;
          throw fail(`missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}: ${list}`);
        }
        for (const v of values) this.push(v);
        Object.freeze(this);
      }
      static _make(iterable) {
        const values = [...each(iterable)];
        if (values.length !== fields.length) throw new TypeError(`Expected ${fields.length} arguments, got ${values.length}`);
        return build(values);
      }
      _asdict() { return new PyDict(fields.map((f, i) => [f, this[i]])); }
      _replace(changes = {}) {
        const unknown = Object.keys(changes).filter((k) => !fields.includes(k));
        if (unknown.length) throw new ValueError(`Got unexpected field names: ${repr(unknown)}`);
        return build(fields.map((f, i) => (own(changes, f) ? changes[f] : this[i])));
      }
      __repr__() { return `${typename}(${fields.map((f, i) => `${f}=${repr(this[i])}`).join(', ')})`; }
    },
  }[typename];
  fields.forEach((f, i) => Object.defineProperty(Base.prototype, f, { get() { return this[i]; }, configurable: true }));
  const names = PyTuple.make(fields);
  Object.defineProperty(Base.prototype, '_fields', { value: names });
  hidden(Base, { _fields: names, _field_defaults: new PyDict(defaults.map((d, i) => [fields[firstDefault + i], d])) });
  const C = pythonic(Base);
  return C;
}

module.exports = { Counter, OrderedDict, defaultdict, deque, ChainMap, namedtuple };
