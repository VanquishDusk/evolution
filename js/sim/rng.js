// Small seeded random generator (sfc32). The same seed always replays the same world.
export function makeRng(seed) {
  let a = 0x9e3779b9 ^ seed, b = 0x243f6a88 ^ (seed * 31), c = 0xb7e15162 ^ (seed * 131), d = seed | 1;
  a |= 0; b |= 0; c |= 0;
  function next() {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  }
  for (let i = 0; i < 20; i++) next();
  next.int = (n) => Math.floor(next() * n);
  next.normal = () => (next() + next() + next() + next() - 2) * 1.732;
  next.poisson = (mean) => {
    if (mean <= 0) return 0;
    const limit = Math.exp(-mean);
    let k = 0, p = 1;
    do { k++; p *= next(); } while (p > limit);
    return k - 1;
  };
  return next;
}
