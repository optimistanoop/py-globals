import { PyBytes } from 'pyglobal';
type Int = number | bigint;
type Seq<T> = ArrayLike<T> & (Iterable<T> | string);
export interface ChoicesOptions { weights?: Iterable<number> | null; cum_weights?: Iterable<number> | null; k?: number }

export function seed(a?: number | bigint | string | Uint8Array | null, version?: 1 | 2): null;
export function getstate(): any;
export function setstate(state: any): null;
export function random(): number;
export function getrandbits(k: number): number;
export function randbytes(n: number): PyBytes;
export function randrange(stop: Int): number;
export function randrange(start: Int, stop: Int, step?: Int): number;
export function randint(a: Int, b: Int): number;
export function choice<T>(seq: Seq<T>): T;
export function shuffle(x: { [index: number]: any; length: number }): null;
export function sample<T>(population: Seq<T>, k: number, options?: { counts?: Iterable<number> | null }): T[];
export function choices<T>(population: Seq<T>, options?: ChoicesOptions): T[];
export function choices<T>(population: Seq<T>, weights: Iterable<number> | null, options?: ChoicesOptions): T[];
export function uniform(a: number, b: number): number;
export function triangular(low?: number, high?: number, mode?: number | null): number;
export function normalvariate(mu?: number, sigma?: number): number;
export function gauss(mu?: number, sigma?: number): number;
export function lognormvariate(mu: number, sigma: number): number;
export function expovariate(lambd?: number): number;
export function vonmisesvariate(mu: number, kappa: number): number;
export function gammavariate(alpha: number, beta: number): number;
export function betavariate(alpha: number, beta: number): number;
export function paretovariate(alpha: number): number;
export function weibullvariate(alpha: number, beta: number): number;
export function binomialvariate(n?: number, p?: number): number;

/** An independent generator with its own seed. */
export class Random {
  constructor(seed?: number | bigint | string | Uint8Array | null);
  seed(a?: number | bigint | string | Uint8Array | null, version?: 1 | 2): null;
  getstate(): any;
  setstate(state: any): null;
  random(): number;
  getrandbits(k: number): number;
  randbytes(n: number): PyBytes;
  randrange(stop: Int): number;
  randrange(start: Int, stop: Int, step?: Int): number;
  randint(a: Int, b: Int): number;
  choice<T>(seq: Seq<T>): T;
  shuffle(x: { [index: number]: any; length: number }): null;
  sample<T>(population: Seq<T>, k: number, options?: { counts?: Iterable<number> | null }): T[];
  choices<T>(population: Seq<T>, options?: ChoicesOptions): T[];
  choices<T>(population: Seq<T>, weights: Iterable<number> | null, options?: ChoicesOptions): T[];
  uniform(a: number, b: number): number;
  triangular(low?: number, high?: number, mode?: number | null): number;
  normalvariate(mu?: number, sigma?: number): number;
  gauss(mu?: number, sigma?: number): number;
  lognormvariate(mu: number, sigma: number): number;
  expovariate(lambd?: number): number;
  vonmisesvariate(mu: number, kappa: number): number;
  gammavariate(alpha: number, beta: number): number;
  betavariate(alpha: number, beta: number): number;
  paretovariate(alpha: number): number;
  weibullvariate(alpha: number, beta: number): number;
  binomialvariate(n?: number, p?: number): number;
}
/** Uses the operating system's secure random source; cannot be seeded. */
export class SystemRandom extends Random {}
