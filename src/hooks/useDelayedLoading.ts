import { useState, useEffect, useRef } from 'react';

/**
 * Delays the "loading" state by a threshold (default 180ms) to prevent
 * flashing skeleton skeletons on fast network responses.
 *
 * Returns true only after isLoading has been true for at least thresholdMs.
 * If isLoading becomes false before the threshold, the loading state never
 * displays, avoiding skeleton flash on fast responses.
 */
export function useDelayedLoading(isLoading: boolean, thresholdMs: number = 180): boolean {
  const [showLoading, setShowLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isLoading) {
      // Only show loading after thresholdMs
      timerRef.current = setTimeout(() => {
        setShowLoading(true);
      }, thresholdMs);
    } else {
      // IsLoading became false - clear any pending timer and hide loading
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setShowLoading(false);
    }

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [isLoading, thresholdMs]);

  return showLoading;
}
