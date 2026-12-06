# Journal — Phantom Jam

## 2026-12-06 15:19:45 — Start
- Environment: empty dir, no git (and I will not init one), Linux, 60 min budget.
- Rule: no subagents, local deps only.

## 2026-12-06 15:21 — Project choice
**Project:** "Phantom Jam" — an interactive traffic-flow simulator based on the
Nagel–Schreckenberg cellular automaton, plus a space–time diagram.

**Why:** Phantom traffic jams are a genuinely counterintuitive emergent
phenomenon: nobody crashes, nobody is a "bad driver" in an obvious sense, yet
stop-and-go waves appear out of noise, and the waves travel *backwards* through
traffic. The simulator makes that visible. The stretch goal is the surprising
research result that a small share of smooth, cooperative drivers (a proxy for
adaptive cruise control / autonomous vehicles) can dissolve jams for everyone.

**Success criterion (what "done" means):**
1. Single-page, dependency-free app that opens from `file://` in a browser.
2. Ring-road animation + scrolling space–time diagram that clearly shows
   backward-propagating jam waves.
3. Controls: density, random-braking noise, share of smooth (AV) drivers,
   play/pause, reset, jam injection.
4. A headless Node test that verifies the emergent claim quantitatively
   (AV share reduces congestion / waves).
5. README: what it is, how to run, what is proven vs. what is illustrative.

**Assumptions:**
- Vanilla JS + Canvas, no build step, no external dependencies. Chosen because
  it keeps the artifact reproducible offline and the time budget is small.
- N = 180 cells, vmax = 5. Initial plan was 240; reduced to 180 so the road
  and space–time cells stay legible at 900 px wide.
- "Smooth drivers" are modeled as drivers that never random-brake. I tested
  two more elaborate smoothing rules (do not accelerate into a tight headway;
  keep an extra cell of headway) and both were *worse* in the aggregate, so
  the minimal rule stayed. This is not a full ACC/IDM model — flagged in the
  README.

## 2026-12-06 15:22 — Plan
1. Write simulation core (`traffic.js`) as a UMD-ish module so the same code
   runs in the browser and in Node for verification.
2. Write a quick Node harness to measure avg speed vs AV share before touching UI
   (tune the AV rule against evidence, not vibes).
3. Build `index.html` with animation + space–time diagram.
4. Write tests, README, polish, final verification.

## 2026-12-06 15:24 — Core model: first attempt was wrong
- Wrote `traffic.js` with a parallel update and a "leader may brake by one"
  safety margin. It produced actual collisions within the first step at 50%
  density (a stopped car could force its follower to decelerate much more than
  one cell).
- **Fix:** sequential front-to-back update. The leader moves first; the follower
  then sees the leader's new position and may only move into vacated cells.
  Collision-free by construction. The first car each step uses the old leader
  position; the starting car rotates so the one-step conservatism is shared.
- Verified 20,000 steps at 50% density with mixed driver types: no overlaps.
- Empirically, this update is also faster than the parallel worst-case margin:
  free flow reaches ~4.6 of vmax at 10% density.

## 2026-12-06 15:26 — Tuning against evidence
- Swept density and noise headlessly before building UI. Useful regime:
  density 0.25, p = 0.40 → avg 2.31 cells/step, 27% stopped, clear jams.
  10% density stays near free flow (4.62).
- Tested three smooth-driver rules across shares 0–50% and 10 seeds:
  1. never random-brake (chosen),
  2. also hold speed when headway is tight (worse),
  3. keep one extra cell of headway (worse).
  Rule 1 won and is the simplest. All numbers in README come from it.
- Assumption logged: CA is a qualitative, not calibrated, model.

## 2026-12-06 15:28 — UI MVP and two rendering bugs
- Built `index.html`: ring road, canvas road animation, space-time raster,
  sliders, presets, stats, explanation.
- **Bug 1:** road appeared empty after a few seconds. I was drawing cars at the
  unwrapped accumulated position (`vx * cellW`) without taking it modulo the
  road width; once a car had travelled one screen width, every copy was
  off-canvas. Fixed with modulo + duplicate draws near the seam.
- **Bug 2:** space-time looked like confetti. I was painting only each car's
  destination cell once per step, leaving 4 empty pixels behind a car moving
  5 cells/step. Fixed by painting the entire traversed segment.
