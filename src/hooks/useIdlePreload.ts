import { useEffect } from 'react';

/**
 * Idle-time preloading: after the main thread is idle, dynamically preload
 * lazy route chunks and pre-warm the WebView disk cache for key images.
 *
 * Uses requestIdleCallback when available, falling back to setTimeout.
 */
export function useIdlePreload(imageUrls: string[] = []) {
  useEffect(() => {
    const idleCallback = window.requestIdleCallback;
    const idleCancel = window.cancelIdleCallback;

    if (idleCallback) {
      const idleHandle = idleCallback(() => {
        imageUrls.forEach((url) => {
          const img = new Image();
          img.decoding = 'async';
          img.src = url;
        });
      });

      return () => {
        idleCancel(idleHandle);
      };
    } else {
      // Fallback: use setTimeout
      const timeoutHandle = setTimeout(() => {
        imageUrls.forEach((url) => {
          const img = new Image();
          img.decoding = 'async';
          img.src = url;
        });
      }, 300);

      return () => {
        clearTimeout(timeoutHandle);
      };
    }
  }, [imageUrls]);
}
