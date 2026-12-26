import { DATASET_NAMES, createDataset } from './datasets';
import { NumberHash } from './hash';
import { createFilterNormalizedDirection } from './landscape/directions';
import { LossPlane } from './landscape/plane';
import { trainNetwork } from './landscape/training';
import { tuneRace } from './landscape/tuning';
import { cos, exp, log, log1p, sin, tanh } from './maths';
import { DEFAULT_LAYER_SIZES } from './network/layout';
import { levels } from './race/levels';
import { Race } from './race/race';
import { Random } from './random';

/**
 * Raise `version` and update `fingerprint` together whenever the test says that the numbers have
 * changed. Runs shared from another version are then refused instead of replayed wrongly.
 */
export const ENGINE = { version: 2, fingerprint: 0x05ca2e69 } as const;

const MATHS_SAMPLES = 2000;
const TRAINING_REPORTS = 6;
const PLANE_STEPS = 40;
const RACE_STEPS = 600;

/** A hash of a fixed set of sums, training steps and races. Every browser must get the same. */
export function computeFingerprint(): number {
  const hash = new NumberHash();
  const random = new Random(1);
  for (let i = 0; i < MATHS_SAMPLES; i++) {
    const x = 20 * (random.uniform() - 0.5);
    hash.add(tanh(x), exp(x), sin(x), cos(x), log(x * x), log1p(x * x));
  }
  for (const name of DATASET_NAMES) addNetwork(hash, random.stream(name), name);
  for (const level of levels) {
    const race = new Race(level, 7);
    for (let step = 0; step < RACE_STEPS && !race.isFinished; step++) {
      if (step === 50) race.setPlayerSettings({ ...level.playerSettings, batchSize: 8 });
      race.advance();
    }
    for (const { loss, position } of race.racers) hash.add(loss, position.x, position.y);
  }
  return hash.value;
}

/** Trains a little, slides down the plane through the weights, and tunes a race on it. */
function addNetwork(hash: NumberHash, random: Random, name: (typeof DATASET_NAMES)[number]): void {
  const dataset = createDataset(name, 64, 0.1, random.stream('dataset'));
  const training = trainNetwork(dataset, random.stream('weights'));
  let { parameters: trained } = training.next().value;
  for (let i = 0; i < TRAINING_REPORTS; i++) trained = training.next().value.parameters;
  hash.addAll(trained);

  const direct = () => createFilterNormalizedDirection(trained, DEFAULT_LAYER_SIZES, random);
  const plane = new LossPlane({ dataset, trained, directions: [direct(), direct()] });
  let position = { x: 0.5, y: -0.5 };
  for (let step = 0; step < PLANE_STEPS; step++) {
    const slope = plane.drawBatches(random)(position, 16);
    position = { x: position.x - 0.01 * slope.x, y: position.y - 0.01 * slope.y };
  }
  hash.add(position.x, position.y, plane.value(position.x, position.y));

  const { playerSettings, ghostSettings } = tuneRace({
    domain: { xMin: -1, xMax: 1, yMin: -1, yMax: 1 },
    minima: [],
    start: position,
    value: (x, y) => plane.value(x, y),
    gradient: (x, y) => plane.gradient(x, y),
  });
  for (const { learningRate, momentum, batchSize } of [
    playerSettings,
    ...Object.values(ghostSettings),
  ]) {
    hash.add(learningRate, momentum, batchSize);
  }
}
