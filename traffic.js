/* Phantom Jam — Nagel–Schreckenberg traffic core.
 *
 * Runs both in the browser (window.Traffic) and in Node (module.exports) so the
 * emergent behaviour can be verified headlessly. No dependencies.
 *
 * Model notes:
 * - Ring of N cells, integer velocities 0..vmax, sequential update.
 * - "gap" is the number of empty cells between a car and its leader.
 * - Cars update sequentially from front to back, so a follower only moves
 *   into cells its leader has already vacated. The update is collision-free
 *   by construction, without a worst-case safety margin.
 * - Human drivers may randomly brake (probability pBrake). "Smooth"
 *   (AV-proxy) drivers never do. This is a deliberately minimal proxy for
 *   cooperative adaptive cruise control, not a full ACC/IDM model.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Traffic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const DEFAULTS = {
    N: 240,
    vmax: 5,
    density: 0.25,
    pBrake: 0.25,
    avShare: 0,
    seed: 12345,
  };

  class Sim {
    constructor(opts) {
      this.reset(opts || {});
    }

    reset(opts) {
      const o = Object.assign({}, DEFAULTS, this.opts || {}, opts || {});
      // Clamp continuous parameters so a bad caller cannot make the ring
      // inconsistent (e.g. density > 1 would leave no free cell to place cars).
      o.density = Math.max(0, Math.min(1, o.density));
      o.pBrake = Math.max(0, Math.min(1, o.pBrake));
      o.avShare = Math.max(0, Math.min(1, o.avShare));
      this.opts = o;
      this.N = o.N;
      this.vmax = o.vmax;
      this.density = o.density;
      this.pBrake = o.pBrake;
      this.avShare = o.avShare;
      this.rng = mulberry32(o.seed);
      this.stepCount = 0;

      const nCars = Math.max(1, Math.round(this.N * this.density));
      // Evenly spaced start with a little jitter: free flow that later breaks
      // up on its own. Jitter is bounded so cars never start overlapping.
      const spacing = this.N / nCars;
      const cars = [];
      for (let i = 0; i < nCars; i++) {
        const jitter = Math.floor((this.rng() - 0.5) * Math.min(spacing * 0.3, 2));
        cars.push({
          id: i,
          pos: (Math.round(i * spacing) + jitter + this.N) % this.N,
          v: this.vmax,
          av: false,
        });
      }
      // Resolve any collisions caused by jitter (shift right until free).
      cars.sort((a, b) => a.pos - b.pos);
      const used = new Set();
      for (const c of cars) {
        while (used.has(c.pos)) c.pos = (c.pos + 1) % this.N;
        used.add(c.pos);
      }

      // Assign smooth drivers. Exactly round(share * n) cars, chosen by a
      // shuffled deck so the count is stable and reproducible for a seed.
      const nAv = Math.round(this.avShare * nCars);
      const order = cars.map((c) => c.id);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      const avIds = new Set(order.slice(0, nAv));
      for (const c of cars) c.av = avIds.has(c.id);
      this.avOrder = order;

      cars.sort((a, b) => a.pos - b.pos);
      this.cars = cars;
      this.nCars = nCars;
      return this;
    }

    /**
     * Change the smooth-driver share without disturbing positions or speeds.
     * The assignment order is frozen at reset, so raising the share only
     * converts the next cars in that order — no reshuffling flicker.
     */
    setAvShare(share) {
      const clamped = Math.max(0, Math.min(1, share));
      this.avShare = clamped;
      if (this.opts) this.opts.avShare = clamped;
      const nAv = Math.round(clamped * this.cars.length);
      const ids = new Set((this.avOrder || []).slice(0, nAv));
      for (const c of this.cars) c.av = ids.has(c.id);
      return this;
    }

    /**
     * Advance the ring by one update step.
     *
     * Sequential, front-to-back update: the leader moves first, then its
     * follower sees the leader's *new* position. This is collision-free by
     * construction (a follower is only allowed into cells the leader has
     * already vacated) and more efficient than a parallel update with a
     * worst-case safety margin. The single "first" car uses its leader's old
     * position, which is conservative by one step. The starting car rotates
     * each step so that one-step penalty is shared fairly.
     */
    step() {
      const N = this.N;
      const vmax = this.vmax;
      const p = this.pBrake;
      const cars = this.cars;
      const n = cars.length;
      if (!n) { this.stepCount++; return this; }

      const start = this.stepCount % n;
      for (let k = 0; k < n; k++) {
        const i = (start - k + n * 2) % n;
        const car = cars[i];
        const lead = cars[(i + 1) % n];
        // k === 0: leader has not moved yet this step (old position);
        // k > 0: leader already moved, so this gap is exact.
        const gap = n === 1 ? N - 1 : (lead.pos - car.pos - 1 + N) % N;

        let v = Math.min(car.v + 1, vmax, gap);
        // Smooth drivers simply never random-brake; humans sometimes do.
        if (!car.av && this.rng() < p) v = Math.max(0, v - 1);
        car.v = v;
        car.pos = (car.pos + v) % N;
      }

      cars.sort((a, b) => a.pos - b.pos);
      this.stepCount++;
      return this;
    }

    stats() {
      const n = this.cars.length;
      let sum = 0;
      let stopped = 0;
      for (const c of this.cars) {
        sum += c.v;
        if (c.v === 0) stopped++;
      }
      const avgV = n ? sum / n : 0;
      return {
        avgV,
        avgVNorm: avgV / this.vmax,
        // Flow in cars per cell per step: density × average speed.
        flow: this.density * avgV,
        stoppedFrac: n ? stopped / n : 0,
        nCars: n,
        time: this.stepCount,
      };
    }

    /** Force a random car to stop: injects a perturbation (a "phantom jam seed"). */
    injectJam() {
      if (!this.cars.length) return;
      const car = this.cars[Math.floor(this.rng() * this.cars.length)];
      car.v = 0;
      return car;
    }
  }

  /** Run a simulation headlessly and return aggregate metrics over the tail. */
  function measure(opts, steps, warmup) {
    const sim = new Sim(opts);
    const total = steps + (warmup || 0);
    let sum = 0;
    let stopped = 0;
    let samples = 0;
    for (let t = 0; t < total; t++) {
      sim.step();
      if (t >= (warmup || 0)) {
        const s = sim.stats();
        sum += s.avgV;
        stopped += s.stoppedFrac;
        samples++;
      }
    }
    return {
      avgV: sum / samples,
      avgVNorm: sum / samples / sim.vmax,
      stoppedFrac: stopped / samples,
      sim,
    };
  }

  return { Sim, measure, mulberry32, DEFAULTS };
});
