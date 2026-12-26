import type { CameraRig } from './camera-rig';

const RADIANS_PER_PIXEL = 0.006;
const ZOOM_PER_WHEEL_PIXEL = 0.0012;

/** Drag to turn, scroll or pinch to zoom. Returns a function that removes the listeners. */
export function connectCameraInput(canvas: HTMLCanvasElement, rig: CameraRig): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  const listeners = new AbortController();
  const options = { signal: listeners.signal };

  const spread = () => {
    const [first, second] = pointers.values();
    return Math.hypot(first.x - second.x, first.y - second.y);
  };

  canvas.addEventListener(
    'pointerdown',
    (event) => {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    },
    options,
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer || pointers.size > 2) return;
      const { x, y } = pointer;
      const spreadBefore = pointers.size === 2 ? spread() : 0;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (pointers.size === 2) {
        const spreadAfter = spread();
        if (spreadBefore > 0 && spreadAfter > 0) rig.zoom(spreadBefore / spreadAfter);
      } else {
        rig.look((x - pointer.x) * RADIANS_PER_PIXEL, (pointer.y - y) * RADIANS_PER_PIXEL);
      }
    },
    options,
  );
  for (const type of ['pointerup', 'pointercancel'] as const) {
    canvas.addEventListener(type, (event) => pointers.delete(event.pointerId), options);
  }
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      rig.zoom(Math.exp(event.deltaY * ZOOM_PER_WHEEL_PIXEL));
    },
    { ...options, passive: false },
  );
  return () => {
    listeners.abort();
  };
}
