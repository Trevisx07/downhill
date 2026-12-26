/** Bottom centre of a label and its width, all measured in label heights, with y up. */
export interface ScreenLabel {
  x: number;
  y: number;
  readonly width: number;
}

/**
 * Lifts labels that would cover each other or the first racer's ball. Writes how many label
 * heights to raise each one, keeping earlier labels lowest. The ball hangs `ballSize` label
 * heights down from the bottom of the first label.
 */
export function stackLabels(
  labels: readonly ScreenLabel[],
  lifts: number[],
  ballSize: number,
): void {
  const [player] = labels;
  for (let i = 0; i < labels.length; i++) {
    lifts[i] = 0;
    const isOverBall =
      i > 0 &&
      Math.abs(labels[i].x - player.x) < (labels[i].width + ballSize) / 2 &&
      labels[i].y < player.y &&
      labels[i].y + 1 > player.y - ballSize;
    if (isOverBall) lifts[i] = player.y - labels[i].y;
    for (let pass = 0; pass < i; pass++) {
      for (let j = 0; j < i; j++) {
        const isBeside =
          Math.abs(labels[i].x - labels[j].x) >= (labels[i].width + labels[j].width) / 2;
        const gap = labels[i].y + lifts[i] - (labels[j].y + lifts[j]);
        if (!isBeside && Math.abs(gap) < 1) lifts[i] += 1 - gap;
      }
    }
  }
}
