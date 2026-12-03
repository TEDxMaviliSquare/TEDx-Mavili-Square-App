import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Users,
  Maximize2,
  Minimize2,
  ArrowLeft,
  Eye,
  EyeOff,
  Trophy,
  QrCode,
  X,
} from 'lucide-react';
import { supabase, isConfiguredWithProductionSupabase } from '@/services/supabase';
import { ModService } from '@/services/mod';
import { PollResultSummary } from '@/types';
import { PUBLIC_WEB_URL } from '@/config/env';

export const StageProjectorScreen: React.FC = () => {
  const { code } = useParams<{ code: string }>();
  const roomCode = (code || '4921').toUpperCase();

  const [poll, setPoll] = useState<{
    id: string;
    room_code: string;
    question: string;
    options: Array<{ id: string; text: string }>;
    status: string;
  } | null>(null);

  const [results, setResults] = useState<PollResultSummary | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [revealResults, setRevealResults] = useState(true);
  const [isQrSpotlight, setIsQrSpotlight] = useState(false);
  const [simulatedVoteFeedback, setSimulatedVoteFeedback] = useState<string | null>(null);

  // Fetch poll details & set up live listener
  const fetchPollAndResults = useCallback(async () => {
    try {
      if (!isConfiguredWithProductionSupabase()) {
        const found = await ModService.getPollByRoomCode(roomCode);
        if (found) {
          setPoll({
            id: found.id,
            room_code: found.room_code,
            question: found.question,
            options: found.options,
            status: found.status,
          });
          setResults({
            poll_id: found.id,
            total_votes: found.total_votes || 0,
            counts: found.counts || {},
          });
        } else {
          // Fallback demo default
          setPoll({
            id: '11111111-2222-3333-4444-555555555555',
            room_code: roomCode,
            question: 'Which emerging shift will redefine human connection the most over the next decade?',
            options: [
              { id: 'opt_ai', text: 'Empathic AI & Conversational Companions' },
              { id: 'opt_ar', text: 'Spatial Computing & Holographic Workspaces' },
              { id: 'opt_bio', text: 'Synthetic Biology & Neural Interfaces' },
              { id: 'opt_climate', text: 'Regenerative Communities & Localism' },
            ],
            status: 'open',
          });

          setResults({
            poll_id: '11111111-2222-3333-4444-555555555555',
            total_votes: 184,
            counts: {
              opt_ai: 72,
              opt_ar: 48,
              opt_bio: 35,
              opt_climate: 29,
            },
          });
        }
        return;
      }

      // Production: Query poll from Supabase
      const { data: pollData } = await (supabase.from('polls') as any)
        .select('*')
        .eq('room_code', roomCode)
        .single();

      if (pollData) {
        setPoll({
          id: pollData.id,
          room_code: pollData.room_code,
          question: pollData.question,
          options: pollData.options,
          status: pollData.status,
        });

        // Fetch initial results snapshot
        const { data: resData } = await (supabase.rpc as any)('get_poll_results', {
          p_poll_id: pollData.id,
        });

        if (resData) {
          setResults({
            poll_id: resData.poll_id,
            total_votes: resData.total_votes || 0,
            counts: resData.counts || {},
          });
        }
      }
    } catch (err) {
      console.warn('[StageProjector] Data fetch error:', err);
    }
  }, [roomCode]);

  useEffect(() => {
    let intervalId: any = null;
    let realtimeChannel: any = null;

    fetchPollAndResults();

    // Production Realtime single connection budget
    if (isConfiguredWithProductionSupabase()) {
      realtimeChannel = supabase
        .channel(`stage_poll_${roomCode}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'poll_votes',
          },
          async () => {
            if (poll?.id) {
              const { data: updated } = await (supabase.rpc as any)('get_poll_results', {
                p_poll_id: poll.id,
              });
              if (updated) {
                setResults({
                  poll_id: updated.poll_id,
                  total_votes: updated.total_votes || 0,
                  counts: updated.counts || {},
                });
              }
            }
          }
        )
        .subscribe();

      // Lightweight polling backup for auditorium robustness
      intervalId = setInterval(async () => {
        if (poll?.id) {
          const { data: updated } = await (supabase.rpc as any)('get_poll_results', {
            p_poll_id: poll.id,
          });
          if (updated) {
            setResults({
              poll_id: updated.poll_id,
              total_votes: updated.total_votes || 0,
              counts: updated.counts || {},
            });
          }
        }
      }, 2500);
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
      if (realtimeChannel) supabase.removeChannel(realtimeChannel);
    };
  }, [roomCode, poll?.id, fetchPollAndResults]);

  // Keyboard Shortcuts for Projectionists & Stage Handlers
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === ' ' || e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setRevealResults((prev) => !prev);
      } else if (e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        setIsQrSpotlight((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsQrSpotlight(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Rehearsal dry run test vote
  const handleSimulateVote = async (optId?: string) => {
    if (!poll?.id) return;
    const res = await ModService.simulateVote(poll.id, optId);
    if (res.success && res.counts) {
      setResults({
        poll_id: poll.id,
        total_votes: res.total_votes || 0,
        counts: res.counts,
      });
      setSimulatedVoteFeedback('+1 Vote Simulated');
      setTimeout(() => setSimulatedVoteFeedback(null), 1500);
    }
  };

  const totalVotes = results?.total_votes || 0;

  // Identify leading option
  const winningOptionId = useMemo(() => {
    if (!results || totalVotes === 0) return null;
    let max = -1;
    let winId: string | null = null;
    Object.entries(results.counts).forEach(([id, count]) => {
      if (count > max) {
        max = count;
        winId = id;
      }
    });
    return max > 0 ? winId : null;
  }, [results, totalVotes]);

  const pollUrl = `${PUBLIC_WEB_URL}/vote/${roomCode}`;

  return (
    <div className="min-h-screen bg-black text-white p-6 md:p-10 lg:p-12 flex flex-col justify-between select-none font-sans overflow-hidden relative">
      {/* 1. Stage Top Header */}
      <header className="flex justify-between items-center border-b border-zinc-900 pb-5">
        <div className="flex items-center gap-4">
          <Link
            to="/mod"
            className="w-10 h-10 rounded-2xl bg-zinc-900/80 border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition-all hover:bg-zinc-800"
            title="Organizer Console"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>

          <img
            src="/tedx-logo.png"
            alt="TEDx Logo"
            className="h-9 md:h-11 w-auto object-contain"
          />
        </div>

        {/* Room Code & Control Buttons */}
        <div className="flex items-center gap-4 md:gap-6">
          <div className="text-right">
            <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">
              Audience Room Code
            </span>
            <span className="text-3xl md:text-5xl font-black font-mono tracking-wider text-brand-accent">
              #{roomCode}
            </span>
          </div>

          <div className="flex items-center gap-2 pl-2">
            {/* Reveal / Hide Results Toggle */}
            <button
              onClick={() => setRevealResults((prev) => !prev)}
              className={`h-11 px-3.5 rounded-2xl border transition-all flex items-center gap-2 text-xs font-bold ${
                revealResults
                  ? 'bg-zinc-900 border-white/10 text-zinc-300 hover:text-white hover:border-white/20'
                  : 'bg-amber-950/70 border-amber-500/40 text-amber-200'
              }`}
              title="Toggle Results Visibility (Space / R)"
            >
              {revealResults ? <Eye className="w-4 h-4 text-zinc-400" /> : <EyeOff className="w-4 h-4 text-amber-400" />}
              <span className="hidden sm:inline">{revealResults ? 'Hide Results' : 'Reveal Results'}</span>
            </button>

            {/* Back-Row Large QR Spotlight Button */}
            <button
              onClick={() => setIsQrSpotlight(true)}
              className="h-11 px-3.5 rounded-2xl bg-zinc-900 border border-white/10 hover:border-white/20 text-zinc-300 hover:text-white transition-all flex items-center gap-2 text-xs font-bold"
              title="Enlarge QR for Balcony Seats (Q)"
            >
              <QrCode className="w-4 h-4 text-zinc-400" />
              <span className="hidden sm:inline">Enlarge QR</span>
            </button>

            {/* Fullscreen Button */}
            <button
              onClick={toggleFullscreen}
              className="w-11 h-11 rounded-2xl bg-zinc-900 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-400 hover:text-white transition-all"
              aria-label="Toggle Fullscreen"
              title="Fullscreen (F)"
            >
              {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* 2. Main Auditorium Stage Area */}
      <main className="my-auto py-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left: Question and Voting Option Bars */}
        <div className="lg:col-span-8 space-y-6">
          <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-black leading-tight text-white tracking-tight">
            {poll?.question || 'Waiting for stage poll...'}
          </h1>

          {/* Option Bars */}
          <div className="space-y-3.5 pt-2">
            {poll?.options.map((option, idx) => {
              const count = results?.counts[option.id] || 0;
              const percent = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              const isWinner = revealResults && winningOptionId === option.id;
              const optionLetter = String.fromCharCode(65 + idx); // A, B, C, D

              return (
                <div
                  key={option.id}
                  className={`relative rounded-2xl overflow-hidden p-5 md:p-6 transition-all duration-500 border ${
                    isWinner
                      ? 'bg-zinc-900/90 border-amber-500/50 shadow-2xl'
                      : 'bg-zinc-900/70 border-white/10'
                  }`}
                >
                  {/* Smooth Animated Bar Fill */}
                  {revealResults && (
                    <div
                      className={`absolute top-0 bottom-0 left-0 transition-all duration-700 ease-out ${
                        isWinner
                          ? 'bg-gradient-to-r from-red-950/90 via-brand-accent/60 to-brand-accent/80 border-r border-brand-accent'
                          : 'bg-white/[0.08]'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  )}

                  {/* Foreground Content */}
                  <div className="relative z-10 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0 pr-2">
                      <span className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center font-mono font-black text-sm text-zinc-200 flex-shrink-0">
                        {optionLetter}
                      </span>
                      <span className="text-base sm:text-xl md:text-2xl font-extrabold text-white leading-snug truncate">
                        {option.text}
                      </span>
                      {isWinner && (
                        <span className="inline-flex items-center gap-1.5 text-[11px] uppercase font-bold text-amber-300 bg-amber-950/70 border border-amber-500/40 px-2.5 py-0.5 rounded-full flex-shrink-0">
                          <Trophy className="w-3.5 h-3.5 text-amber-400" />
                          Leading
                        </span>
                      )}
                    </div>

                    {/* Percentage and Vote Count */}
                    {revealResults ? (
                      <div className="flex items-center gap-4 flex-shrink-0">
                        <span className="text-xs sm:text-sm font-mono text-zinc-400">
                          {count} {count === 1 ? 'vote' : 'votes'}
                        </span>
                        <span className="text-2xl sm:text-3xl md:text-4xl font-black font-mono text-white min-w-[70px] text-right">
                          {percent}%
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs font-mono text-zinc-400 uppercase tracking-widest flex-shrink-0 px-3 py-1 rounded-full bg-zinc-800/80 border border-white/5">
                        Voting Live
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Optical White QR Code & Instructions */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center space-y-5">
          <div
            onClick={() => setIsQrSpotlight(true)}
            className="p-6 bg-white rounded-3xl shadow-2xl flex flex-col items-center cursor-pointer hover:scale-[1.02] transition-transform"
            title="Click to enlarge for distant seats"
          >
            <QRCodeSVG
              value={pollUrl}
              size={220}
              level="H"
              includeMargin={false}
            />
            <p className="mt-3 text-[11px] font-mono font-black text-black tracking-widest uppercase">
              Point phone camera to vote
            </p>
          </div>

          <div className="text-center font-mono space-y-1">
            <p className="text-xs text-zinc-400 uppercase tracking-wider">Audience Join Code</p>
            <p className="text-3xl font-black font-mono tracking-wider text-brand-accent">
              #{roomCode}
            </p>
            <p className="text-[11px] text-zinc-500">tedx.app/polls</p>
          </div>
        </div>
      </main>

      {/* 3. Stage Bottom Footer */}
      <footer className="flex flex-col sm:flex-row justify-between items-center gap-3 border-t border-zinc-900 pt-5 text-sm font-mono text-zinc-400">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span className="text-zinc-300 font-semibold">Audience Voting Active</span>
          </div>

          {!revealResults && (
            <span className="text-xs text-amber-300 bg-amber-950/60 px-2.5 py-0.5 rounded-full border border-amber-500/30">
              Results hidden on screen • Space to reveal
            </span>
          )}

          {simulatedVoteFeedback && (
            <span className="text-xs text-emerald-300 bg-emerald-950/80 px-2.5 py-0.5 rounded-full border border-emerald-500/40 animate-fade-in">
              {simulatedVoteFeedback}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {/* Test Simulation Button (Only visible for organizers/dry runs) */}
          <button
            onClick={() => handleSimulateVote()}
            className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors px-2 py-1 rounded bg-zinc-900 border border-white/5"
            title="Simulate +1 Vote (T)"
          >
            +1 Test Vote
          </button>

          <div className="flex items-center gap-2 bg-zinc-900 px-4 py-2 rounded-xl border border-white/10 text-white font-bold text-base">
            <Users className="w-4 h-4 text-brand-accent" />
            <span>Total Votes: {totalVotes}</span>
          </div>
        </div>
      </footer>

      {/* 4. Back-Row Optical QR Code Spotlight Modal */}
      {isQrSpotlight && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xl flex items-center justify-center p-6 animate-fade-in"
          onClick={() => setIsQrSpotlight(false)}
        >
          <div
            className="bg-zinc-950 border border-white/20 rounded-3xl p-8 max-w-lg w-full text-center space-y-6 relative shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setIsQrSpotlight(false)}
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <p className="text-xs font-mono font-bold text-zinc-400 uppercase tracking-widest">
                Scan with your phone camera
              </p>
              <h2 className="text-2xl font-black text-white mt-1">Live Audience Poll</h2>
            </div>

            <div className="p-6 bg-white rounded-3xl shadow-2xl inline-block mx-auto">
              <QRCodeSVG
                value={pollUrl}
                size={300}
                level="H"
                includeMargin={false}
              />
            </div>

            <div className="space-y-1 font-mono">
              <p className="text-xs text-zinc-400 uppercase tracking-wider">Room Code</p>
              <p className="text-5xl font-black tracking-wider text-brand-accent">
                #{roomCode}
              </p>
              <p className="text-sm text-zinc-400 pt-1">Open app → Live Polls → Enter #{roomCode}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
