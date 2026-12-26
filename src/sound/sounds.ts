import type { Race } from '../core/race/race';

/** Everything together stays about this loud, where 1 is as loud as the device goes. */
const MASTER_VOLUME = 0.3;
/** Seconds that a level takes to follow the ball, so that nothing ever clicks. */
const FOLLOW_SECONDS = 0.06;

/** A ball this fast, in map widths per step, is as loud as rolling gets. */
const FULL_SPEED = 0.012;
const SPEED_SMOOTHING = 0.2;
const ROLL = { volume: 0.55, lowest: 110, highest: 620 };
const SLIP = { volume: 0.16, pitch: 1900, narrowness: 1.4, tremble: 13 };

/** Notes in hertz: D, A, and the D above, then the medals climb on from there. */
const FINISH_NOTES = [293.66, 440, 587.33];
const MEDAL_NOTES = [587.33, 739.99, 880];
const MEDAL_GAP_SECONDS = 0.14;
const ESCAPE = { from: 330, to: 82, seconds: 1.1, volume: 0.3 };

/** The parts that sound all the time and only change their level. */
interface Voices {
  readonly context: AudioContext;
  readonly master: GainNode;
  readonly rollVolume: GainNode;
  readonly rollTone: BiquadFilterNode;
  readonly slipVolume: GainNode;
}

/**
 * Quiet sounds made on the spot, without any audio files. Browsers only allow sound after the
 * first click or key, so nothing is created before `wake`.
 */
export class Sounds {
  #isOn = false;
  #voices: Voices | null = null;
  #speed = 0;
  #place: { readonly x: number; readonly y: number } | null = null;

  setOn(isOn: boolean): void {
    this.#isOn = isOn;
    if (isOn) this.wake();
    else void this.#voices?.context.suspend();
  }

  /** Call on every click and key press. */
  wake(): void {
    if (!this.#isOn) return;
    try {
      this.#voices ??= createVoices();
      if (this.#voices.context.state === 'suspended') {
        this.#voices.context.resume().catch(() => undefined);
      }
    } catch {
      // Without an audio device the game stays silent.
      this.#isOn = false;
    }
  }

  /** Call when a race is loaded. */
  startRace(): void {
    this.#place = null;
    this.#speed = 0;
  }

  /** Call after every step, to hear how fast the ball rolls. */
  followStep({ player, level }: Race): void {
    const { x, y } = player.position;
    const from = this.#place ?? { x, y };
    const { xMin, xMax } = level.surface.domain;
    const speed = Math.hypot(x - from.x, y - from.y) / (xMax - xMin);
    this.#speed += SPEED_SMOOTHING * (speed - this.#speed);
    this.#place = { x, y };
  }

  /** Call once per frame. When the ball is not rolling, it fades out. */
  update(isRolling: boolean, isSlipping: boolean): void {
    const { context, rollVolume, rollTone, slipVolume } = this.#voices ?? {};
    if (!this.#isOn || !context || !rollVolume || !rollTone || !slipVolume) return;
    const share = isRolling ? Math.min(1, this.#speed / FULL_SPEED) : 0;
    const now = context.currentTime;
    // A square root, because ears hear the first bit of speed most.
    rollVolume.gain.setTargetAtTime(ROLL.volume * Math.sqrt(share), now, FOLLOW_SECONDS);
    rollTone.frequency.setTargetAtTime(
      ROLL.lowest + (ROLL.highest - ROLL.lowest) * share,
      now,
      FOLLOW_SECONDS,
    );
    const slip = isRolling && isSlipping ? SLIP.volume : 0;
    slipVolume.gain.setTargetAtTime(slip, now, FOLLOW_SECONDS);
  }

  playFinish(): void {
    FINISH_NOTES.forEach((note, i) => {
      this.#ring(note, 0.11 * i, 1.6, 0.22);
    });
  }

  /** One bell for every medal. */
  playMedals(count: number): void {
    MEDAL_NOTES.slice(0, count).forEach((note, i) => {
      this.#ring(note, 0.25 + MEDAL_GAP_SECONDS * i, 1.1, 0.16);
    });
  }

  /** A tone that falls with the ball. */
  playEscape(): void {
    const { from, to, seconds, volume } = ESCAPE;
    this.#playTone('triangle', volume, 0, seconds, (tone, start) => {
      tone.frequency.setValueAtTime(from, start);
      tone.frequency.exponentialRampToValueAtTime(to, start + seconds);
    });
  }

  /** A soft bell: the note, and a quieter one far above it that dies away sooner. */
  #ring(note: number, delay: number, seconds: number, volume: number): void {
    this.#playTone('sine', volume, delay, seconds, (tone, start) => {
      tone.frequency.setValueAtTime(note, start);
    });
    this.#playTone('sine', volume / 6, delay, seconds / 3, (tone, start) => {
      tone.frequency.setValueAtTime(note * 2.76, start);
    });
  }

  #playTone(
    type: OscillatorType,
    volume: number,
    delay: number,
    seconds: number,
    tune: (tone: OscillatorNode, start: number) => void,
  ): void {
    if (!this.#isOn || !this.#voices) return;
    const { context, master } = this.#voices;
    const start = context.currentTime + delay;
    const tone = new OscillatorNode(context, { type });
    const fade = new GainNode(context, { gain: 0 });
    tune(tone, start);
    fade.gain.setValueAtTime(0, start);
    fade.gain.linearRampToValueAtTime(volume, start + 0.012);
    fade.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    tone.connect(fade).connect(master);
    tone.start(start);
    tone.stop(start + seconds);
  }
}

function createVoices(): Voices {
  const context = new AudioContext();
  const master = new GainNode(context, { gain: MASTER_VOLUME });
  master.connect(context.destination);

  const noise = new AudioBufferSourceNode(context, { buffer: createNoise(context), loop: true });
  const rollTone = new BiquadFilterNode(context, { type: 'lowpass', frequency: ROLL.lowest });
  const rollVolume = new GainNode(context, { gain: 0 });
  noise.connect(rollTone).connect(rollVolume).connect(master);

  const scrape = new BiquadFilterNode(context, {
    type: 'bandpass',
    frequency: SLIP.pitch,
    Q: SLIP.narrowness,
  });
  // The scrape swells and fades quickly, like skis that skid.
  const tremble = new GainNode(context, { gain: 0.6 });
  const wave = new OscillatorNode(context, { frequency: SLIP.tremble });
  const depth = new GainNode(context, { gain: 0.4 });
  wave.connect(depth).connect(tremble.gain);
  const slipVolume = new GainNode(context, { gain: 0 });
  noise.connect(scrape).connect(tremble).connect(slipVolume).connect(master);

  noise.start();
  wave.start();
  return { context, master, rollVolume, rollTone, slipVolume };
}

/** Two seconds of brown noise. Its deep rumble sounds more like rolling than plain hiss. */
function createNoise(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, 2 * context.sampleRate, context.sampleRate);
  const samples = buffer.getChannelData(0);
  let level = 0;
  for (let i = 0; i < samples.length; i++) {
    level = 0.98 * level + 0.2 * (Math.random() - 0.5);
    samples[i] = level;
  }
  // Tilts the noise so that its end meets its start, or every loop would click.
  const drift = (samples[samples.length - 1] - samples[0]) / samples.length;
  for (let i = 0; i < samples.length; i++) samples[i] -= drift * i;
  return buffer;
}
