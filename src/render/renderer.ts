import { WebGPURenderer } from 'three/webgpu';

export type BackendName = 'WebGPU' | 'WebGL 2';
export type BackendChoice = 'automatic' | 'webgl' | 'webgpu';

export async function createRenderer(
  canvas: HTMLCanvasElement,
  choice: BackendChoice,
): Promise<WebGPURenderer> {
  const forceWebGL = choice === 'webgl' || (choice === 'automatic' && !(await hasFastWebGPU()));
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL });
  renderer.shadowMap.enabled = true;
  await renderer.init();
  return renderer;
}

export function getBackendName(renderer: WebGPURenderer): BackendName {
  return 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL 2';
}

/** Calls back once when the graphics card stops or the renderer is disposed. */
export function watchForGraphicsLoss(renderer: WebGPURenderer, onLost: () => void): void {
  let hasStopped = false;
  const stop = () => {
    if (hasStopped) return;
    hasStopped = true;
    onLost();
  };
  renderer.onDeviceLost = stop;
  // Three ignores a WebGPU device that was destroyed, but browsers also report a crash that way.
  if ('device' in renderer.backend) {
    void (renderer.backend.device as GPUDevice).lost.then(stop);
  }
}

/** Some browsers offer WebGPU without a graphics card behind it. WebGL is faster there. */
async function hasFastWebGPU(): Promise<boolean> {
  // The DOM types promise navigator.gpu, but many browsers do not have it.
  const gpu = (navigator as Partial<Navigator>).gpu;
  const adapter = await gpu?.requestAdapter();
  return adapter ? !adapter.info.isFallbackAdapter : false;
}
