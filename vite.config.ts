import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** The game only ever loads its own files. Small assets may be inlined as data. */
const CONTENT_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Only for the build, because the development server puts styles and scripts in the page. */
const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_POLICY },
      injectTo: 'head-prepend',
    },
  ],
};

export default defineConfig({
  // Relative asset paths let the build run from a GitHub Pages subfolder.
  base: './',
  plugins: [contentPolicy],
  // Three.js alone is larger than the default limit, so its warning would never go away.
  build: { chunkSizeWarningLimit: 1200 },
  // The build worker starts a second one, which only works between modules.
  worker: { format: 'es' },
  test: {
    include: ['tests/**/*.test.ts'],
    // Named explicitly so that the numbers the tests print always show, wherever they run.
    reporters: ['default'],
    // Some tests train networks and play whole races, which takes long on a small or busy machine.
    testTimeout: 120_000,
  },
});
