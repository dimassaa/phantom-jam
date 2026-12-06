/* Phantom Jam — verification suite (no dependencies).
 *
 * Run: node test.js
 *
 * These tests check the properties the UI depends on:
 *  - structural integrity of the ring (no collisions, valid counts),
 *  - determinism for a fixed seed,
 *  - noise-induced jams at moderate density,
 *  - the smooth-driver effect, including monotonicity in penetration.
 */
const { Sim, measure } = require('./traffic.js');

let passed = 0;
let failed = 0;

function check(name, condition, detail) {
  if (condition) {
    passed++;
    console.log('  PASS  ' + name);
  } else {
    failed++;
    console.log('  FAIL  ' + name + (detail ? '  — ' + detail : ''));
  }
}

function positionsUnique(sim) {
  const seen = new Set();
  for (const c of sim.cars) {
    if (seen.has(c.pos)) return false;
    seen.add(c.pos);
  }
  return true;
}

function stateFingerprint(sim) {
  return sim.cars.map((c) => `${c.id}:${c.pos}:${c.v}:${c.av ? 1 : 0}`).join('|');
}

// ---------------------------------------------------------------------------
console.log('\n[1] Structure and invariants');

{
  const sim = new Sim({ N: 120, vmax: 5, density: 0.4, pBrake: 0.5, avShare: 0.4, seed: 1 });
  check('car count matches density', sim.cars.length === Math.round(120 * 0.4),
    `got ${sim.cars.length}`);
  check('positions are unique at start', positionsUnique(sim));
  check('all positions within [0, N)', sim.cars.every((c) => c.pos >= 0 && c.pos < 120));
  check('all velocities within [0, vmax]', sim.cars.every((c) => c.v >= 0 && c.v <= 5));
  check('smooth-driver count matches share',
    sim.cars.filter((c) => c.av).length === Math.round(0.4 * sim.cars.length),
    `got ${sim.cars.filter((c) => c.av).length}`);
}

{
  const sim = new Sim({ N: 180, vmax: 5, density: 0.5, pBrake: 0.6, avShare: 0.3, seed: 42 });
  let collision = false;
  for (let t = 0; t < 20000 && !collision; t++) {
    sim.step();
    if (!positionsUnique(sim)) collision = true;
    for (const c of sim.cars) {
      if (c.v < 0 || c.v > 5) collision = true;
    }
  }
  check('no collisions / invalid speeds in 20,000 steps', !collision);
  check('car count is conserved', sim.cars.length === Math.round(180 * 0.5));
}

// ---------------------------------------------------------------------------
console.log('\n[2] Determinism');

{
  const opts = { N: 100, density: 0.3, pBrake: 0.35, avShare: 0.15, seed: 777 };
  const a = new Sim(opts);
  const b = new Sim(opts);
  for (let t = 0; t < 500; t++) { a.step(); b.step(); }
  check('same seed produces the same state', stateFingerprint(a) === stateFingerprint(b));

  const c = new Sim(Object.assign({}, opts, { seed: 778 }));
  for (let t = 0; t < 500; t++) c.step();
  check('different seed produces a different state', stateFingerprint(a) !== stateFingerprint(c));
}

// ---------------------------------------------------------------------------
console.log('\n[3] Jams emerge from noise (10 seeds)');

{
  const seeds = [1, 7, 11, 23, 42, 99, 123, 2026, 31415, 777];
  const free = seeds.map((seed) =>
    measure({ density: 0.10, pBrake: 0.25, avShare: 0, seed }, 4000, 1000));
  const jam = seeds.map((seed) =>
    measure({ density: 0.25, pBrake: 0.40, avShare: 0, seed }, 4000, 1000));

  const freeAvg = free.reduce((s, r) => s + r.avgV, 0) / free.length;
  const jamAvg = jam.reduce((s, r) => s + r.avgV, 0) / jam.length;
  const jamStopped = jam.reduce((s, r) => s + r.stoppedFrac, 0) / jam.length;

  check('low density stays near free flow (avg > 0.85 vmax)', freeAvg > 0.85 * 5,
    `avg=${freeAvg.toFixed(3)}`);
  check('moderate density + noise collapses speed (avg < 0.60 vmax)', jamAvg < 0.60 * 5,
    `avg=${jamAvg.toFixed(3)}`);
  check('a meaningful fraction is stopped (> 0.20)', jamStopped > 0.20,
    `stopped=${jamStopped.toFixed(3)}`);
  console.log(`        free-flow avg = ${freeAvg.toFixed(3)} cells/step, ` +
    `jammed avg = ${jamAvg.toFixed(3)} cells/step, stopped = ${(jamStopped * 100).toFixed(1)}%`);
}

// ---------------------------------------------------------------------------
console.log('\n[4] Smooth drivers reduce congestion (10 seeds)');

{
  const seeds = [1, 7, 11, 23, 42, 99, 123, 2026, 31415, 777];
  const shares = [0, 0.05, 0.1, 0.2, 0.35, 0.5];
  const means = shares.map((avShare) => {
    const vals = seeds.map((seed) =>
      measure({ density: 0.25, pBrake: 0.40, avShare, seed }, 4000, 1000).avgV);
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  });

  check('every seed improves at 20% smooth drivers',
    seeds.every((seed) => {
      const base = measure({ density: 0.25, pBrake: 0.40, avShare: 0, seed }, 4000, 1000).avgV;
      const av = measure({ density: 0.25, pBrake: 0.40, avShare: 0.2, seed }, 4000, 1000).avgV;
      return av > base;
    }));

  let monotone = true;
  for (let i = 1; i < means.length; i++) if (means[i] <= means[i - 1]) monotone = false;
  check('mean speed is monotonic in smooth-driver share', monotone);
  check('20% smooth drivers improve mean speed by > 15%',
    means[3] > means[0] * 1.15,
    `${(means[3] / means[0] * 100 - 100).toFixed(1)}%`);
  check('50% smooth drivers improve mean speed by > 40%',
    means[5] > means[0] * 1.40,
    `${(means[5] / means[0] * 100 - 100).toFixed(1)}%`);
  console.log('        avg speed by share: ' +
    shares.map((s, i) => `${(s * 100).toFixed(0)}%=${means[i].toFixed(2)}`).join('  '));
}

// ---------------------------------------------------------------------------
console.log('\n[5] Live controls');

{
  const sim = new Sim({ N: 120, density: 0.3, pBrake: 0.3, avShare: 0, seed: 5 });
  const before = sim.cars.map((c) => ({ id: c.id, pos: c.pos, v: c.v }));
  sim.setAvShare(0.25);
  const after = sim.cars.map((c) => ({ id: c.id, pos: c.pos, v: c.v }));

  check('setAvShare preserves positions and speeds',
    JSON.stringify(before) === JSON.stringify(after));
  check('setAvShare sets the requested count',
    sim.cars.filter((c) => c.av).length === Math.round(0.25 * sim.cars.length));

  const lowSet = new Set(sim.cars.filter((c) => c.av).map((c) => c.id));
  sim.setAvShare(0.5);
  const highSet = new Set(sim.cars.filter((c) => c.av).map((c) => c.id));
  check('raising the share only adds smooth drivers',
    [...lowSet].every((id) => highSet.has(id)));

  const target = sim.injectJam();
  check('injectJam returns a car and zeroes its speed', !!target && target.v === 0);
}

// ---------------------------------------------------------------------------
console.log(`\n${failed === 0 ? 'ALL TESTS PASSED' : 'SOME TESTS FAILED'}  ` +
  `(${passed} passed, ${failed} failed)\n`);
process.exitCode = failed === 0 ? 0 : 1;
