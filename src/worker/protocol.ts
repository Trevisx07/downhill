import type { GridRow } from '../core/landscape/loss-grid';
import type { BuildEvent, Mountain, Recipe } from '../core/landscape/mountain';
import type { Slice } from '../core/landscape/plane';
import type { Domain } from '../core/surfaces/surface';

/** From the page to the worker. A new build replaces the one that is running. */
export type BuildRequest =
  | {
      readonly kind: 'build';
      readonly id: number;
      readonly recipe: Recipe;
      readonly seed: number;
    }
  | { readonly kind: 'cancel' };

/** From the worker to the page. Every reply names the request it belongs to. */
export type BuildReply =
  | { readonly kind: 'events'; readonly id: number; readonly events: readonly BuildEvent[] }
  | { readonly kind: 'done'; readonly id: number; readonly mountain: Mountain }
  | { readonly kind: 'failed'; readonly id: number; readonly isNoFairMap: boolean };

/** From the build worker to its helper. New rows replace the ones that are being read. */
export type RowRequest =
  | {
      readonly kind: 'read';
      readonly id: number;
      readonly slice: Slice;
      readonly domain: Domain;
    }
  | { readonly kind: 'stop' };

/** One finished row. The id is the one of its request. */
export interface RowReply {
  readonly id: number;
  readonly row: GridRow;
}
