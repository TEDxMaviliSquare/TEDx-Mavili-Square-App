import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Bookmark, Check, Layers, PlayCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { FeaturedTalk } from '@/types';
import { TalksService, getInitialTalksSync } from '@/services/talks';
import { NativeService } from '@/services/native';
import { BackStack } from '@/services/backStack';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useDelayedLoading } from '@/hooks/useDelayedLoading';
import { TalkVideoCard } from '@/components/TalkVideoCard';
import { TheaterModal } from '@/components/TheaterModal';

type FilterTab = 'all' | 'saved';

export const FeaturedTalksScreen: React.FC = () => {
  const [talks, setTalks] = useState<FeaturedTalk[]>(() => getInitialTalksSync());
  const [loading, setLoading] = useState<boolean>(false);
  const showLoading = useDelayedLoading(loading, 180);

  const [filter, setFilter] = useState<FilterTab>('all');
  const [activeTalk, setActiveTalk] = useState<FeaturedTalk | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [bouncingBookmarkId, setBouncingBookmarkId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2200);
  }, []);

  // Load saved talk IDs and refresh lineup on mount
  useEffect(() => {
    let active = true;
    setLoading(true);

    TalksService.getSavedTalkIds().then((ids) => {
      if (active) setSavedIds(new Set(ids));
    });

    TalksService.getFeaturedTalks((fresh) => {
      if (active && fresh.length > 0) setTalks(fresh);
    })
      .then((initial) => {
        if (active && initial.length > 0) setTalks(initial);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Track online/offline transitions
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      setIsOnline(false);
      setActiveTalk(null);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Auto-stop playback immediately on tab switch (unmount), screen lock, or app background
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setActiveTalk(null);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let appStateHandle: Promise<{ remove: () => Promise<void> }> | null = null;
    if (Capacitor.isNativePlatform()) {
      appStateHandle = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          setActiveTalk(null);
        }
      });
    }

    return () => {
      setActiveTalk(null);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (appStateHandle) {
        appStateHandle.then((h) => h.remove()).catch(() => {});
      }
    };
  }, []);

  // Android hardware back button closes theater before switching tabs / exiting
  useEffect(() => {
    if (!activeTalk) return;
    const unregister = BackStack.register(() => {
      NativeService.hapticFeedback('light');
      setActiveTalk(null);
      return true;
    });
    return unregister;
  }, [activeTalk]);

  // Pull-to-refresh checks live_control.talks_v and refreshes only if version increased
  const handlePullRefresh = useCallback(async (): Promise<boolean> => {
    const res = await TalksService.refreshFromNetwork(false);
    if (res.talks && res.talks.length > 0) {
      setTalks(res.talks);
    }
    return res.online;
  }, []);

  const pullToRefresh = usePullToRefresh(handlePullRefresh);

  const toggleSave = useCallback(
    async (talkId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      NativeService.hapticFeedback('light');

      setBouncingBookmarkId(talkId);
      setTimeout(() => setBouncingBookmarkId(null), 350);

      const next = new Set(savedIds);
      if (next.has(talkId)) {
        next.delete(talkId);
        showToast('Removed from saved talks');
      } else {
        next.add(talkId);
        showToast('Saved to your talks');
      }
      setSavedIds(next);
      await TalksService.saveTalkIds(Array.from(next));
    },
    [savedIds, showToast]
  );

  const handleShare = useCallback(
    async (talk: FeaturedTalk, e: React.MouseEvent) => {
      e.stopPropagation();
      NativeService.hapticFeedback('light');

      const result = await NativeService.shareContent({
        title: talk.title,
        text: `Watching "${talk.title}" by ${talk.speaker} — Featured on #TEDxMaviliSquare`,
        url: talk.youtube_url,
      });

      if (result === 'copied') {
        showToast('Talk link copied to clipboard');
      }
    },
    [showToast]
  );

  const orderedTalks = useMemo(() => {
    return [...talks].sort((a, b) => a.slot - b.slot);
  }, [talks]);

  const visibleTalks = useMemo(() => {
    if (filter === 'saved') {
      return orderedTalks.filter((t) => savedIds.has(t.id));
    }
    return orderedTalks;
  }, [orderedTalks, filter, savedIds]);

  const savedCount = useMemo(() => {
    return orderedTalks.filter((t) => savedIds.has(t.id)).length;
  }, [orderedTalks, savedIds]);

  return (
    <div
      ref={pullToRefresh.scrollRef}
      {...pullToRefresh.handlers}
      className="px-4 py-2 space-y-5 max-w-lg mx-auto pb-24"
    >
      {/* Zero-clutter Pull-to-Refresh Ephemeral Slot */}
      {(pullToRefresh.pullY > 0 || pullToRefresh.feedback) && (
        <div
          className="flex items-center justify-center overflow-hidden transition-[height] duration-150"
          style={{ height: `${pullToRefresh.pullY}px` }}
        >
          {pullToRefresh.status === 'syncing' ? (
            <div className="w-5 h-5 rounded-full border-2 border-brand-accent border-t-transparent animate-spin" />
          ) : pullToRefresh.feedback ? (
            <span className="text-[11px] font-medium text-zinc-400">
              {pullToRefresh.feedback.replace('Saved schedule', 'Saved talks')}
            </span>
          ) : (
            <span className="text-[11px] font-medium text-zinc-500">
              {pullToRefresh.status === 'ready' ? 'Release to refresh' : 'Pull to refresh'}
            </span>
          )}
        </div>
      )}

      {/* 1. Editorial Header */}
      <div className="pt-1">
        <h1 className="text-2xl font-black text-white tracking-tight">Featured Talks</h1>
        <p className="text-xs text-zinc-400 mt-0.5">
          5 Handpicked Talks • Updated Bi-Weekly
        </p>
      </div>

      {/* 2. Filter Pill Toggle: All (5) | Saved (N) */}
      <div className="vision-nav-capsule rounded-full p-1.5 inline-flex items-center gap-1">
        <button
          type="button"
          onClick={() => {
            NativeService.hapticFeedback('light');
            setFilter('all');
          }}
          className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap ${
            filter === 'all' ? 'vision-active-bubble text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>All ({orderedTalks.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            NativeService.hapticFeedback('light');
            setFilter('saved');
          }}
          className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap ${
            filter === 'saved'
              ? 'vision-active-bubble text-white'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Bookmark className="w-3.5 h-3.5" />
          <span>Saved ({savedCount})</span>
        </button>
      </div>

      {/* 3. Toast Notification Pill */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ y: -16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -16, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="fixed top-20 inset-x-0 z-50 flex justify-center px-4 pointer-events-none"
          >
            <div className="py-2 px-4 rounded-full bg-zinc-900/90 border border-white/20 text-xs font-semibold text-white shadow-2xl backdrop-blur-xl flex items-center gap-2 whitespace-nowrap pointer-events-auto">
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span>{toastMessage}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delayed Skeleton Indicator if network fetch takes > 180ms with empty list */}
      {showLoading && visibleTalks.length === 0 && (
        <div className="glass-card rounded-3xl p-8 text-center">
          <div className="w-6 h-6 rounded-full border-2 border-brand-accent border-t-transparent animate-spin mx-auto" />
        </div>
      )}

      {/* 4. Talks Stack (Slot #1 Hero + Slots #2-#5) */}
      <div className="space-y-4">
        {visibleTalks.map((talk) => (
          <TalkVideoCard
            key={talk.id}
            talk={talk}
            isHero={talk.slot === 1 && filter === 'all'}
            isSaved={savedIds.has(talk.id)}
            isOnline={isOnline}
            isBouncingBookmark={bouncingBookmarkId === talk.id}
            onPlay={(theTalk) => setActiveTalk(theTalk)}
            onToggleSave={toggleSave}
            onShare={handleShare}
          />
        ))}

        {/* Empty State */}
        {visibleTalks.length === 0 && !showLoading && (
          <div className="glass-card rounded-3xl p-8 text-center space-y-3 my-6">
            <div className="w-12 h-12 rounded-2xl bg-[#0C0C10] border border-white/10 flex items-center justify-center mx-auto text-zinc-400">
              {filter === 'saved' ? (
                <Bookmark className="w-6 h-6" />
              ) : (
                <PlayCircle className="w-6 h-6" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {filter === 'saved' ? 'No Saved Talks Yet' : 'No Featured Talks Available'}
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                {filter === 'saved'
                  ? 'Tap the bookmark icon on any talk to save it here for later.'
                  : 'Check back soon for the next bi-weekly lineup.'}
              </p>
            </div>
            {filter !== 'all' && (
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition-colors inline-block"
              >
                View All Talks
              </button>
            )}
          </div>
        )}
      </div>

      {/* 5. Premium Theater Modal (fullscreen video viewing) */}
      <TheaterModal
        talk={activeTalk}
        isOpen={Boolean(activeTalk)}
        onClose={() => setActiveTalk(null)}
      />
    </div>
  );
};
