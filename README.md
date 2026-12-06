# Phantom Jam

An interactive traffic experiment in a single page. No libraries, no build
step, no network. A ring of cars drives around with one rule: accelerate when
there is room, and occasionally brake for no reason. Out of that noise,
stop-and-go waves appear and travel **backwards** through the traffic — phantom
jams. Add a share of smooth drivers and the waves thin out.

![Phantom Jam screenshot](preview.png)

## Run it

Open `index.html` in a browser. That's it — the page works from `file://`.

If your browser prefers a server:

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

No installation, no dependencies, no build. Tested in Chromium via
`agent-browser`; the JavaScript uses only standard Canvas and DOM APIs.

## What to do

1. Click **Phantom jam** (25% density, 0% smooth drivers). Let it run for
   10 seconds. Red bands appear in the space–time diagram and slope down-left.
2. Raise **Smooth drivers** to 20%, then 50%. The stopped fraction falls, the
   average speed rises, and the red bands become fewer and narrower.
3. Press **⚡ JAM** to stop one random car and watch a fresh wave spread
   backwards from the disturbance.
4. Try **Free flow** (10%) and **Gridlock** (40%).

Keyboard: `space` pause/play, `R` reset, `J` inject a jam.

| Control | What it does |
| --- | --- |
| Density | Share of the 180 cells occupied. Resets the run. |
| Random braking | Probability per human driver per step that it brakes by one cell/s. Applied live. |
| Smooth drivers | Share of drivers that never brake at random. Applied live, without resetting. |
| Pause / Jam / Reset | Exactly what they say. |
| Scenarios | Reproducible presets (fixed seed). |

## What you are looking at

**Top strip.** A ring road, unrolled and laid flat. A car leaving on the right
re-enters on the left. Colour is speed: red = stopped, cyan = free flow. A white
top marks a smooth driver.

**Bottom panel.** The same road over time: position → across, time ↓ down,
newest at the top, last 10 seconds kept. Each car paints the cells it covers
during each step, so its trail is a world-line. A trail's slope is its speed:
shallow trails are fast, steep trails are slow. When a car stops, the trail
turns red. A sequence of those red segments forms a band that slopes
down-left: the jam is moving backwards while every car in it is trying to move
forwards. The header hint marks the direction: **red waves travel ←**.

This is the counterintuitive part. A jam is not a place where something
happened; it is a wave propagating through the stream. A single unnecessary
tap of the brake is enough to seed one. At the default jam preset, cross-
correlating the stopped-car maps gives a backward wave speed of about
**0.68 cells per step** (`node verify.js`), i.e. roughly two-thirds of a car
length per update — while the cars themselves move forward at up to 5.

## The model

A Nagel–Schreckenberg-style cellular automaton, with one important
implementation choice explained below.

- 180 cells on a ring. Each car occupies one cell.
- Integer speeds `0..5` cells per step.
- `gap` = number of empty cells between a car and its leader.
- 20 update steps per second in the browser.
- Humans brake randomly with probability `p`; smooth drivers have `p = 0`.

Each step, from front to back:

```text
v ← min(v + 1, vmax, gap)
if human and rand() < p:  v ← max(0, v − 1)
move forward v cells, wrapping around the ring
```

**Sequential update.** The leader moves first, then the follower sees the
leader's *new* position. A follower is therefore only allowed into cells the
leader has already vacated, which makes the update collision-free without a
worst-case safety margin. The start car rotates each step, so the small
one-step conservatism at the "seam" is shared. This is not the exact parallel
1992 rule, but it preserves the phenomenology and is easier to reason about.

**Smooth drivers** are a minimal, deliberately unglamorous proxy for
cooperative adaptive cruise control: they simply never brake at random. They
are not a calibrated ACC/IDM model, they do not communicate, and the share is
not a fleet forecast. See *Limitations* below.

## What is verified

```bash
node test.js     # 20 assertions: invariants, determinism, emergent claims
node verify.js   # the multi-seed numbers quoted below
```

Same commands via npm: `npm test` and `npm run verify`.

`test.js` checks, among other things:

- car count matches density, positions stay unique and in range;
- **no collisions or invalid speeds in 20,000 steps** at 50% density;
- the same seed produces the same state; a different seed does not;
- low density stays near free flow; moderate density + noise collapses speed;
- every one of 10 seeds improves with 20% smooth drivers;
- mean speed is monotonic in smooth-driver share;
- live AV reassignment preserves positions and speeds;
- jam injection zeroes exactly one car's speed.

