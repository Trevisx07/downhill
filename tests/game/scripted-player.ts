import type { Level } from '../../src/core/race/levels';
import { Race } from '../../src/core/race/race';
import type { Racer } from '../../src/core/race/racer';
import type { RacerSettings } from '../../src/core/race/settings';
import { CONTROL_NAMES, nudgeControl, toPosition } from '../../src/game/controls';

/** A script presses at most one key every 6 steps, so 10 a second. */
const STEPS_PER_PRESS = 6;
/** It looks at the screen 4 times a second. */
const STEPS_PER_LOOK = 15;

/** Picks the settings to aim for from what anyone can see: the loss and the map. */
export type Script = (player: Racer, level: Level) => RacerSettings;

export const idle: Script = (_, level) => level.playerSettings;

/** Plays one race using only the same key presses as a person. */
export function play(level: Level, seed: number, script: Script): Race {
  const race = new Race(level, seed);
  let settings = level.playerSettings;
  let aim = settings;
  while (!race.isFinished) {
    if (race.step % STEPS_PER_LOOK === 0) aim = script(race.player, level);
    if (race.step % STEPS_PER_PRESS === 0 && !race.isPlayerDone) {
      settings = pressOneKey(settings, aim, level);
      race.setPlayerSettings(settings);
    }
    race.advance();
  }
  return race;
}

/** Nudges the first control that a press would bring closer to its aim. */
function pressOneKey(settings: RacerSettings, aim: RacerSettings, level: Level): RacerSettings {
  for (const name of CONTROL_NAMES) {
    const distance = (from: RacerSettings) =>
      toPosition(name, aim, level) - toPosition(name, from, level);
    const direction = distance(settings) > 0 ? 1 : -1;
    const next = nudgeControl(settings, name, direction, level);
    if (Math.abs(distance(next)) < Math.abs(distance(settings)) - 1e-9) return next;
  }
  return settings;
}
