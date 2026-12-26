import { math, random, itertools, collections } from '..';
import { combinations } from '../itertools';
const a: number = math.floor(2.5) + math.hypot(3, 4);
const r = new random.Random(42);
const c: string = r.choice(['a', 'b']);
const picks: string[] = random.choices(['a', 'b'], { weights: [1, 2], k: 3 });
for (const [x, y] of itertools.product([1], ['a'])) { const n: number = x; const s: string = y; void n; void s; }
for (const [k, g] of itertools.groupby('aab', (ch) => ch.length)) { const n: number = k; void n; void [...g]; }
const count: number = collections.Counter('banana').get('a');
const d = collections.defaultdict<string, number[]>(() => []);
d.get('x').push(1);
const q = new collections.deque([1, 2, 3], 2);
const first: number = q.popleft();
const P = collections.namedtuple('P', 'x y');
void [a, c, picks, count, first, P(1, 2).x, combinations([1, 2], 2), itertools.chain.from_iterable([[1], [2]])];
