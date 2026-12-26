import { PyDict, PyIterator } from 'pyglobal';
type Mapping<K, V> = Map<K, V> | { [key: string]: V };
type Pairs<K, V> = Mapping<K, V> | Iterable<readonly [K, V]>;
type Kw<V> = { [key: string]: V };

export interface Counter<T = any> extends PyDict<T, number> {
  /** The count, or 0 if missing: Python's c[key]. */
  get(key: T): number;
  get<D>(key: T, dflt: D): number | D;
  update(source?: Iterable<T> | Mapping<T, number> | any, kwargs?: Kw<number>): void;
  subtract(source?: Iterable<T> | Mapping<T, number> | any, kwargs?: Kw<number>): void;
  elements(): PyIterator<T>;
  most_common(n?: number | null): (readonly [T, number])[];
  total(): number;
  copy(): Counter<T>;
  add(other: Counter<T>): Counter<T>;
  sub(other: Counter<T>): Counter<T>;
  and(other: Counter<T>): Counter<T>;
  or(other: Counter<T>): Counter<T>;
}
export const Counter: {
  new <T = any>(source?: Iterable<T> | Mapping<T, number> | null, kwargs?: Kw<number>): Counter<T>;
  <T = any>(source?: Iterable<T> | Mapping<T, number> | null, kwargs?: Kw<number>): Counter<T>;
};

export interface OrderedDict<K = any, V = any> extends PyDict<K, V> {
  popitem(last?: boolean | { last: boolean }): readonly [K, V];
  move_to_end(key: K, last?: boolean | { last: boolean }): void;
  copy(): OrderedDict<K, V>;
}
export const OrderedDict: {
  new <K = any, V = any>(source?: Pairs<K, V>, kwargs?: Kw<V>): OrderedDict<K, V>;
  <K = any, V = any>(source?: Pairs<K, V>, kwargs?: Kw<V>): OrderedDict<K, V>;
};

export interface defaultdict<K = any, V = any> extends PyDict<K, V> {
  default_factory: (() => V) | (new () => V) | null;
  /** Adds and returns the default if missing: Python's d[key]. */
  get(key: K): V;
  /** Only looks: Python's d.get(key, dflt). */
  get<D>(key: K, dflt: D): V | D;
  copy(): defaultdict<K, V>;
}
type Factory<V> = (() => V) | (new () => V) | null;
export const defaultdict: {
  new <K = any, V = any>(factory?: Factory<V>, source?: Pairs<K, V>, kwargs?: Kw<V>): defaultdict<K, V>;
  <K = any, V = any>(factory?: Factory<V>, source?: Pairs<K, V>, kwargs?: Kw<V>): defaultdict<K, V>;
};

export interface deque<T = any> extends Iterable<T> {
  readonly maxlen: number | null;
  readonly length: number;
  append(x: T): void;
  appendleft(x: T): void;
  pop(): T;
  popleft(): T;
  extend(iterable: Iterable<T>): void;
  extendleft(iterable: Iterable<T>): void;
  rotate(n?: number): void;
  clear(): void;
  copy(): deque<T>;
  reverse(): void;
  count(x: T): number;
  index(x: T, start?: number, stop?: number): number;
  includes(x: T): boolean;
  insert(i: number, x: T): void;
  remove(x: T): void;
  at(i: number): T | undefined;
  __getitem__(i: number): T;
  __setitem__(i: number, x: T): void;
  __delitem__(i: number): void;
  toJSON(): T[];
}
export const deque: {
  new <T = any>(iterable?: Iterable<T>, maxlen?: number | null | { maxlen: number | null }): deque<T>;
  <T = any>(iterable?: Iterable<T>, maxlen?: number | null | { maxlen: number | null }): deque<T>;
};

export interface ChainMap<K = any, V = any> extends Map<K, V> {
  readonly maps: Mapping<K, V>[];
  readonly parents: ChainMap<K, V>;
  get(key: K): V | any;
  get<D>(key: K, dflt: D): V | D;
  new_child(m?: Mapping<K, V> | null): ChainMap<K, V>;
  pop<D>(key: K, dflt?: D): V | D;
  items(): PyIterator<readonly [K, V]>;
  copy(): ChainMap<K, V>;
}
export const ChainMap: {
  new <K = any, V = any>(...maps: Mapping<K, V>[]): ChainMap<K, V>;
  <K = any, V = any>(...maps: Mapping<K, V>[]): ChainMap<K, V>;
};

export type NamedTuple = readonly any[] & {
  readonly [field: string]: any;
  readonly _fields: readonly string[];
  _asdict(): PyDict<string, any>;
  _replace(changes: { [field: string]: any }): any;
};
export interface NamedTupleClass {
  new (...values: any[]): any;
  (...values: any[]): any;
  readonly _fields: readonly string[];
  readonly _field_defaults: PyDict<string, any>;
  _make(iterable: Iterable<any>): any;
}
export function namedtuple(typename: string, field_names: string | Iterable<string>,
  options?: { rename?: boolean; defaults?: Iterable<any> | null; module?: string | null }): NamedTupleClass;
