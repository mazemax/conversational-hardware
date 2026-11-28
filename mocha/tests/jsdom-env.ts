/**
 * jsdom environment polyfills for the component test suite.
 *
 * MUST be the first import of tests/components.test.tsx: framer-motion's
 * frame loop captures `requestAnimationFrame` at MODULE LOAD (see
 * motion-dom/es/frameloop/frame.mjs — `createRenderBatcher(typeof
 * requestAnimationFrame !== "undefined" ? requestAnimationFrame : noop)`),
 * and jsdom does not implement rAF or matchMedia. Everything here runs
 * before any component/framer module body evaluates.
 */

let reducedMotion = false;
type MediaListener = () => void;
const mediaListeners = new Set<MediaListener>();

export function setReducedMotion(value: boolean) {
  const changed = value !== reducedMotion;
  reducedMotion = value;
  // framer-motion caches the media query result and only re-reads it on
  // "change" events — notify so useReducedMotion() refreshes between tests.
  if (changed) {
    for (const listener of mediaListeners) listener();
  }
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    get matches() {
      return query.includes("prefers-reduced-motion") ? reducedMotion : false;
    },
    media: query,
    onchange: null,
    addListener: (listener: MediaListener) => mediaListeners.add(listener),
    removeListener: (listener: MediaListener) => mediaListeners.delete(listener),
    addEventListener: (_: string, listener: MediaListener) =>
      mediaListeners.add(listener),
    removeEventListener: (_: string, listener: MediaListener) =>
      mediaListeners.delete(listener),
    dispatchEvent: () => false,
  }),
});

/** Manual rAF queue — pumpFrames(n) advances virtual time by n frames. */
let rafQueue: FrameRequestCallback[] = [];
let virtualNow = 0;

// motion-dom's render batcher computes per-frame delta from
// performance.now() (not the rAF timestamp), so virtual time must back both.
Object.defineProperty(window, "requestAnimationFrame", {
  writable: true,
  value: (cb: FrameRequestCallback) => {
    rafQueue.push(cb);
    return rafQueue.length;
  },
});
Object.defineProperty(window, "cancelAnimationFrame", {
  writable: true,
  value: () => {},
});
Object.defineProperty(window.performance, "now", {
  writable: true,
  value: () => virtualNow,
});

export function pumpFrames(count = 1, dtMs = 16) {
  for (let i = 0; i < count; i++) {
    virtualNow += dtMs;
    const queue = rafQueue;
    rafQueue = [];
    for (const cb of queue) cb(virtualNow);
  }
}

/**
 * Intentionally NOT clearing the queue: motion's render batcher re-arms via
 * `runNextFrame`, so wiping the pending processBatch between tests would
 * stall the frame loop for every later mount. Unmounted components cancel
 * their own subscriptions, so stale batches are harmless no-ops.
 */
export function resetFrames() {
  /* no-op — see above */
}
