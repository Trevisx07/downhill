import type { BuildStatus } from '../game/build-status';
import type { GameLevel } from '../game/levels';
import { create, createButton, setText } from './dom';
import { createMarker } from './icons';
import { NetworkCanvas } from './network-canvas';
import { buildText, describeTraining, text, trailText } from './text';
import type { View, ViewContext } from './view';

/** Training is over in a blink, so it is played back at this pace while the ground is measured. */
const FRAME_MS = 28;

/** Shows the network learning while its mountain rises. */
export function createBuild({ send, palette }: ViewContext, level: GameLevel): View {
  const canvas = new NetworkCanvas(palette);
  const progress = create('p', { class: 'training' });
  const stage = create('p', { class: 'stage' });
  const bar = create('div', {
    class: 'build-bar',
    attributes: { role: 'progressbar', 'aria-label': text.build.progress },
  });
  const cancel = createButton(
    'plain-button',
    () => {
      send({ type: 'back' });
    },
    text.build.cancel,
  );
  const element = create(
    'main',
    { class: 'build' },
    create(
      'div',
      { class: 'briefing-block build-block', attributes: { 'data-cover': '' } },
      create('p', { class: 'trail' }, createMarker(level.trail), trailText[level.trail]),
      create('h1', {}, level.title),
      create('p', { class: 'build-text' }, text.build.explain),
      canvas.element,
      progress,
      stage,
      bar,
      cancel,
    ),
  );

  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = -1;
  let shownAt = 0;

  function showTraining({ frames }: BuildStatus): void {
    // A second try starts with a new dataset.
    if (shown >= frames.length) shown = -1;
    const time = performance.now();
    const last = frames.length - 1;
    if (shown === last || (shown >= 0 && time - shownAt < FRAME_MS)) return;
    shown = isStill ? last : shown + 1;
    shownAt = time;
    const { step, loss, paint } = frames[shown];
    const picture = paint();
    canvas.draw(picture);
    setText(progress, describeTraining(step, loss, picture.accuracy));
  }

  return {
    element,
    firstFocus: cancel,
    showBuild: (status) => {
      showTraining(status);
      const words = buildText[status.stage];
      setText(stage, status.retries > 0 ? `${words}. ${text.build.retry}` : words);
      bar.style.setProperty('--share', status.share.toFixed(3));
      bar.setAttribute('aria-valuenow', String(Math.round(100 * status.share)));
    },
  };
}
