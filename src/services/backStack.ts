/**
 * Android back-gesture stack.
 *
 * Overlays (Speaker Bottom Sheet, BTS photo lightbox, etc.) register a
 * handler while open. `@capacitor/app`'s `backButton` listener (wired in
 * App.tsx) calls `BackStack.handle()` first; if no overlay consumes the
 * event it falls back to history navigation / `App.exitApp()`.
 *
 * LIFO: the most recently registered (topmost) overlay closes first.
 */
export type BackHandler = () => boolean; // return true if the event was consumed

const stack: BackHandler[] = [];

export const BackStack = {
  /** Register a back handler; returns an unregister function. */
  register(handler: BackHandler): () => void {
    stack.push(handler);
    return () => {
      const i = stack.lastIndexOf(handler);
      if (i >= 0) stack.splice(i, 1);
    };
  },

  /** Invoke handlers top-down. Returns true if any consumed the event. */
  handle(): boolean {
    for (let i = stack.length - 1; i >= 0; i--) {
      try {
        if (stack[i]()) return true;
      } catch (e) {
        console.warn('[BackStack] handler threw:', e);
      }
    }
    return false;
  },

  /** Number of currently registered overlays (diagnostics). */
  size(): number {
    return stack.length;
  },
};
