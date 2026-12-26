# Downhill

A browser game about gradient descent. The ground is a loss surface, and you steer a ball down it by
tuning the learning rate, momentum and batch size while it moves. SGD, Momentum and Adam race
against you.

Play it at <https://trevisx07.github.io/downhill/>.

![A race on Two Moons, with the controls on the left and the standings on the right](docs/race.png)

## How it works

There are six levels. Three are classic test functions: Himmelblau, Rosenbrock and Rastrigin. The
other three are real networks.

Opening a real level trains a small network in your browser, with 2 inputs, two layers of 16 and
1 output. That makes 337 weights. The game then picks two random directions, scales them per neuron
as in [Li et al. 2018](https://arxiv.org/abs/1712.09913), and uses the loss along those two
directions as the ground. Each step of each ball takes a batch of the data and the
network's own gradient, projected onto the two directions. The drawn terrain is only a picture of
that loss.

Some slices make a bad race. The game rejects a map when the valley sits at the edge, the ground is
too flat, a rival falls off or a simple plan cannot win, and then tries the next one.

```mermaid
flowchart LR
  main["src/main.ts<br>connects everything"] --> ui & render & sound & worker
  ui["src/ui<br>screens and controls"] --> game
  worker["src/worker<br>builds maps off the main thread"] --> game & core
  game["src/game<br>rules, medals, links"] --> core
  render["src/render<br>three.js scene"] --> core["src/core<br>maths, network, optimizers, race"]
  sound["src/sound<br>Web Audio"] --> core
```

Arrows show who may import whom. `src/core` imports nothing, and ESLint enforces these borders.
`src/styles` holds the colours and fonts that the scene and the screens share.

## The grip meter

On a bowl with curvature `lambda`, gradient descent with momentum settles only below a certain
learning rate:

```
limit = 2 * (1 + momentum) / lambda
```

The meter shows the learning rate as a share of that limit, with `lambda` the largest eigenvalue of
the Hessian under the ball. The ground is not a bowl and the ball moves on, so this is a local
estimate. It can say calm just before a fast ball flies off a ridge.

## Replays

A run link holds the level, the seeds and every slider change. Opening it plays the same race again
without a server. Three rules make that work:

- The simulation uses only operations that IEEE 754 rounds exactly. `Math.exp`, `Math.sin` and
  others may differ between browsers, so `src/core/maths.ts` has its own.
- All randomness comes from named, seeded streams, and the race advances in fixed steps.
- The search for a fair map is limited by a count of work, never by a clock.

A test hashes the results of the simulation. When that hash changes, the engine version has to change
too, and links from older versions are refused with an explanation. Each run link also carries a check
of its result, so a replay that ends differently says so.

## Measurements

All on one laptop: Intel Core i5-1235U, Iris Xe graphics, Linux 6.8, Node 22.22 and Chrome 158.

| What                 | Result         | How                                                                               |
| -------------------- | -------------- | --------------------------------------------------------------------------------- |
| Frame rate           | 60 fps         | 240 frames of each level at 1440 by 900 on WebGL 2, `npm run check:browser`       |
| Loss grid            | 1.6 s          | 128 by 128 losses of one map on one thread, median of 7, `npm run measure`        |
| Map build            | 2.5 to 2.6 s   | Medians of 7 new maps for each real level, `npm run measure`                      |
| Gradient check error | 2.1e-7 at most | All 337 gradients against central differences, 5 seeds and 3 datasets, `npm test` |

The screen of that laptop runs at 60 Hz, so the frame rate cannot show more. A build also trains the
network and runs test races, while a second worker already reads grid rows. The slowest of the 21
builds took 6.9 s, because its first maps were turned down. In the gradient check, values
below 1e-6 are compared on an absolute scale, since rounding limits the numeric side. One of the 5,055
values needs that.

## Run it

You need Node 22.13 or newer.

```
npm ci
npm run dev
```

`npm run check` runs types, lint, tests and the build. `npm run check:browser` plays the game in your
installed Chrome. `npm run lab` opens a flat view of a race next to the engine fingerprint. Add
`?stats` to the address for the frame rate, or `?renderer=webgl` to skip WebGPU.

## Limitations

- A real level is a flat 2D slice through 337 dimensions, not the full loss surface. A dip on the
  map can have a way out that the slice does not show, and other directions give other maps.
- The networks are tiny. The maps say little about how large models train.
- The grip meter is a local estimate, as above.
- Replays are tested in Chrome only. The maths should give the same result in other browsers, but
  that has not been measured.
- Build times depend on the processor. A slow phone will need longer than the numbers above.

## Credits

The map method is from Hao Li, Zheng Xu, Gavin Taylor, Christoph Studer and Tom Goldstein,
[Visualizing the Loss Landscape of Neural Nets](https://arxiv.org/abs/1712.09913), 2018. The scene
uses [three.js](https://threejs.org). Fonts, icons and licences are listed in
[THIRD_PARTY.md](THIRD_PARTY.md).

Made by Het Patel. The code is under the [MIT licence](LICENSE).
