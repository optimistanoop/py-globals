"""Record what real Python does, for test/python.test.js. Run: python test/generate.py"""
import collections, itertools, json, math, os, random, sys

here = os.path.dirname(os.path.abspath(__file__))
cases = []

def outcome(fn):
    try:
        return repr(fn())
    except Exception as e:
        return f"!{type(e).__name__}: {e}"

def case(js, py=None, approx=False):
    cases.append([("~" if approx else "") + js, outcome(lambda: eval(py or js))])

for line in open(os.path.join(here, "cases.txt"), encoding="utf-8"):
    line = line.rstrip("\n")
    if line and not line.startswith("#"):
        js, _, py = line.partition(" ### ")
        case(js.lstrip("~"), py or None, js.startswith("~"))

n = int(sys.argv[1]) if len(sys.argv) > 1 else 25
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(here, "expected.json")
rnd = random.Random(20261226)

def num(x):
    if isinstance(x, int):
        return f"({x}n)" if abs(x) >= 2**53 else f"({x})"
    return f"({x!r})"
def flt():
    k = rnd.random()
    if k < .5: return rnd.uniform(-5, 5)
    if k < .7: return rnd.uniform(-200, 200)
    if k < .85: return rnd.randint(-40, 40) / 4 + .125
    return rnd.uniform(-10, 10) * 10.0 ** rnd.randint(-300, 290)
def whole():
    return rnd.choice([rnd.randint(-9, 60), rnd.randint(0, 10**9), rnd.randint(0, 10**30)])

EXACT1 = "floor ceil trunc sqrt fabs frexp modf ulp degrees radians".split()
APPROX1 = ("acos acosh asin asinh atan atanh cbrt cos cosh exp exp2 expm1 log log2 log10 log1p sin sinh tan tanh "
           "gamma lgamma erf erfc").split()

for _ in range(n):
    x, y, a, b = flt(), flt(), whole(), whole()
    for f in EXACT1: case(f"math.{f}({num(x)})")
    for f in APPROX1: case(f"math.{f}({num(x)})", approx=True)
    for f in "fmod remainder copysign nextafter".split(): case(f"math.{f}({num(x)},{num(y)})")
    for f in "atan2 pow".split(): case(f"math.{f}({num(x)},{num(y)})", approx=True)
    case(f"math.ldexp({num(x)},{rnd.randint(-1100, 900)})")
    for f in "gcd lcm".split(): case(f"math.{f}({num(a)},{num(b)})", f"math.{f}({a},{b})")
    case(f"math.isqrt({num(a)})", f"math.isqrt({a})")
    case(f"math.log({num(a)})", f"math.log({a})", approx=True)
    s, k = rnd.randint(-5, 80), rnd.randint(-1, 40)
    case(f"math.comb({s},{k})"); case(f"math.perm({s},{k})")
    xs = [flt() for _ in range(rnd.randint(0, 8))]; ys = [flt() for _ in xs]
    case(f"math.fsum({xs})"); case(f"math.hypot(...{xs})", f"math.hypot(*{xs})"); case(f"math.dist({xs},{ys})")
    zs = [rnd.uniform(-9, 9) for _ in xs]
    case(f"math.sumprod({zs},{zs[::-1]})")

    p = [rnd.randint(0, 3) for _ in range(rnd.randint(0, 5))]; r = rnd.randint(0, 4)
    for f in "combinations permutations combinations_with_replacement batched".split():
        case(f"list(itertools.{f}({p},{r}))")
    case(f"list(itertools.product({p},{p[:2]}))")
    sl = [rnd.choice([None, rnd.randint(0, 6)]), rnd.choice([None, rnd.randint(0, 9)]), rnd.choice([None, rnd.randint(1, 3)])]
    case(f"list(itertools.islice(range(8),{sl[0]},{sl[1]},{sl[2]}))")
    case(f"list(map(lambda g:[g[0],len(list(g[1]))],itertools.groupby({p})))".replace("lambda g:", "g=>"),
         f"list(map(lambda g:[g[0],len(list(g[1]))],itertools.groupby({p})))")
    case(f"collections.Counter({p}).most_common()")

    seed = rnd.choice([rnd.randint(-10**6, 10**6), rnd.randint(0, 10**40), repr("s%d é😀" % rnd.randint(0, 999)), repr(rnd.random() + .1)])
    js_seed = num(seed) if isinstance(seed, int) else seed
    def seeded(js, py=None, approx=False):
        case(f"(random.seed({js_seed}),{js})", f"(random.seed({seed}),{py or js})[1]", approx)
    m = rnd.choice([rnd.randint(1, 100), rnd.randint(1, 10**9), rnd.randint(1, 10**25)])
    q, w = rnd.randint(1, 60), rnd.randint(1, 60)
    seeded("[random.random(),random.random(),random.random()]")
    seeded(f"[random.randrange({num(m)}),random.randint(-5,{num(m)}),random.randrange(1,{num(m + 5)},3)]",
           f"[random.randrange({m}),random.randint(-5,{m}),random.randrange(1,{m + 5},3)]")
    seeded(f"[random.getrandbits({q}),random.getrandbits({q * 9}),random.choice(range({q}))]")
    seeded(f"[random.sample(range({q * w}),{min(q, w)}),random.sample('abcdefgh',3)]")
    seeded(f"random.sample(['a','b'],{min(5, q)},{{counts:[{q},{w}]}})", f"random.sample(['a','b'],{min(5, q)},counts=[{q},{w}])")
    seeded(f"random.choices('abc',[{q},{w},1],{{k:6}})", f"random.choices('abc',[{q},{w},1],k=6)")
    seeded(f"random.choices(range({q}),{{k:6}})", f"random.choices(range({q}),k=6)")
    seeded(f"((x)=>(random.shuffle(x),x))(list(range({q})))", f"(lambda x:(random.shuffle(x),x)[1])(list(range({q})))")
    seeded(f"random.randbytes({w})")
    A, B = round(rnd.uniform(.1, 6), 3), round(rnd.uniform(.1, 6), 3)
    seeded(f"[random.uniform({A},{B}),random.triangular({A},{A + 9},{A + 3}),random.triangular()]", approx=True)
    seeded(f"[random.gauss({A},{B}),random.gauss(),random.gauss(),random.normalvariate({A},{B}),random.lognormvariate(0,{B})]", approx=True)
    seeded(f"[random.expovariate({A}),random.gammavariate({A},{B}),random.betavariate({A},{B}),random.gammavariate(1,{B})]", approx=True)
    seeded(f"[random.vonmisesvariate({A},{B}),random.paretovariate({A}),random.weibullvariate({A},{B})]", approx=True)
    seeded(f"[random.binomialvariate({q * 5},{rnd.random():.3f}),random.binomialvariate({q},0.1),random.binomialvariate()]")

with open(out, "w", encoding="utf-8", newline="\n") as f:
    f.write('{"python": "%d.%d", "cases": [\n' % sys.version_info[:2])
    f.write(",\n".join(json.dumps(c) for c in cases))
    f.write("\n]}\n")
print(len(cases), "cases")
