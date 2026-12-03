import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  Hash,
  RotateCcw,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Poll, PollResultSummary } from '@/types';
import { PollService } from '@/services/polls';
import { NativeService } from '@/services/native';
import { useDelayedLoading } from '@/hooks/useDelayedLoading';
import { supabase } from '@/services/supabase';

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
      // ease-out quad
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

export const PollsScreen: React.FC = () => {
  const [activePoll, setActivePoll] = useState<Poll | null>(null);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [votedOptionId, setVotedOptionId] = useState<string | null>(null);
  const [resultsSnapshot, setResultsSnapshot] = useState<PollResultSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeError, setShakeError] = useState(false);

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
  const showLoading = useDelayedLoading(loading, 180);

  // Tab-gated Realtime subscription with REST fallback
  // Opens a Realtime channel only while viewing an active poll,
  // closes it on exit, and falls back to REST polling if the channel errors.
  useEffect(() => {
    if (!activePoll || !votedOptionId) return;

    let channel: any = null;
    let restInterval: ReturnType<typeof setInterval> | null = null;
    let realtimeActive = false;

    const fetchResults = async () => {
      const snapshot = await PollService.getPollResultsSnapshot(activePoll.id);
      if (snapshot) setResultsSnapshot(snapshot);
    };

    // Subscribe to Realtime channel for live updates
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
            // Fall back to REST polling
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
      setTimeout(() => {
        if (!realtimeActive && channel) {
          channel.unsubscribe();
          channel = null;
          restInterval = setInterval(fetchResults, 5000);
          fetchResults();
        }
      }, 5000);
    } catch {
      // Realtime failed, fall back to REST
      restInterval = setInterval(fetchResults, 5000);
      fetchResults();
    }

    return () => {
      if (channel) {
        channel.unsubscribe();
      }
      if (restInterval) {
        clearInterval(restInterval);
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

  // Explicit Join Room by 4-digit code (Attendees MUST enter code to participate)
  const handleJoinRoom = async (code: string) => {
    const cleanCode = code.trim().replace(/\D/g, '').slice(0, 4);
    if (cleanCode.length < 4) return;

    // Double-tap protection: 3000ms cooldown per room code
    if (isActionThrottled('join_room:' + cleanCode)) return;

    setErrorMessage(null);
    setLoading(true);
    NativeService.hapticFeedback('medium');
    markActionTaken('join_room:' + cleanCode);

    const poll = await PollService.getPollByRoomCode(cleanCode);
    setLoading(false);

    if (poll) {
      setActivePoll(poll);
      await checkVoteStatus(poll.id);
      setRoomCodeInput('');
      NativeService.hapticSuccess();
    } else {
      setErrorMessage(`Code #${cleanCode} not found. Please check the screen.`);
      // Trigger shake animation
      setShakeError(true);
      setTimeout(() => setShakeError(false), 400);
    }
  };

  // Exit current poll and return to code entry
  const handleExitPoll = () => {
    NativeService.hapticFeedback('light');
    setActivePoll(null);
    setVotedOptionId(null);
    setResultsSnapshot(null);
    setRoomCodeInput('');
    setErrorMessage(null);
  };

  // Cast Vote via Stateless Atomic HTTP POST
  const handleCastVote = async (optionId: string) => {
    if (!activePoll || votedOptionId || activePoll.status !== 'open') return;

    // Double-tap protection: 3000ms cooldown per poll+option
    if (isActionThrottled('vote:' + activePoll.id + ':' + optionId)) return;

    setLoading(true);
    setErrorMessage(null);
    NativeService.hapticFeedback('light'); // light press; NotificationType.Success on confirmed vote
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

  // Calculate vote percentage per option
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

  return (
    <div className="px-4 py-2 space-y-5 max-w-lg mx-auto pb-12">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-black text-white tracking-tight">Live Stage Questions</h1>
        <p className="text-xs text-zinc-400 mt-1">
          Enter the 4-digit code shown on the auditorium screen to participate.
        </p>
      </div>

      {/* =====================================================================
          VIEW MORPH: Code entry slides out left, question card slides in right
          ===================================================================== */}
      <AnimatePresence mode="wait">
        {!activePoll ? (
          /* =====================================================================
              VIEW 1: MANDATORY 4-DIGIT CODE ENTRY
              (Attendees MUST enter code to unlock the poll)
              ===================================================================== */
          <motion.div
            key="code-entry"
            initial={{ x: 0, opacity: 1 }}
            exit={{ x: -20, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="glass-card rounded-3xl p-6 space-y-4 text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center mx-auto text-zinc-300">
              <Hash className="w-6 h-6 text-brand-accent" />
            </div>

            <div>
              <h2 className="text-base font-bold text-white">Enter 4-Digit Stage Code</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Look at the main stage screen or workshop slide for the active code.
              </p>
            </div>

            <div className="max-w-xs mx-auto space-y-3">
              {/* Shake animation on invalid code */}
              <motion.input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                enterKeyHint="go"
                aria-label="4-digit stage code"
                maxLength={4}
                value={roomCodeInput}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, '').slice(0, 4);
                  setRoomCodeInput(val);
                  if (val.length < 4 && errorMessage) setErrorMessage(null);
                  if (val.length === 4) handleJoinRoom(val);
                }}
                onFocus={(e) => {
                  const el = e.currentTarget;
                  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
                }}
                placeholder="••••"
                className="w-full bg-zinc-900/90 border border-white/15 rounded-2xl py-3.5 text-center font-mono text-2xl font-black tracking-[0.3em] text-white placeholder-zinc-700 focus:outline-none focus:border-brand-accent shadow-inner"
                autoFocus
                animate={shakeError ? { x: [0, -8, 8, -6, 6, 0] } : { x: 0 }}
                transition={shakeError ? { duration: 0.32 } : {}}
              />

              <button
                onClick={() => handleJoinRoom(roomCodeInput)}
                disabled={roomCodeInput.length < 4 || loading}
                className="w-full h-12 rounded-2xl bg-brand-accent hover:bg-brand-accent-hover text-white font-bold text-sm shadow-md disabled:opacity-40 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
              >
                <span>{showLoading ? 'Connecting...' : 'Join Question'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <AnimatePresence>
              {errorMessage && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="p-3 rounded-xl bg-red-950/60 border border-red-500/30 text-xs text-red-200 flex items-center justify-center gap-2 max-w-xs mx-auto"
                >
                  <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
                  <span>{errorMessage}</span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        ) : (
          /* =====================================================================
              VIEW 2: UNLOCKED POLL QUESTION & VOTING INTERFACE
              ===================================================================== */
          <motion.div
            key="poll-question"
            initial={{ x: 20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 20, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="glass-hero rounded-3xl p-6 space-y-5"
          >
            {/* Poll Meta Header with Change Code Button */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-xs font-mono font-bold text-brand-accent">
                  ROOM #{activePoll.room_code}
                </span>
              </div>

              <button
                onClick={handleExitPoll}
                className="text-[11px] font-medium text-zinc-400 hover:text-white flex items-center gap-1 transition-colors px-2 py-1 rounded-lg hover:bg-white/5"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Enter another code</span>
              </button>
            </div>

            {/* Question */}
            <h2 className="text-lg md:text-xl font-extrabold text-white leading-snug">
              {activePoll.question}
            </h2>

            {/* Voting Options with animated fill bars and rolling counters */}
            <div className="space-y-3">
              {activePoll.options.map((option) => {
                const hasVoted = Boolean(votedOptionId);
                const isSelectedByMe = votedOptionId === option.id;
                const percent = optionPercentages[option.id] || 0;

                return (
                  <button
                    key={option.id}
                    disabled={hasVoted || activePoll.status !== 'open' || loading}
                    onClick={() => handleCastVote(option.id)}
                    className={`w-full text-left rounded-2xl p-4 relative overflow-hidden transition-all duration-300 border ${
                      isSelectedByMe
                        ? 'border-brand-accent bg-brand-accent/20'
                        : hasVoted
                        ? 'border-white/5 bg-zinc-900/60'
                        : 'border-white/10 bg-zinc-900/80 hover:border-brand-accent/50 active:scale-[0.99]'
                    }`}
                  >
                    {/* Animated Result Bar Fill */}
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

                    {/* Foreground Content */}
                    <div className="relative z-10 flex items-center justify-between gap-3">
                      <span className="text-sm font-semibold text-white leading-snug">
                        {option.text}
                      </span>

                      {/* Checkmark or Percentage */}
                      {hasVoted ? (
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {isSelectedByMe && (
                            <CheckCircle2 className="w-4 h-4 text-brand-accent" />
                          )}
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

            {/* Footer vote status */}
            <div className="flex items-center justify-between text-[11px] text-zinc-400 border-t border-white/10 pt-3 font-mono">
              <span>
                {votedOptionId ? '✓ Your vote is recorded' : 'Tap an option to submit'}
              </span>
              <span>Total Votes: {totalVotes}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reassuring Privacy Badge */}
      <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 text-center pt-1">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
        <span>Your response is anonymous and counted live.</span>
      </div>
    </div>
  );
};