`verify.js` measures 10 seeds × 4,000 steps after a 1,000-step warm-up
(density 0.25, p = 0.40, vmax = 5):

| Smooth share | Mean speed, cells/step | vs. 0% |
| ---: | ---: | ---: |
| 0% | 2.314 | — |
| 5% | 2.416 | +4.4% |
| 10% | 2.519 | +8.9% |
| 20% | 2.786 | +20.4% |
| 35% | 3.222 | +39.2% |
| 50% | 3.623 | +56.6% |

Reference points: free flow (density 0.10, p = 0.25) averages 4.620 cells/step
(92% of `vmax`); the jammed case above averages 2.314 (46% of `vmax`) with
27.4% of cars stopped. The mean is monotonic in the smooth-driver share, and
the 20% share improves every seed individually.

`verify.js` also cross-correlates stopped-car maps at lags of 10, 20 and 40
steps. The peak shifts are −7, −14 and −26 cells, giving a mean backward wave
speed of **0.68 cells/step** for the default preset. That is why the red bands
lean left.

These numbers are reproducible **for this model**, not measurements of real
traffic. See the limitations.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | UI, canvas rendering, animation loop, controls. |
| `traffic.js` | Simulation core. Runs in the browser and in Node (UMD-ish). |
| `test.js` | Assertion suite; exits non-zero on failure. |
| `verify.js` | Multi-seed experiment that produces the table above. |
| `preview.png` | Screenshot used in this README. |
| `favicon.svg` | Tab icon. |
| `JOURNAL.md` | Build log, decisions and time stamps. |

## Limitations and non-goals

- **No lane changes, merges, exits, traffic lights, trucks, or heterogeneous
  speed limits.** One lane, one ring, one car length per cell.
- **The AV proxy is simple.** "Smooth" means "does not random-brake." Real ACC
  has time headways, actuation limits, sensing delays and string-stability
  issues. The qualitative result (less noise → fewer waves) is robust; the
  exact percentages are not a forecast.
- **Not calibrated.** No real vehicle counts, no fundamental-diagram fitting.
  The flow index is just density × average speed in cells/step.
- **A ring is not a highway.** Periodic boundaries avoid boundary effects, but
  real networks have on-ramps and bottlenecks that create jams too.
- **Rendering was checked manually** in Chromium at desktop and 390 px mobile
  widths; there are no automated rendering tests.
- **No persistence.** Refresh resets everything.

## Sources and attribution

Background, not code:

- K. Nagel and M. Schreckenberg, "A cellular automaton model for freeway
  traffic", *Journal de Physique I* **2** (1992) 2221–2229.
  DOI: [10.1051/jp1:1992277](https://doi.org/10.1051/jp1:1992277).
- R. E. Stern, S. Cui, M. L. Delle Monache, R. Bhadani, M. Bunting, M. Churchill,
  N. Hamilton, R. Haulcy, H. Pohlmann, F. Wu, B. Piccoli, B. Seibold, J. Sprinkle,
  and D. B. Work, "Dissipation of stop-and-go waves via control of autonomous
  vehicles: Field experiments", *Transportation Research Part C* **89** (2018)
  205–221. [arXiv:1705.01693](https://arxiv.org/abs/1705.01693).
- Wikipedia, "Nagel–Schreckenberg model", used as background only; no text
  copied.

Everything in this directory is original code except where noted. The app makes
no network requests: all assets are local and the system font stack is used.

## License

MIT — see [`LICENSE`](LICENSE). Copyright (c) 2026 dimassaa.

## Кратко (по-русски)

- **Что это.** Интерактивная клеточная модель кольцевой дороги: случайное
  торможение само по себе рождает волны пробок, которые едут **назад** по
  потоку. Ползунок «Smooth drivers» добавляет водителей без случайного
  торможения — пробки становятся реже, средняя скорость растёт.
- **Запуск.** Открыть `index.html` в браузере (работает с `file://`, без
  установки зависимостей). Тесты: `node test.js`. Числа и измерение скорости
  волны: `node verify.js`.
- **Проверено.** 20/20 тестов; 10 сидов; при плотности 25% и шуме 0.40:
  20% «гладких» водителей дают +20% средней скорости, 50% — +57%; волна
  пробки идёт назад со скоростью ≈0.68 клетки за шаг.
- **Честные ограничения.** Это качественная клеточная модель, а не
  калибровочный прогноз; «гладкий» водитель — минимальный прокси ACC, без
  связи между машинами. Нет перестроений, съездов и светофоров.