- **Readability:** with 600 history rows in 348 px, the backward waves were
  compressed into horizontal bands. Reduced history to 200 rows (10 s at 20
  steps/s), raised the panel to 420 px, and reduced the simulation rate from
  25 to 20 Hz. The red bands now visibly slope down-left.

## 2026-12-06 15:33 — Verification harness
- `test.js`: 20 assertions across structure, determinism, jam emergence,
  smooth-driver monotonicity, live controls and jam injection. **All pass.**
- `verify.js`: 10 seeds × 4,000 steps after 1,000 warm-up. Results:
  - free flow (0.10, p=0.25): 4.620 cells/step, 0 stopped;
  - jam (0.25, p=0.40): 2.314 cells/step, 27.4% stopped;
  - 20% smooth: 2.786 (+20.4%); 50% smooth: 3.623 (+56.6%);
  - monotonic in share, and every seed improves at 20%.
- Recorded the exact table in README.

## 2026-12-06 15:36 — Accessibility and mobile
- `agent-browser a11y`: initially 3 violations (color contrast on small labels,
  missing main landmark). Lightened `--dim-2`, wrapped the layout in `<main>`,
  made the footer a `<footer>`. Re-run: **0 violations** (one incomplete group
  caused by gradient backgrounds; manual check fine).
- Mobile at 390 px: controls were below the long explanation. Used
  `display: contents` + flex order so narrow screens show road → space-time →
  controls → explanation. Fixed a specificity trap where the base `.stack`
  rule overrode the media query (`display:flex` instead of `contents`).
- Verified keyboard: space pauses (clock froze), J injects, presets reset.
- No console errors at any point after the rendering fixes.

## 2026-12-06 15:39 — Documentation and packaging
- README: what it is, run instructions, model equations, verified numbers,
  limitations, sources and licences.
- Added `LICENSE` (MIT), `package.json` (`npm test`), `favicon.svg`,
  `preview.png` (fresh screenshot of the jam scenario).
- Removed the two exploratory scripts after folding their results into
  `verify.js`; kept `verify.js` as the reproducible source of the table.
- No git repository was initialized, as required. All files are local.

## 2026-12-06 15:42 — Status: complete
- `node test.js` → 20/20 pass.
- `node verify.js` reproduces the README table.
- `index.html` opens from `file://`, no console errors, works at desktop and
  390 px.
- Not done / explicitly out of scope: lane changes, on-ramps, calibrated ACC,
  automated visual regression tests, persistence. The smooth-driver rule is a
  proxy, not a vehicle controller.

## 2026-12-06 15:45 — Caught an overclaim
- The UI text said jam waves travel "about one car-length per step", the usual
  textbook shorthand. I measured it instead: cross-correlating the stopped-car
  maps at lags 10/20/40 steps gives 0.70/0.65/0.60 cells/step backwards
  (mean 0.65). Corrected the UI to "roughly two-thirds of a car-length per
  step" and added the measurement to `verify.js` so it is reproducible.
- This is a good example of why 1.10 matters: the qualitative claim was safe,
  the quantitative one was not.

## 2026-12-06 15:46 — Final verification
- `node test.js` → **20/20 pass**.
- `node verify.js` → table above plus wave speed **0.68 cells/step** for the
  default seed (20261206); lags 10/20/40 give 0.70/0.70/0.65.
- Fresh browser session (file://): no console errors; axe-core **0 violations**
  (one incomplete gradient-contrast group, manually checked).
- Manual checks: space pause freezes the clock; `R` resets; `J` injects;
  density 50% → 90 cars; preset buttons reset and highlight; AV slider changes
  the run live; mobile 390 px shows road → diagram → controls → explanation.
- Regenerated `preview.png` from the current UI. Added an English README with
  a short Russian summary at the end.
- Final file set: `index.html`, `traffic.js`, `test.js`, `verify.js`,
  `README.md`, `JOURNAL.md`, `LICENSE`, `package.json`, `favicon.svg`,
  `preview.png`. No git repository, no dependencies, no network.
- Remaining ideas (not done, intentionally): a fundamental-diagram chart,
  lane changes/on-ramps, a calibrated ACC model, automated visual tests.
