import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  X,
  ChevronRight,
  Radio,
  Bell,
  BellRing,
  Check,
  Bookmark,
} from 'lucide-react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { ScheduleItem, LiveControl, ScheduleStage } from '@/types';
import { ScheduleService } from '@/services/schedule';
import { NativeService } from '@/services/native';
import {
  getSavedSessionIds,
  toggleSessionReminder,
  reconcileSessionReminders,
} from '@/services/reminders';
import { SpeakerSheet } from '@/components/SpeakerSheet';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useDelayedLoading } from '@/hooks/useDelayedLoading';
import { useIdlePreload } from '@/hooks/useIdlePreload';

type ScheduleFilter = ScheduleStage | 'All' | 'My Lineup';

const SCHEDULE_STORAGE_KEY = 'tedx_cached_schedule';
const LIVE_CONTROL_STORAGE_KEY = 'tedx_cached_live_control';

const STAGE_FILTERS: Array<ScheduleFilter> = [
  'All',
  'My Lineup',
  'Main Stage',
  'Workshops',
  'Breaks',
  'Performances',
];

const stageAccent: Record<ScheduleStage, { border: string; text: string }> = {
  'Main Stage': { border: 'border-l-red-500', text: 'text-red-400' },
  Workshops: { border: 'border-l-amber-400', text: 'text-amber-300' },
  Performances: { border: 'border-l-purple-400', text: 'text-purple-300' },
  Breaks: { border: 'border-l-zinc-500', text: 'text-zinc-400' },
};

