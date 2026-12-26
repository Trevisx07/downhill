import { hypot } from '../maths';
import type { Point, Surface } from '../surfaces/surface';

/** Second derivatives of a loss at one point. */
export interface Curvature {
  readonly xx: number;
  readonly xy: number;
  readonly yy: number;
}

/** Distance between samples, as a share of the domain's width and height. */
const SAMPLE_SHARE = 1e-5;

/** Estimates the Hessian from central differences of the gradient. */
export function estimateCurvature({ domain, gradient }: Surface, { x, y }: Point): Curvature {
  const reachX = SAMPLE_SHARE * (domain.xMax - domain.xMin);
  const reachY = SAMPLE_SHARE * (domain.yMax - domain.yMin);
  const right = gradient(x + reachX, y);
  const left = gradient(x - reachX, y);
  const above = gradient(x, y + reachY);
  const below = gradient(x, y - reachY);
  return {
    xx: (right.x - left.x) / (2 * reachX),
    // Both mixed derivatives are equal in theory, so averaging them cancels some rounding.
    xy: (right.y - left.y) / (4 * reachX) + (above.x - below.x) / (4 * reachY),
    yy: (above.y - below.y) / (2 * reachY),
  };
}

export function largestEigenvalue({ xx, xy, yy }: Curvature): number {
  return (xx + yy) / 2 + hypot((xx - yy) / 2, xy);
}

/**
 * The current learning rate as a share of the local stability limit, 2 * (1 + momentum) / lambda.
 * Above 1, steps on a bowl this steep grow instead of settling. Where the ground does not curve
 * upwards there is no local limit, so the load is 0.
 */
export function gripLoad(learningRate: number, momentum: number, eigenvalue: number): number {
  if (!(eigenvalue > 0)) return 0;
  return (learningRate * eigenvalue) / (2 * (1 + momentum));
}
