# Third party work

Downhill uses the work of others under the licences below. The three trail markers and the ski
track shapes on the grip meter are our own drawings, and so is the logo.

## In the game

| What                                                         | Version | Licence     | Copyright                               |
| ------------------------------------------------------------ | ------- | ----------- | --------------------------------------- |
| [three.js](https://threejs.org)                              | 0.187.0 | MIT         | 2010 to 2026 three.js authors           |
| [Phosphor Icons](https://phosphoricons.com)                  | 2.1.1   | MIT         | 2023 Phosphor Icons                     |
| [Barlow](https://github.com/jpt/barlow)                      | 5.3.1   | SIL OFL 1.1 | 2017 The Barlow Project Authors         |
| [Barlow Condensed](https://github.com/jpt/barlow)            | 5.3.1   | SIL OFL 1.1 | 2017 The Barlow Project Authors         |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | 5.3.1   | SIL OFL 1.1 | 2020 The JetBrains Mono Project Authors |

The fonts come from the Fontsource packages, whose versions are shown. The full licence texts are in
[public/licences](public/licences), unchanged, and are published with the game.

Icons used, all in the bold weight: arrow-counter-clockwise, arrow-left, binoculars, caret-down,
flag-checkered, flag-pennant, graph, lightbulb, link, map-trifold, medal, pause, speaker-high,
speaker-slash, timer and trophy.

## Only for development

axe-core 4.14.1 (MPL 2.0) and playwright-core 1.66.1 (Apache 2.0) run the browser checks. They are
not part of the build.

Vite, Vitest, TypeScript, typescript-eslint, ESLint and Prettier build and check the code. All use the
MIT licence, except TypeScript, which uses Apache 2.0. Vite adds a few lines of its own to the build,
to load the 3D code when it is needed.

## Method

The maps use the filter normalised directions of Hao Li, Zheng Xu, Gavin Taylor, Christoph Studer and
Tom Goldstein, [Visualizing the Loss Landscape of Neural Nets](https://arxiv.org/abs/1712.09913), 2018. The code is our own. Himmelblau, Rosenbrock and Rastrigin are classic test functions.
