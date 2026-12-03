import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

const THRESHOLD = 65; // px of damped pull required to trigger refresh + haptic snap
const MAX_PULL = 96; // px cap on damped pull distance
const SNAP_HEIGHT = 44; // px slot held while syncing
const FEEDBACK_MS = 1000; // exactly 1s micro-line before collapse
const DAMPING = 0.45; // rubber-band resistance

export type PullStatus = 'idle' | 'pulling' | 'ready' | 'syncing' | 'done';

export interface PullToRefreshHandlers {
  onTouchStart: (e: React.TouchEvent) => void;
  onTouchMove: (e: React.TouchEvent) => void;
  onTouchEnd: () => void;
  onTouchCancel: () => void;
}

export interface UsePullToRefreshResult {
  /** Attach to any element inside the scrollable container (or the scroller itself). */
  scrollRef: React.RefObject<HTMLDivElement>;
  /** Current px height of the ephemeral slot. */
  pullY: number;
  status: PullStatus;
  /** Transient confirmation line shown inside the slot ('' when hidden). */
  feedback: string;
  handlers: PullToRefreshHandlers;
}

/** Resolve scrollTop of the nearest scrollable ancestor (or self). */
function resolveScrollTop(el: HTMLElement | null): number {
  let node: HTMLElement | null = el;
  while (node) {
    const oy = typeof window !== 'undefined' ? window.getComputedStyle(node).overflowY : '';
    const scrollable = oy === 'auto' || oy === 'scroll' || oy === 'overlay';
    if (scrollable && node.scrollHeight > node.clientHeight + 1) return node.scrollTop;
    node = node.parentElement;
  }
  if (typeof document !== 'undefined' && document.scrollingElement) {
    return document.scrollingElement.scrollTop;
  }
  return 0;
}

/**
 * Zero-clutter pull-to-refresh.
 *
 * - Only activates on downward drag when the schedule list is at scrollTop === 0.
 * - Rubber-band resistance `dy * 0.45`, capped at MAX_PULL.
 * - One `ImpactStyle.Light` haptic tick the moment pull crosses THRESHOLD (native only).
 * - While refreshing, holds a SNAP_HEIGHT (44px) slot with a TEDx-red spinner.
 * - On resolve (or offline cache fallback) flashes a 1s line ("Updated just now"
 *   / "Offline • Saved schedule") inside the same slot, then collapses to 0px.
 * - No permanent status badge or refresh button is rendered.
 *
 * `onRefresh` resolves `true` when a network sync succeeded, `false` when it
 * fell back to cached/offline data.
 */
export function usePullToRefresh(onRefresh: () => Promise<boolean>): UsePullToRefreshResult {
  const scrollRef = useRef<HTMLDivElement>(null);
  const startY = useRef<number | null>(null);
  const didTick = useRef(false);
  const pullYRef = useRef(0); // latest damped value, avoids stale closure at touchend
  const syncing = useRef(false);
  const mounted = useRef(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onRefreshRef = useRef(onRefresh);

  const [pullY, setPullY] = useState(0);
  const [status, setStatus] = useState<PullStatus>('idle');
  const [feedback, setFeedback] = useState('');

  // Keep latest callback without re-subscribing.
  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const applyPull = useCallback((v: number) => {
    pullYRef.current = v;
    if (mounted.current) setPullY(v);
  }, []);

  const reset = useCallback(() => {
    startY.current = null;
    didTick.current = false;
    applyPull(0);
    if (mounted.current) setStatus('idle');
  }, [applyPull]);

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (syncing.current) return;
      if (e.touches.length !== 1) return;
      // Ignore drags that begin inside fixed overlays / opted-out subtrees.
      const target = e.target as HTMLElement | null;
      if (target && typeof target.closest === 'function' && target.closest('[data-no-ptr]')) return;
      // Cancel any in-flight collapse/feedback from a previous refresh; start fresh.
      if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
      if (mounted.current) { setFeedback(''); setStatus('idle'); }
      applyPull(0);
      // Single haptic tick per gesture; reset only at touchstart / cancel / sync.
      didTick.current = false;
      // Only track when scrolled to the very top (scrollTop === 0 on the real scroller).
      if (resolveScrollTop(scrollRef.current) === 0) {
        startY.current = e.touches[0].clientY;
      } else {
        startY.current = null;
      }
    },
    [applyPull]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (startY.current === null || syncing.current) return;
      if (e.touches.length !== 1) return;
      // Re-check: user may have scrolled since touchstart. Cancel pull but keep tracking.
      if (resolveScrollTop(scrollRef.current) !== 0) {
        applyPull(0);
        if (mounted.current) setStatus('idle');
        return;
      }

      const rawDy = e.touches[0].clientY - startY.current;

      if (rawDy <= 0) {
        applyPull(0);
        if (mounted.current) setStatus('idle');
        return;
      }

      const damped = Math.min(rawDy * DAMPING, MAX_PULL);
      applyPull(damped);

      if (damped >= THRESHOLD) {
        if (mounted.current) setStatus('ready');
        if (!didTick.current) {
          didTick.current = true; // single ImpactStyle.Light tick for this gesture
          if (Capacitor.isNativePlatform()) {
            Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
          }
        }
      } else {
        if (mounted.current) setStatus('pulling');
      }
    },
    [applyPull]
  );

  const onTouchEnd = useCallback(() => {
    if (startY.current === null) return;
    startY.current = null;

    if (syncing.current) return;

    if (pullYRef.current >= THRESHOLD) {
      syncing.current = true;
      didTick.current = false;
      if (mounted.current) setStatus('syncing');
      applyPull(SNAP_HEIGHT);

      Promise.resolve()
        .then(() => onRefreshRef.current())
        .catch(() => false) // any error -> offline fallback
        .then((isOnline) => {
          syncing.current = false; // always reset, even if unmounted
          if (!mounted.current) return;
          const online = isOnline === true;
          setFeedback(online ? 'Updated just now' : 'Offline • Saved schedule');
          setStatus('done');

          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            if (!mounted.current) return;
            applyPull(0);
            setStatus('idle');
            setFeedback('');
          }, FEEDBACK_MS);
        });
    } else {
      reset();
    }
  }, [applyPull, reset]);

  const onTouchCancel = useCallback(() => {
    // Don't trigger refresh on cancel; just collapse.
    if (syncing.current) return;
    reset();
  }, [reset]);

  return {
    scrollRef,
    pullY,
    status,
    feedback,
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel },
  };
}