export const ScheduleScreen: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  // Synchronous hydration from localStorage (zero-flash boot)
  const cachedSchedule = typeof localStorage !== 'undefined'
    ? localStorage.getItem(SCHEDULE_STORAGE_KEY)
    : null;
  const cachedControl = typeof localStorage !== 'undefined'
    ? localStorage.getItem(LIVE_CONTROL_STORAGE_KEY)
    : null;

  const [items, setItems] = useState<ScheduleItem[]>(() => {
    if (cachedSchedule) {
      try {
        return JSON.parse(cachedSchedule);
      } catch {
        return [];
      }
    }
    return [];
  });

  const [control, setControl] = useState<LiveControl>(() => {
    if (cachedControl) {
      try {
        return JSON.parse(cachedControl);
      } catch {
        return {
          id: '1',
          delay_minutes: 0,
          live_banner_message: null,
          active_poll_code: null,
          updated_at: new Date().toISOString(),
          tickets_mode: 'off_season',
        };
      }
    }
    return {
      id: '1',
      delay_minutes: 0,
      live_banner_message: null,
      active_poll_code: null,
      updated_at: new Date().toISOString(),
      tickets_mode: 'off_season',
    };
  });
  const [activeFilter, setActiveFilter] = useState<ScheduleFilter>('All');
  const [selectedItem, setSelectedItem] = useState<ScheduleItem | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  // Theater Mode reminder: show ONCE on first app open, auto-dismiss, persist.
  const [theaterVisible, setTheaterVisible] = useState(false);
  const [nowTime, setNowTime] = useState(new Date());
  const [savedSessionIds, setSavedSessionIds] = useState<Set<string>>(new Set());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const liveCardRef = useRef<HTMLDivElement | null>(null);
  const hasAutoScrolledRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  // Theater Mode reminder: only on the FIRST time opening the app; auto-dismiss; persist.
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const THEATER_SHOWN_KEY = 'tedx_theater_mode_shown';
    const THEATER_AUTO_DISMISS_MS = 6000;

    (async () => {
      try {
        const shown = await NativeService.storage.get<boolean>(THEATER_SHOWN_KEY);
        if (!active) return;
        if (shown === true) { setTheaterVisible(false); return; } // already seen -> never show again
        setTheaterVisible(true);
        await NativeService.storage.set(THEATER_SHOWN_KEY, true); // mark immediately so re-mount can't re-show
        timer = setTimeout(() => { if (active) setTheaterVisible(false); }, THEATER_AUTO_DISMISS_MS);
      } catch {
        // storage unavailable; keep hidden
      }
    })();

    return () => { active = false; if (timer) clearTimeout(timer); };
  }, []);

  // Load schedule & saved reminders on mount
  useEffect(() => {
    getSavedSessionIds().then((ids) => {
      setSavedSessionIds(new Set(ids));
    });

    ScheduleService.loadScheduleWithSWR(({ items: freshItems, control: freshControl }) => {
      setItems(freshItems);
      setControl(freshControl);
    }).then(({ items: initialItems, control: initialControl }) => {
      setItems(initialItems);
      setControl(initialControl);
    });

    // Auto-update live time clock every 30 seconds
    const clockInterval = setInterval(() => {
      setNowTime(new Date());
    }, 30000);

    const unsubscribe = NativeService.onForeground(() => {
      setNowTime(new Date());
      ScheduleService.refreshFromNetwork().then((fresh) => {
        if (fresh) {
          setItems(fresh.items);
          setControl(fresh.control);
        }
      });
    });

    return () => {
      clearInterval(clockInterval);
      unsubscribe();
    };
  }, []);

  // Reconcile local notifications whenever schedule items or stage delay changes
  useEffect(() => {
    if (items.length > 0) {
      reconcileSessionReminders(items, control.delay_minutes);
    }
  }, [items, control.delay_minutes]);

  // Open speaker sheet from lock-screen notification deep link (?sessionId=...)
  useEffect(() => {
    const targetId = searchParams.get('sessionId');
    if (targetId && items.length > 0) {
      const found = items.find((s) => s.id === targetId);
      if (found) {
        setSelectedItem(found);
        searchParams.delete('sessionId');
        setSearchParams(searchParams, { replace: true });
      }
    }
  }, [searchParams, setSearchParams, items]);

  // Compute Live Status
  const liveStatus = useMemo(() => {
    return ScheduleService.computeLiveStatus(items, control.delay_minutes, nowTime);
  }, [items, control.delay_minutes, nowTime]);

  // Smoothly scroll to the live session once on initial load
  useEffect(() => {
    if (!hasAutoScrolledRef.current && liveStatus.currentSession && liveCardRef.current) {
      hasAutoScrolledRef.current = true;
      const timer = setTimeout(() => {
        liveCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [liveStatus.currentSession]);

  // Filtered Timeline
  const filteredItems = useMemo(() => {
    if (activeFilter === 'All') return items;
    if (activeFilter === 'My Lineup') {
      return items.filter((item) => savedSessionIds.has(item.id));
    }
    return items.filter((item) => item.stage === activeFilter);
  }, [items, activeFilter, savedSessionIds]);

  // Group filtered sessions by start_time to detect parallel slots
  const timeSlotGroups = useMemo(() => {
    const groups: Array<{ time: string; sessions: ScheduleItem[] }> = [];
    const map = new Map<string, ScheduleItem[]>();
    for (const item of filteredItems) {
      const existing = map.get(item.start_time);
      if (existing) {
        existing.push(item);
      } else {
        const list = [item];
        map.set(item.start_time, list);
        groups.push({ time: item.start_time, sessions: list });
      }
    }
    return groups;
  }, [filteredItems]);

  // Zero-clutter pull-to-refresh: reload schedule + live control; offline falls back to cache.
  const fetchSchedule = useCallback(async (): Promise<boolean> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      const fresh = await ScheduleService.refreshFromNetwork();
      if (fresh) {
        setItems(fresh.items);
        setControl(fresh.control);
        return true; // network sync
      }
      return false; // offline cache / unconfigured -> keep what's on screen
    } catch {
      return false;
    }
  }, []);

  const pullToRefresh = usePullToRefresh(fetchSchedule);

  // Zero-clutter pull-to-refresh: only show the spinner slot after 180ms of pulling
  const pullRefreshing = useDelayedLoading(pullToRefresh.status === 'syncing', 180);

  // Idle-time preloading: pre-warm browser cache for key speaker/BTS images
  const imageUrls = useMemo(() => {
    const urls: string[] = [];
    items.forEach((item) => {
      if (item.photo_url) urls.push(item.photo_url);
    });
    return urls;
  }, [items]);
  useIdlePreload(imageUrls);

  const handleFilterClick = (filter: ScheduleFilter) => {
    NativeService.hapticFeedback('light');
    setActiveFilter(filter);
  };

  const handleItemClick = (item: ScheduleItem) => {
    NativeService.hapticFeedback('light');
    setSelectedItem(item);
  };

  const handleToggleReminder = useCallback(
    async (session: ScheduleItem, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      NativeService.hapticFeedback('light');

      const res = await toggleSessionReminder(session, control.delay_minutes);
      setSavedSessionIds((prev) => {
        const next = new Set(prev);
        if (res.saved) next.add(session.id);
        else next.delete(session.id);
        return next;
      });

      if (res.status === 'scheduled') {
        showToast('Reminder set for 10 min before');
      } else if (res.status === 'too_soon') {
        showToast('Starting in less than 10 minutes!');
      } else if (res.status === 'removed') {
        showToast('Removed from My Lineup');
      } else if (res.status === 'denied') {
        showToast('Enable notifications to set reminders');
      }
    },
    [control.delay_minutes, showToast]
  );

  // Stagger container variants for card reflow
  const listVariants = {
    animate: {
      transition: { staggerChildren: 0.03 },
    },
  };

  const cardVariants = {
    initial: { opacity: 0, y: 8 },
    animate: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] as const },
    },
  };

  const renderSessionCard = (item: ScheduleItem, isInsideParallelGroup: boolean) => {
    const isHappeningNow = liveStatus.currentSessionIds.includes(item.id);
    const isSaved = savedSessionIds.has(item.id);
    const accent = stageAccent[item.stage] || stageAccent['Main Stage'];

    return (
      <motion.div
        key={item.id}
        ref={isHappeningNow ? liveCardRef : undefined}
        variants={cardVariants}
        onClick={() => handleItemClick(item)}
        className={`transition-all duration-200 cursor-pointer active:scale-[0.99] flex items-center justify-between gap-3 ${isHappeningNow
            ? 'glass-card-live rounded-2xl p-4'
            : isInsideParallelGroup
              ? `rounded-xl border border-white/[0.08] border-l-2 bg-zinc-900/90 p-3.5 hover:border-white/20 ${accent.border}`
              : `glass-card rounded-2xl p-4 border-l-2 hover:border-white/20 ${accent.border}`
          }`}
      >
        {/* Left: Time column */}
        <div className="flex-shrink-0 w-14 text-left">
          <span
            className={`font-mono text-xs font-bold block tabular-nums ${isHappeningNow ? 'text-white' : 'text-zinc-200'
              }`}
          >
            {item.start_time}
          </span>
          <span className="font-mono text-[10px] text-zinc-500 block tabular-nums">
            {item.end_time}
          </span>
        </div>

        {/* Middle: Content */}
        <div className="flex-1 min-w-0 pr-1">
          <div className="flex items-center gap-2 mb-1">
            <span
              className={`text-[10px] font-bold uppercase tracking-wider ${isHappeningNow ? 'text-zinc-300' : accent.text
                }`}
            >
              {item.stage}
            </span>
            {item.topic_tag ? (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-white/[0.06] text-zinc-300 border border-white/[0.08] normal-case tracking-normal">
                {item.topic_tag}
              </span>
            ) : null}
            {isHappeningNow && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                Live
              </span>
            )}
          </div>
          <h3 className="text-sm font-bold text-white truncate leading-tight">
            {item.title}
          </h3>
          {item.speaker_name && (
            <p className="text-xs text-zinc-400 truncate mt-0.5">{item.speaker_name}</p>
          )}
        </div>

        {/* Right: Speaker Photo + Bell Reminder Toggle */}
        <div className="flex-shrink-0 flex items-center gap-2">
          {item.photo_url ? (
            <img
              src={item.photo_url}
              alt={item.speaker_name || ''}
              className="w-9 h-9 rounded-xl object-cover border border-white/10"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <ChevronRight className="w-4 h-4 text-zinc-600 hidden sm:block" />
          )}

          <button
            type="button"
            onClick={(e) => handleToggleReminder(item, e)}
            aria-label={isSaved ? 'Remove session reminder' : 'Set 10-minute session reminder'}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${isSaved
                ? 'bg-brand-accent/20 text-brand-accent border border-brand-accent/40'
                : 'bg-white/[0.04] text-zinc-400 hover:text-white border border-white/[0.06]'
              }`}
          >
            {isSaved ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
          </button>
        </div>
      </motion.div>
    );
  };

  return (
    <>
    <div
      ref={pullToRefresh.scrollRef}
      className="space-y-5 px-4 pt-2"
      onTouchStart={pullToRefresh.handlers.onTouchStart}
      onTouchMove={pullToRefresh.handlers.onTouchMove}
      onTouchEnd={pullToRefresh.handlers.onTouchEnd}
      onTouchCancel={pullToRefresh.handlers.onTouchCancel}
    >
      {/* Zero-clutter pull-to-refresh: ephemeral 44px slot, no permanent badge/button */}
      <div
        aria-hidden={pullToRefresh.pullY === 0}
        className="overflow-hidden transition-[height] duration-150 ease-out"
        style={{ height: pullToRefresh.pullY }}
      >
        <div className="h-11 w-full flex items-center justify-center gap-2">
          {pullToRefresh.status === 'done' && pullToRefresh.feedback ? (
            <span className="text-[11px] font-medium text-zinc-300" aria-live="polite">{pullToRefresh.feedback}</span>
          ) : pullRefreshing ? (
            <span className="w-4 h-4 rounded-full border-2 border-brand-accent border-t-transparent animate-spin" aria-label="Refreshing" />
          ) : pullToRefresh.status === 'ready' ? (
            <span className="w-1.5 h-1.5 rounded-full bg-brand-accent" aria-hidden="true" />
          ) : null}
        </div>
      </div>

      {/* Floating Reminder Toast */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            data-no-ptr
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

      {/* 1. Live Announcement Banner (Driven by live_control.live_banner_message) */}
      <AnimatePresence>
        {control.live_banner_message && !bannerDismissed && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-red-950/80 via-zinc-900/90 to-red-950/80 border border-red-500/30 p-3.5 shadow-[0_8px_20px_-6px_rgba(235,0,40,0.35)]"
          >
            <div className="flex items-start gap-3 pr-6">
              <Radio className="w-4 h-4 text-brand-accent mt-0.5 flex-shrink-0" />
              <p className="text-xs font-medium text-zinc-100 leading-relaxed">
                {control.live_banner_message}
              </p>
            </div>
            <button
              onClick={() => {
                NativeService.hapticFeedback('light');
                setBannerDismissed(true);
              }}
              className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              aria-label="Dismiss banner"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Theater Mode reminder (subtle, dismissible): silence ringers + keep screen dim for AV crew */}
      <AnimatePresence>
        {theaterVisible && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="relative overflow-hidden rounded-2xl bg-zinc-900/80 border border-white/10 p-3 pr-9"
          >
            <p className="text-[11px] font-medium text-zinc-300 leading-relaxed">
              <span className="font-bold text-white">Theater Mode:</span> please silence ringers and keep your screen dim — thank you to the audio/video crew.
            </p>
            <button
              onClick={() => {
                NativeService.hapticFeedback('light');
                setTheaterVisible(false);
              }}
              className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
              aria-label="Dismiss theater mode reminder"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Delay Offset Indicator (when active) */}
      {liveStatus.delayIndicator && (
        <div className="flex justify-end">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-300 bg-amber-950/50 border border-amber-500/30 px-3 py-1 rounded-full">
            <AlertCircle className="w-3.5 h-3.5" />
            {liveStatus.delayIndicator}
          </span>
        </div>
      )}

      {/* 3. Stage Filter Pills with shared layout sliding highlight */}
      <LayoutGroup>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          {STAGE_FILTERS.map((stage) => {
            const isSelected = activeFilter === stage;
            const isLineup = stage === 'My Lineup';
            return (
              <button
                key={stage}
                onClick={() => handleFilterClick(stage)}
                className="relative glass-pill whitespace-nowrap text-xs font-semibold px-4 py-2 rounded-full transition-colors duration-200 text-zinc-400 hover:text-white flex items-center gap-1.5"
              >
                {isSelected && (
                  <motion.div
                    layoutId="schedule-filter-pill"
                    className="absolute inset-0 rounded-full bg-brand-accent border-brand-accent shadow-[0_0_15px_rgba(235,0,40,0.4)]"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                )}
                {isLineup && (
                  <Bookmark className={`relative z-10 w-3 h-3 ${isSelected ? 'text-white fill-current' : 'text-brand-accent'}`} />
                )}
                <span className={`relative z-10 ${isSelected ? 'text-white' : ''}`}>
                  {stage}
                </span>
                {isLineup && savedSessionIds.size > 0 && (
                  <span
                    className={`relative z-10 text-[10px] font-mono px-1.5 rounded-full ${isSelected ? 'bg-white/25 text-white' : 'bg-white/10 text-zinc-300'
                      }`}
                  >
                    {savedSessionIds.size}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      {/* 4. Timeline List with Parallel Slot Grouping */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeFilter}
          variants={listVariants}
          initial="initial"
          animate="animate"
          className="space-y-3 pb-8"
        >
          {timeSlotGroups.map((group) => {
            const isParallel = group.sessions.length > 1;
            if (!isParallel) {
              return renderSessionCard(group.sessions[0], false);
            }

            return (
              <div
                key={`slot-${group.time}`}
                className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between px-1.5 pt-0.5 text-[11px] font-medium text-zinc-400">
                  <span className="tabular-nums font-mono text-zinc-300">{group.time}</span>
                  <span>{group.sessions.length} parallel sessions</span>
                </div>
                <div className="space-y-2">
                  {group.sessions.map((session) => renderSessionCard(session, true))}
                </div>
              </div>
            );
          })}

          {filteredItems.length === 0 && (
            <div className="text-center py-12 text-zinc-500 text-sm">
              {activeFilter === 'My Lineup'
                ? 'Tap the bell icon on any session to build your personal lineup.'
                : 'No sessions found for this stage filter.'}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

    </div>

    {/* Speaker / Session Bottom Sheet (outside scroll + pull-to-refresh so its drag isn't hijacked) */}
    <SpeakerSheet
      item={selectedItem}
      isReminderSaved={selectedItem ? savedSessionIds.has(selectedItem.id) : false}
      onToggleReminder={handleToggleReminder}
      onClose={() => setSelectedItem(null)}
    />
    </>
  );
};
