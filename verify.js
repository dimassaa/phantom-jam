/* Multi-seed verification of the two claims the UI makes:
 * 1. Noise alone produces jams at moderate density.
 * 2. Smooth (AV-proxy) drivers reduce congestion, monotonically in share.
 */
const { measure } = require('./traffic.js');

const SEEDS = [1, 7, 11, 23, 42, 99, 123, 2026, 31415, 777];
const STEPS = 4000;
const WARMUP = 1000;
const f = (x, d = 3) => Number(x).toFixed(d);

function summarize(label, opts, key) {
  const vals = SEEDS.map((seed) => measure(Object.assign({ seed }, opts), STEPS, WARMUP)[key]);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  console.log(`${label.padEnd(18)} mean=${f(mean)}  range=[${f(min)}, ${f(max)}]`);
  return { mean, min, max, vals };
}

console.log('=== Claim 1: jams emerge from noise (no smooth drivers) ===');
const free = summarize('density 0.10', { density: 0.10, pBrake: 0.25, avShare: 0 }, 'avgV');
const jam = summarize('density 0.25 p=0.40', { density: 0.25, pBrake: 0.40, avShare: 0 }, 'avgV');
summarize('  stopped frac', { density: 0.25, pBrake: 0.40, avShare: 0 }, 'stoppedFrac');
console.log(`free-flow speed ratio: ${f(free.mean / 5)} of vmax`);
console.log(`jammed speed ratio:    ${f(jam.mean / 5)} of vmax\n`);

console.log('=== Claim 2: smooth drivers help (density 0.25, p=0.40) ===');
const shares = [0, 0.05, 0.1, 0.2, 0.35, 0.5];
const results = shares.map((avShare) =>
  summarize(`av=${f(avShare * 100, 0)}%`, { density: 0.25, pBrake: 0.40, avShare }, 'avgV')
);

console.log('\nper-seed speed (cells/step):');
console.log('seed'.padEnd(8) + shares.map((s) => `${f(s * 100, 0)}%`.padStart(8)).join(''));
SEEDS.forEach((seed, i) => {
  const row = shares.map((avShare) =>
    f(measure({ density: 0.25, pBrake: 0.40, avShare, seed }, STEPS, WARMUP).avgV)
  );
  console.log(String(seed).padEnd(8) + row.map((x) => x.padStart(8)).join(''));
});

const monotone = results.every((r, i) => i === 0 || r.mean > results[i - 1].mean);
console.log(`\nmonotonic in AV share: ${monotone ? 'YES' : 'NO'}`);
console.log(`20% smooth improvement over 0%: ${f((results[3].mean - results[0].mean) / results[0].mean * 100, 1)}%`);
console.log(`50% smooth improvement over 0%: ${f((results[5].mean - results[0].mean) / results[0].mean * 100, 1)}%`);

// ---------------------------------------------------------------------------
// How fast do the jam waves actually travel? Cross-correlate the map of
// stopped cars at time t with the map at t+lag over a range of spatial shifts.
// The peak shift is negative because the pattern moves backwards.
{
  const { Sim } = require('./traffic.js');
  const N = 180;
  const sim = new Sim({ N, vmax: 5, density: 0.25, pBrake: 0.40, avShare: 0, seed: 20261206 });
  const rows = [];
  for (let t = 0; t < 6000; t++) {
    sim.step();
    if (t >= 3000) {
      const r = new Uint8Array(N);
      for (const c of sim.cars) if (c.v === 0) r[c.pos] = 1;
      rows.push(r);
    }
  }
  function corr(a, b, s) {
    let sum = 0;
    for (let x = 0; x < N; x++) sum += a[x] * b[(x + s + N) % N];
    return sum;
  }
  console.log('\n=== Backward wave speed (stopped-car pattern) ===');
  const speeds = [];
  for (const lag of [10, 20, 40]) {
    const acc = new Int32Array(N);
    for (let t = 0; t + lag < rows.length; t++) {
      for (let s = -40; s <= 40; s++) acc[(s + N) % N] += corr(rows[t], rows[t + lag], s);
    }
    let best = { s: 0, v: -1 };
    for (let s = -40; s <= 40; s++) {
      const v = acc[(s + N) % N];
      if (v > best.v) best = { s, v };
    }
    const speed = -best.s / lag; // positive = backwards
    speeds.push(speed);
    console.log(`lag=${String(lag).padStart(2)} steps  peak shift=${String(best.s).padStart(3)} cells  ` +
      `wave speed=${speed.toFixed(2)} cells/step backwards`);
  }
  const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  console.log(`mean: ${mean.toFixed(2)} cells/step backwards`);
}
