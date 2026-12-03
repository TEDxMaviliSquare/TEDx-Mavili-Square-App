import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Poll, PollResultSummary } from '@/types';
import { PollService } from '@/services/polls';
import { NativeService } from '@/services/native';
import { supabase } from '@/services/supabase';
import { APP_STORE_URL } from '@/config/env';
import { useDelayedLoading } from '@/hooks/useDelayedLoading';

/**
 * VoteScreen — standalone web poll voting page at /vote/:roomCode.
 *
 * Designed for attendees WITHOUT the native app: scan a QR code on the
 * auditorium screen → Safari/Chrome opens this page → vote → see results.
 *
 * Reuses PollService entirely (Supabase RPC + local double-vote prevention),
 * so web votes land in the same poll_votes table as native app votes.
 *
 * Rendered OUTSIDE AttendeeLayout (App.tsx) — no bottom tab dock, no native
 * chrome. Clean mobile-web shell only.
 */

// Animated counter that counts smoothly from previous value to target
const AnimatedPercent: React.FC<{ value: number }> = ({ value }) => {
  const [display, setDisplay] = useState(0);
  const prevValueRef = useRef(0);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    const from = prevValueRef.current;
    const to = value;
    prevValueRef.current = value;
    if (from === to) {
      setDisplay(to);
      return;
    }

    const start = performance.now();
    const duration = 550;
    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - (1 - progress) * (1 - progress);
      setDisplay(Math.round(from + (to - from) * eased));
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value]);

  return <>{display}%</>;
};

