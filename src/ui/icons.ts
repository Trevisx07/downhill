import back from '@phosphor-icons/core/assets/bold/arrow-left-bold.svg?raw';
import open from '@phosphor-icons/core/assets/bold/caret-down-bold.svg?raw';
import restart from '@phosphor-icons/core/assets/bold/arrow-counter-clockwise-bold.svg?raw';
import follow from '@phosphor-icons/core/assets/bold/binoculars-bold.svg?raw';
import end from '@phosphor-icons/core/assets/bold/flag-checkered-bold.svg?raw';
import network from '@phosphor-icons/core/assets/bold/graph-bold.svg?raw';
import link from '@phosphor-icons/core/assets/bold/link-bold.svg?raw';
import timer from '@phosphor-icons/core/assets/bold/timer-bold.svg?raw';
import valley from '@phosphor-icons/core/assets/bold/flag-pennant-bold.svg?raw';
import hint from '@phosphor-icons/core/assets/bold/lightbulb-bold.svg?raw';
import map from '@phosphor-icons/core/assets/bold/map-trifold-bold.svg?raw';
import medal from '@phosphor-icons/core/assets/bold/medal-bold.svg?raw';
import pause from '@phosphor-icons/core/assets/bold/pause-bold.svg?raw';
import soundOn from '@phosphor-icons/core/assets/bold/speaker-high-bold.svg?raw';
import soundOff from '@phosphor-icons/core/assets/bold/speaker-slash-bold.svg?raw';
import trophy from '@phosphor-icons/core/assets/bold/trophy-bold.svg?raw';
import type { GripZone } from '../game/grip-gauge';
import type { Trail } from '../game/levels';
import type { RacerId } from '../game/standings';
import { createSvg } from './dom';

const ICONS = {
  back,
  restart,
  follow,
  end,
  valley,
  hint,
  link,
  map,
  medal,
  network,
  open,
  pause,
  soundOff,
  soundOn,
  timer,
  trophy,
};
export type IconName = keyof typeof ICONS;

export function createIcon(name: IconName): SVGElement {
  return createSvg(ICONS[name], 'icon');
}

const drawMarker = (shape: string) =>
  `<svg viewBox="0 0 48 48"><circle class="marker-plate" cx="24" cy="24" r="24"/>${shape}</svg>`;

/** Our own drawings of the usual trail signs, on a snow plate so that black shows too. */
const MARKERS: Readonly<Record<Trail, string>> = {
  green: drawMarker('<circle class="marker-green" cx="24" cy="24" r="15"/>'),
  blue: drawMarker('<rect class="marker-blue" x="11.5" y="11.5" width="25" height="25"/>'),
  black: drawMarker('<path class="marker-black" d="M24 6 38 24 24 42 10 24Z"/>'),
};

export function createMarker(trail: Trail): SVGElement {
  return createSvg(MARKERS[trail], 'marker');
}

/** Two ski tracks: straight, drifting apart, skidding, or ending at an edge. */
const TRACKS: Readonly<Record<GripZone, string>> = {
  calm: 'M4 9h32M4 19h32',
  near: 'M4 11c12 0 20-2 32-7M4 17c12 0 20 2 32 7',
  slipping: 'M4 9c5-8 8-8 11 0s7 8 11 0 6-7 10-3M4 21c5-8 8-8 11 0s7 8 11 0 6-7 10-3',
  offMap: 'M4 9h16M4 19h16M28 3v22M36 9v10',
};

export function createTracks(zone: GripZone): SVGElement {
  return createSvg(
    `<svg viewBox="0 0 40 28" data-zone="${zone}"><path d="${TRACKS[zone]}"/></svg>`,
    'tracks',
  );
}

/** Line patterns in chart units. They match the trails on the ground. */
export const LINE_DASHES: Readonly<Record<RacerId, readonly number[]>> = {
  player: [],
  sgd: [0.1, 5],
  momentum: [7, 6],
  adam: [],
  rival: [7, 5, 0.1, 5],
};

export function createLineSample(racer: RacerId): SVGElement {
  return createSvg(
    `<svg viewBox="0 0 34 8" data-racer="${racer}"><path stroke-dasharray="${LINE_DASHES[racer].join(' ')}" d="M3 4h28"/></svg>`,
    'line-sample',
  );
}