export const VoteScreen: React.FC = () => {
  const { roomCode } = useParams<{ roomCode: string }>();
  const navigate = useNavigate();
  const cleanRoomCode = (roomCode || '').trim().toUpperCase();

  const [activePoll, setActivePoll] = useState<Poll | null>(null);
  const [view, setView] = useState<'loading' | 'error' | 'poll' | null>(null);
  const [votedOptionId, setVotedOptionId] = useState<string | null>(null);
  const [resultsSnapshot, setResultsSnapshot] = useState<PollResultSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Double-tap protection: tracks last action time per action type
  const lastActionTimeRef = useRef<Map<string, number>>(new Map());

  const isActionThrottled = (actionId: string, cooldownMs = 3000): boolean => {
    const lastTime = lastActionTimeRef.current.get(actionId) || 0;
    return Date.now() - lastTime < cooldownMs;
  };

  const markActionTaken = (actionId: string): void => {
    lastActionTimeRef.current.set(actionId, Date.now());
  };

  // Delayed loading: only show "Connecting..." after 180ms to avoid flash on fast responses
  const showLoading = useDelayedLoading(view === 'loading', 180);

  // Tab-gated Realtime subscription with REST fallback.
  // Opens a Realtime channel only while viewing an active poll,
  // closes it on unmount / tab hidden, and falls back to REST polling if the
  // channel errors. Visibility-aware so browser voters stay inside Supabase
  // Free Tier connection limits.
  useEffect(() => {
    if (!activePoll || !votedOptionId) return;

    let channel: any = null;
    let restInterval: ReturnType<typeof setInterval> | null = null;
    let realtimeActive = false;
    let fallbackTimeout: ReturnType<typeof setTimeout> | null = null;

    const fetchResults = async () => {
      const snapshot = await PollService.getPollResultsSnapshot(activePoll.id);
      if (snapshot) setResultsSnapshot(snapshot);
    };

    const subscribe = () => {
      try {
        channel = supabase.channel(`stage-poll_${activePoll.id}`);
        channel
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'poll_votes',
              filter: `poll_id=eq.${activePoll.id}`,
            },
            async () => {
              const snapshot = await PollService.getPollResultsSnapshot(activePoll.id);
              if (snapshot) setResultsSnapshot(snapshot);
            }
          )
          .subscribe((status: any) => {
            if (status === 'SUBSCRIBED') {
              realtimeActive = true;
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              realtimeActive = false;
              if (channel) {
                channel.unsubscribe();
                channel = null;
              }
              restInterval = setInterval(fetchResults, 5000);
              fetchResults();
            }
          });

        // If Realtime doesn't subscribe within 5 seconds, fall back to REST
        fallbackTimeout = setTimeout(() => {
          if (!realtimeActive && channel) {
            channel.unsubscribe();
            channel = null;
            restInterval = setInterval(fetchResults, 5000);
            fetchResults();
          }
        }, 5000);
      } catch {
        restInterval = setInterval(fetchResults, 5000);
        fetchResults();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // Tab hidden / phone locked: tear down the channel to save connections
        if (channel) {
          channel.unsubscribe();
          channel = null;
        }
        if (restInterval) {
          clearInterval(restInterval);
          restInterval = null;
        }
        if (fallbackTimeout) {
          clearTimeout(fallbackTimeout);
          fallbackTimeout = null;
        }
        realtimeActive = false;
      } else if (
        document.visibilityState === 'visible' &&
        channel === null &&
        votedOptionId
      ) {
        // Tab re-visible: re-subscribe to keep results live
        subscribe();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    subscribe();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (channel) {
        channel.unsubscribe();
      }
      if (restInterval) {
        clearInterval(restInterval);
      }
      if (fallbackTimeout) {
        clearTimeout(fallbackTimeout);
      }
    };
  }, [activePoll, votedOptionId]);

  // Check if voter already voted in this specific poll
  const checkVoteStatus = async (pollId: string) => {
    const existing = await PollService.hasVotedInPoll(pollId);
    if (existing) {
      setVotedOptionId(existing);
      const snapshot = await PollService.getPollResultsSnapshot(pollId);
      if (snapshot) setResultsSnapshot(snapshot);
    } else {
      setVotedOptionId(null);
      setResultsSnapshot(null);
    }
  };

  // Load poll from URL room code on mount
  useEffect(() => {
    let cancelled = false;
    const loadPoll = async () => {
      if (!cleanRoomCode || cleanRoomCode.length < 4) {
        setView('error');
        setErrorMessage('Invalid room code.');
        return;
      }
      setView('loading');
      setErrorMessage(null);
      const poll = await PollService.getPollByRoomCode(cleanRoomCode);
      if (!cancelled) {
        if (poll) {
          setView('poll');
          setActivePoll(poll);
          await checkVoteStatus(poll.id);
        } else {
          setView('error');
          setErrorMessage(`Code #${cleanRoomCode} not found. Please check the screen.`);
        }
      }
    };
    loadPoll();
    return () => {
      cancelled = true;
    };
  }, [cleanRoomCode]);

  // Cast Vote via Stateless Atomic HTTP POST
  const handleCastVote = async (optionId: string) => {
    if (!activePoll || votedOptionId || activePoll.status !== 'open') return;

    if (isActionThrottled('vote:' + activePoll.id + ':' + optionId)) return;

    setLoading(true);
    setErrorMessage(null);
    NativeService.hapticFeedback('light');
    markActionTaken('vote:' + activePoll.id + ':' + optionId);

    const res = await PollService.submitVote(activePoll.id, optionId);
    setLoading(false);

    if (res.success && res.result) {
      setVotedOptionId(optionId);
      setResultsSnapshot(res.result);
    } else {
      setErrorMessage(res.error || 'Failed to submit vote.');
    }
  };

  // Exit current poll and return to invalid-code / landing state
  const handleExitPoll = () => {
    NativeService.hapticFeedback('light');
    setActivePoll(null);
    setVotedOptionId(null);
    setResultsSnapshot(null);
    setErrorMessage(null);
    setView(null);
    // Code is in the URL and can't be changed from here; return to the main app
    // so the attendee can enter a different code or browse the schedule.
    navigate('/schedule', { replace: true });
  };

  const totalVotes = resultsSnapshot?.total_votes || 0;
  const optionPercentages = useMemo(() => {
    if (!activePoll || !resultsSnapshot || totalVotes === 0) return {};
    const map: Record<string, number> = {};
    activePoll.options.forEach((opt) => {
      const count = resultsSnapshot.counts[opt.id] || 0;
      map[opt.id] = Math.round((count / totalVotes) * 100);
    });
    return map;
  }, [activePoll, resultsSnapshot, totalVotes]);

  const isClosed = activePoll?.status === 'closed';
  const alreadyVoted = Boolean(votedOptionId);

  return (
    <div className="min-h-screen bg-surface-ground text-theater-text-primary px-4 py-2 space-y-5 pb-16 max-w-lg mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <img
          src="/tedx-logo.png"
          alt="TEDx Logo"
          className="h-8 md:h-9 w-auto object-contain"
        />
        <span className="text-[10px] font-mono font-bold text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded-full border border-white/10 uppercase tracking-widest">
          ROOM #{cleanRoomCode}
        </span>
      </div>

      <AnimatePresence mode="wait">
        {view === 'loading' ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="glass-card rounded-3xl p-10 flex flex-col items-center justify-center text-center space-y-3"
          >
            <div className="w-8 h-8 rounded-full border-2 border-zinc-600 border-t-transparent animate-spin" />
            <p className="text-xs text-zinc-400">Connecting to poll…</p>
          </motion.div>
        ) : view === 'error' ? (
          <motion.div
            key="error"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="glass-card rounded-3xl p-8 text-center space-y-4"
          >
            <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
            <h2 className="text-base font-bold text-white">Invalid Room Code</h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Code #{cleanRoomCode} could not be found. Please check the auditorium screen and try again.
            </p>
            <button
              onClick={handleExitPoll}
              className="w-full py-3 rounded-2xl bg-brand-accent hover:bg-brand-accent-hover text-white font-bold text-xs shadow-md transition-all active:scale-[0.98]"
            >
              <ArrowRight className="w-4 h-4" />
              Try another code
            </button>
          </motion.div>
        ) : view === 'poll' && activePoll ? (
          <motion.div
            key="poll-question"
            initial={{ x: 20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 20, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="glass-hero rounded-3xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-xs font-mono font-bold text-brand-accent">
                  {activePoll.room_code}
                </span>
              </div>
              {isClosed && (
                <span className="text-[10px] font-bold text-amber-400 bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-500/30">
                  Voting Closed
                </span>
              )}
            </div>

            <h2 className="text-lg md:text-xl font-extrabold text-white leading-snug">
              {activePoll.question}
            </h2>

            {errorMessage && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
                <span>{errorMessage}</span>
              </div>
            )}

            {isClosed ? (
              <div className="text-center py-4">
                <p className="text-xs text-zinc-400 font-mono">Voting has ended for this room.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {activePoll.options.map((option) => {
                  const hasVoted = alreadyVoted;
                  const isSelectedByMe = votedOptionId === option.id;
                  const percent = optionPercentages[option.id] || 0;

                  return (
                    <button
                      key={option.id}
                      disabled={hasVoted || isClosed || loading || showLoading}
                      onClick={() => handleCastVote(option.id)}
                      className={`w-full text-left rounded-2xl p-4 relative overflow-hidden transition-all duration-300 border ${
                        isSelectedByMe
                          ? 'border-brand-accent bg-brand-accent/20'
                          : hasVoted
                          ? 'border-white/5 bg-zinc-900/60'
                          : 'border-white/10 bg-zinc-900/80 hover:border-brand-accent/50 active:scale-[0.99]'
                      }`}
                    >
                      {hasVoted && (
                        <motion.div
                          className={`absolute top-0 bottom-0 left-0 ${
                            isSelectedByMe ? 'bg-brand-accent/20' : 'bg-white/[0.08]'
                          }`}
                          initial={{ width: '0%' }}
                          animate={{ width: `${percent}%` }}
                          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                        />
                      )}
                      <div className="relative z-10 flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-white leading-snug truncate">
                          {option.text}
                        </span>
                        {hasVoted ? (
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {isSelectedByMe && <CheckCircle2 className="w-4 h-4 text-brand-accent" />}
                            <span className="font-mono text-xs font-bold text-zinc-300">
                              <AnimatedPercent value={percent} />
                            </span>
                          </div>
                        ) : (
                          <div className="w-5 h-5 rounded-full border border-white/20 flex-shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Footer vote status */}
            <div className="flex items-center justify-between text-[11px] text-zinc-400 border-t border-white/10 pt-3 font-mono">
              <span>
                {alreadyVoted ? '✓ Your vote is recorded' : 'Tap an option to submit'}
              </span>
              <span>Total Votes: {totalVotes}</span>
            </div>

            {/* Results snapshot shown after voting */}
            {alreadyVoted && resultsSnapshot && (
              <div className="mt-3 space-y-2">
                <h3 className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                  Live Results
                </h3>
                <div className="space-y-1.5">
                  {activePoll.options.map((opt) => {
                    const count = resultsSnapshot.counts[opt.id] || 0;
                    const percent = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                    return (
                      <div key={opt.id} className="space-y-1">
                        <div className="flex justify-between text-xs text-zinc-300">
                          <span className="truncate pr-2 font-mono text-zinc-400 mr-1.5">{opt.text}</span>
                          <span className="font-mono text-zinc-400 flex-shrink-0">
                            {count} ({percent}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden border border-white/5">
                          <div
                            className="h-full bg-brand-accent transition-all duration-500 rounded-full"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Reassuring Privacy Badge */}
      <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 text-center pt-2">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
        <span>Your response is anonymous and counted live.</span>
      </div>

      {/* Get the app CTA */}
      <div className="pt-4 border-t border-white/10">
        <p className="text-[10px] text-zinc-500 text-center font-mono uppercase tracking-wider mb-2">
          Want the full schedule &amp; offline ticket wallet?
        </p>
        {APP_STORE_URL !== '#' && (
          <a
            href={APP_STORE_URL}
            target="_blank"
            rel="noreferrer"
            className="block text-center w-full py-2.5 rounded-2xl bg-brand-accent hover:bg-brand-accent-hover text-white text-xs font-bold shadow-md transition-all active:scale-[0.98]"
          >
            Download the TEDx App
          </a>
        )}
        <p className="text-[9px] text-zinc-500 text-center mt-1 font-mono">
          Or scan the stage QR code directly with your camera.
        </p>
      </div>
    </div>
  );
};
