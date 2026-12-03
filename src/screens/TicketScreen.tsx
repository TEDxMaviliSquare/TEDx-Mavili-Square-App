import React, { useEffect, useState, useRef, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Mail,
  KeyRound,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useTransform,
  PanInfo,
} from 'framer-motion';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { Ticket } from '@/types';
import { TicketService, resolveTicketView } from '@/services/tickets';
import { NativeService } from '@/services/native';

const SCHEDULE_STORAGE_KEY = 'tedx_cached_schedule';
const LIVE_CONTROL_STORAGE_KEY = 'tedx_cached_live_control';
const TICKETS_CACHE_KEY = 'tedx_cached_tickets';
const USER_EMAIL_CACHE_KEY = 'tedx_cached_user_email';
const TICKETS_LIVE_CACHE_KEY = 'tedx_tickets_live_remote';

export const TicketScreen: React.FC = () => {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [emailInput, setEmailInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeUserEmail, setActiveUserEmail] = useState<string | null>(null);
  const [showSheen, setShowSheen] = useState(false);
  const [demoMode, setDemoMode] = useState(true);
  const [remoteTicketsLive, setRemoteTicketsLive] = useState<'off_season' | 'live' | 'sold_out' | undefined>(undefined);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [tapCount, setTapCount] = useState(0);
  const [diagnosticsVisible, setDiagnosticsVisible] = useState(false);
  const dragX = useMotionValue(0);
  const sheenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Tilt rotation linked to drag distance
  const cardRotate = useTransform(dragX, [-200, 0, 200], [-5, 0, 5]);

  // Initialize: load cached tickets & email, check demo mode + remote tickets_live.
  // Bootstrapping gate prevents a flash of pre-sale/login before saved-pass-first resolves.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [cached, cachedEmail, demo, ticketsLive] = await Promise.all([
          TicketService.getCachedTickets(),
          TicketService.getCachedEmail(),
          TicketService.isDemoMode(),
          TicketService.getTicketsLive(),
        ]);
        if (!active) return;
        if (cached && cached.length > 0) {
          setTickets(cached);
          setActiveUserEmail(cachedEmail || cached[0].attendee_email);
          setCurrentIndex(0);
        }
        setDemoMode(demo);
        setRemoteTicketsLive(ticketsLive); // remote `tickets_live`, cached for offline
      } finally {
        if (active) setBootstrapping(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // When tickets are visible: boost brightness to 100% AND keep screen awake so the
  // phone doesn't dim/lock right as a volunteer aims the barcode scanner; restore on exit.
  useEffect(() => {
    if (tickets.length > 0) {
      NativeService.boostBrightnessForTicket();
      if (NativeService.isNative()) {
        KeepAwake.keepAwake().catch(() => {});
      }
      return () => {
        NativeService.restoreBrightnessAfterTicket();
        if (NativeService.isNative()) {
          KeepAwake.allowSleep().catch(() => {});
        }
      };
    }
  }, [tickets.length]);

  // Trigger diagonal sheen on card entrance
  const triggerSheen = useCallback(() => {
    setShowSheen(true);
    if (sheenTimerRef.current) clearTimeout(sheenTimerRef.current);
    sheenTimerRef.current = setTimeout(() => setShowSheen(false), 700);
  }, []);

  // Handle Send OTP
  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMessage(null);
    setLoading(true);
    NativeService.hapticFeedback('medium');

    // First try to find tickets by email via RPC (no OTP needed)
    const tickets = await TicketService.getTicketByEmail(emailInput);
    setLoading(false);

    if (tickets.length > 0) {
      setErrorMessage(null);
      setTickets(tickets);
      setActiveUserEmail(emailInput.trim().toLowerCase());
      setCurrentIndex(0);
      NativeService.hapticSuccess();
      triggerSheen();
    } else {
      // No tickets found via RPC; fall back to OTP flow
      const res = await TicketService.sendEmailOtp(emailInput);
      if (res.success) {
        setOtpSent(true);
        NativeService.hapticSuccess();
      } else {
        setErrorMessage(res.error || 'Failed to send OTP code.');
      }
    }
  };

  // Handle Verify OTP
  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMessage(null);
    setLoading(true);
    NativeService.hapticFeedback('medium');

    const res = await TicketService.verifyEmailOtp(emailInput, otpInput);
    setLoading(false);

    if (res.success && res.tickets.length > 0) {
      setErrorMessage(null);
      setTickets(res.tickets);
      setActiveUserEmail(emailInput.trim().toLowerCase());
      setCurrentIndex(0);
      NativeService.hapticSuccess();
      triggerSheen();
    } else {
      setErrorMessage(res.error || 'Invalid OTP code or no ticket found for this email.');
    }
  };

  // Quick One-Tap Reviewer Access for Apple Reviewers & QA
  const handleOneTapReviewerAccess = async () => {
    NativeService.hapticFeedback('medium');
    setLoading(true);
    setErrorMessage(null); // clear any prior error
    setEmailInput('reviewer@tedx-review.test');
    setOtpInput('123456');

    const res = await TicketService.verifyEmailOtp('reviewer@tedx-review.test', '123456');
    setLoading(false);

    if (res.success && res.tickets.length > 0) {
      setTickets(res.tickets);
      setActiveUserEmail('reviewer@tedx-review.test');
      setCurrentIndex(0);
      NativeService.hapticSuccess();
      triggerSheen();
    }
  };

  // Sign out
  const handleSignOut = async () => {
    NativeService.hapticFeedback('light');
    await TicketService.signOut();
    setTickets([]);
    setActiveUserEmail(null);
    setOtpSent(false);
    setOtpInput('');
    setEmailInput('');
    setCurrentIndex(0); // reset carousel
    setErrorMessage(null); // clear any prior error
  };

  // Ticket Carousel Navigation
  const goToTicket = useCallback(
    (idx: number) => {
      NativeService.hapticFeedback('light');
      setCurrentIndex(idx);
    },
    []
  );

  const handlePrevTicket = () => goToTicket(currentIndex > 0 ? currentIndex - 1 : tickets.length - 1);
  const handleNextTicket = () => goToTicket(currentIndex < tickets.length - 1 ? currentIndex + 1 : 0);

  // Drag-based carousel snap
  const handleDragEnd = useCallback(
    (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      if (info.offset.x < -50 || info.velocity.x < -300) {
        handleNextTicket();
      } else if (info.offset.x > 50 || info.velocity.x > 300) {
        handlePrevTicket();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentIndex, tickets.length]
  );

  const currentTicket = tickets[currentIndex] ?? tickets[0];

  // Ticket-sale mode. SAVED PASS FIRST: `hasCachedPass` (tickets.length > 0) always
  // returns 'wallet'; otherwise remote `tickets_live` (cached) overrides build-time
  // `VITE_TICKETS_LIVE==='true'`, defaulting to pre-sale. For now pre-sales are on.
  const view = resolveTicketView(tickets.length > 0, remoteTicketsLive);

  // Wait for saved-pass-first + remote `tickets_live` to resolve before choosing a view.
  if (bootstrapping) {
    return <div className="min-h-[75vh] flex items-center justify-center"><div className="w-6 h-6 rounded-full border-2 border-brand-accent border-t-transparent animate-spin" /></div>;
  }

  // =========================================================================
  // Pre-Sale view (tickets not live + no saved pass). Cached passes bypass this.
  // =========================================================================
  if (view === 'presale') {
    return (
      <div className="px-4 py-8 max-w-sm mx-auto flex flex-col items-center justify-center min-h-[75vh] text-center">
        <div className="w-16 h-16 rounded-3xl bg-brand-accent/15 border border-brand-accent/30 flex items-center justify-center mb-6 shadow-glow">
          <Sparkles className="w-8 h-8 text-brand-accent" />
        </div>
        <h1 className="text-2xl font-black text-white text-center tracking-tight">Pre-Sales Are On</h1>
        <p className="text-xs text-zinc-400 text-center mt-2 mb-6 leading-relaxed">
          Ticket sales aren&apos;t live yet. Once box office opens, enter your Eventora email here to unlock your QR pass. Already have a saved pass? You&apos;ll stay signed in.
        </p>

        {/* Static reviewer bypass always available in pre-sale (reviewer@tedx-review.test + 123456).
            verifyEmailOtp enforces isReviewerEmail && token==='123456'; not hidden by demo_mode. */}
        <div className="mt-2 pt-6 border-t border-white/10 w-full">
          <button
            type="button"
            onClick={handleOneTapReviewerAccess}
            className="glass-pill text-[11px] font-semibold text-zinc-300 hover:text-white px-4 py-2 rounded-full inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Apple Store Reviewer Demo Login
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // View 1: Attendee Login / OTP Entry (tickets live + no saved pass)
  // =========================================================================
  if (view === 'login') {
    return (
      <div className="px-4 py-8 max-w-sm mx-auto flex flex-col items-center justify-center min-h-[75vh]">
        {/* Top Icon Badge */}
        <div className="w-16 h-16 rounded-3xl bg-brand-accent/15 border border-brand-accent/30 flex items-center justify-center mb-6 shadow-glow">
          <KeyRound className="w-8 h-8 text-brand-accent" />
        </div>

        <h1 className="text-2xl font-black text-white text-center tracking-tight">
          Access Your Ticket
        </h1>
        <p className="text-xs text-zinc-400 text-center mt-2 mb-6 leading-relaxed">
          Enter the email you used to purchase tickets on Eventora. We'll send an instant 6-digit access code.
        </p>

        <AnimatePresence>
          {errorMessage && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="w-full mb-4 p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-200 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-400" />
              <span>{errorMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {!otpSent ? (
          <form onSubmit={handleSendOtp} className="w-full space-y-3">
            <div className="relative">
              <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-zinc-500" />
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="your.email@example.com"
                className="w-full bg-zinc-900/80 border border-white/10 rounded-2xl py-3 pl-10 pr-4 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent transition-all"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !emailInput}
              className="w-full py-3 px-4 rounded-2xl bg-brand-accent hover:bg-brand-accent-hover text-white font-bold text-sm shadow-[0_0_20px_rgba(235,0,40,0.4)] disabled:opacity-50 transition-all active:scale-[0.98]"
            >
              {loading ? 'Sending Code...' : 'Send 6-Digit Code'}
            </button>
          </form>
        ) : (
          <motion.form
            onSubmit={handleVerifyOtp}
            className="w-full space-y-3"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14 }}
          >
            <div className="text-center mb-2">
              <span className="text-xs text-zinc-400">Code sent to: </span>
              <span className="text-xs font-semibold text-white">{emailInput}</span>
            </div>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              enterKeyHint="done"
              aria-label="6-digit access code"
              autoFocus
              required
              maxLength={6}
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onFocus={(e) => {
                const el = e.currentTarget;
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
              }}
              placeholder="123456"
              className="w-full bg-zinc-900/80 border border-white/10 rounded-2xl py-3 text-center text-xl font-mono tracking-widest text-white placeholder-zinc-600 focus:outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent transition-all"
            />
            <button
              type="submit"
              disabled={loading || otpInput.length < 6}
              className="w-full py-3 px-4 rounded-2xl bg-brand-accent hover:bg-brand-accent-hover text-white font-bold text-sm shadow-[0_0_20px_rgba(235,0,40,0.4)] disabled:opacity-50 transition-all active:scale-[0.98]"
            >
              {loading ? 'Verifying...' : 'Unlock My Ticket'}
            </button>
            <button
              type="button"
              onClick={() => setOtpSent(false)}
              className="w-full text-center text-xs text-zinc-400 hover:text-white pt-2"
            >
              Use a different email
            </button>
          </motion.form>
        )}

        {/* Apple App Store Guideline 4.2 One-Tap Demo Access - Hidden when demo_mode is off */}
        {demoMode && (
          <div className="mt-8 pt-6 border-t border-white/10 w-full text-center">
            <button
              type="button"
              onClick={handleOneTapReviewerAccess}
              className="glass-pill text-[11px] font-semibold text-zinc-300 hover:text-white px-4 py-2 rounded-full inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Apple Store Reviewer Demo Login
            </button>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // View 2: High-Contrast Offline Eventora QR Scanner Card
  // =========================================================================
  return (
    <>
      <div className="px-4 py-4 flex flex-col items-center justify-between min-h-[80vh] max-w-sm mx-auto">
      {/* Ticket Pagination Header if multiple tickets */}
      {tickets.length > 1 ? (
        <div className="flex items-center justify-between w-full mb-3 px-2">
          <button
            onClick={handlePrevTicket}
            className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-zinc-300 hover:text-white"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-center">
            <span className="text-xs font-bold text-white tracking-wide">
              Ticket {currentIndex + 1} of {tickets.length}
            </span>
          </div>
          <button
            onClick={handleNextTicket}
            className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-zinc-300 hover:text-white"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="h-2" />
      )}

      {/* =====================================================================
          HIGH-CONTRAST PURE WHITE SCANNER CONTAINER
          Draggable card with spring scale entrance + diagonal sheen + tilt
          ===================================================================== */}
      <AnimatePresence mode="wait">
        <motion.div
          key={currentTicket.id}
          className="scanner-card rounded-3xl p-6 w-full flex flex-col items-center select-none relative overflow-hidden"
          style={{ rotate: cardRotate, x: dragX }}
          drag={tickets.length > 1 ? 'x' : false}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.15}
          onDragEnd={handleDragEnd}
          initial={{ scale: 0.94, y: 16, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          exit={{ scale: 0.94, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
        >
          {/* Diagonal light sheen overlay */}
          {showSheen && (
            <motion.div
              className="absolute inset-0 z-20 pointer-events-none"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.5, 0] }}
              transition={{ duration: 0.7, ease: 'easeInOut' }}
            >
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(135deg, transparent 30%, rgba(255,255,255,0.35) 50%, transparent 70%)',
                  animation: 'sheen-slide 0.7s ease-in-out forwards',
                }}
              />
            </motion.div>
          )}

          {/* Ticket Header */}
          <div className="w-full flex items-center justify-between border-b border-zinc-200 pb-3 mb-4">
            <span className="text-[11px] font-black uppercase tracking-wider text-red-600">
              TEDx Pass
            </span>
            <span className="text-[11px] font-bold uppercase tracking-wider bg-zinc-100 text-zinc-800 px-2.5 py-0.5 rounded-full">
              {currentTicket.ticket_type}
            </span>
          </div>

          {/* QR Code Container (Pure white background for instant scanner lock) */}
          <div className="p-3 bg-white rounded-2xl border border-zinc-200 shadow-sm">
            <QRCodeSVG
              value={currentTicket.qr_payload}
              size={200}
              level="H"
              includeMargin={false}
            />
          </div>

          {/* Attendee Name & Seat info */}
          <div className="mt-4 text-center">
            <h2 className="text-lg font-black text-black leading-tight">
              {currentTicket.attendee_name}
            </h2>
            {currentTicket.seat_info ? (
              <p className="text-xs font-mono font-bold text-zinc-600 mt-1">
                {currentTicket.seat_info}
              </p>
            ) : (
              <p className="text-xs font-medium text-zinc-500 mt-0.5">
                Open Seating / General Access
              </p>
            )}
          </div>

          {/* Footer verification tag */}
          <div className="mt-4 pt-3 border-t border-zinc-200 w-full flex items-center justify-center gap-1.5 text-[10px] text-zinc-500 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>OFFICIAL ADMISSION PASS</span>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Ticket Stack Pagination Dots */}
      {tickets.length > 1 && (
        <div className="flex items-center gap-1.5 my-3">
          {tickets.map((_, idx) => (
            <button
              key={idx}
              onClick={() => goToTicket(idx)}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                idx === currentIndex ? 'w-6 bg-brand-accent' : 'w-1.5 bg-zinc-600'
              }`}
              aria-label={`Go to ticket ${idx + 1}`}
            />
          ))}
        </div>
      )}

      {/* Helper & Sign Out Controls */}
      <div className="w-full text-center space-y-3 mt-4">
        <p className="text-[11px] text-zinc-400 max-w-xs mx-auto leading-relaxed">
          Please present this pass at the entrance. Your original confirmation email is also valid for check-in.
        </p>

        <div className="flex items-center justify-center gap-4 pt-2">
          <span
            className="text-[11px] text-zinc-400 truncate max-w-[180px] cursor-pointer select-none"
            onClick={() => {
              setTapCount((prev) => prev + 1);
              if (tapCount >= 4) {
                setDiagnosticsVisible(true);
                setTapCount(0);
              }
            }}
          >
            {activeUserEmail}
          </span>
          <button
            onClick={handleSignOut}
            className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-red-400 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
    {diagnosticsVisible && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl">
        <div className="w-full max-w-md p-6 rounded-3xl bg-zinc-950 border border-white/20 text-white">
          <h2 className="text-lg font-bold mb-4">Ticket Diagnostics</h2>
   
          <div className="space-y-3 mb-4">
            <div className="flex items-center justify-between py-1">
              <span className="text-xs text-zinc-400">Tickets cached</span>
              <span className="text-xs font-mono text-zinc-200">{tickets.length}</span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-xs text-zinc-400">Current ticket</span>
              <span className="text-xs font-mono text-zinc-200">
                {currentIndex + 1} of {tickets.length}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-xs text-zinc-400">Remote live mode</span>
              <span className="text-xs font-mono text-zinc-200">{remoteTicketsLive ?? 'unknown'}</span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-xs text-zinc-400">Demo mode</span>
              <span className="text-xs font-mono text-zinc-200">{demoMode ? 'on' : 'off'}</span>
            </div>
          </div>
  
          <div className="space-y-3">
            <div className="flex items-center justify-between py-1">
              <span className="text-xs text-zinc-400">Online status</span>
              <span className={`text-xs font-mono ${navigator.onLine ? 'text-emerald-400' : 'text-red-400'}`}>
                {navigator.onLine ? 'Online' : 'Offline'}
              </span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span className="text-xs text-zinc-400">Push notifications</span>
              <span className="text-xs font-mono text-zinc-200">Not configured</span>
            </div>
          </div>
  
          <div className="flex justify-end pt-4">
            <button
              onClick={() => {
                setDiagnosticsVisible(false);
                NativeService.storage.remove(SCHEDULE_STORAGE_KEY);
                NativeService.storage.remove(LIVE_CONTROL_STORAGE_KEY);
                NativeService.storage.remove(TICKETS_CACHE_KEY);
                NativeService.storage.remove(USER_EMAIL_CACHE_KEY);
                NativeService.storage.remove(TICKETS_LIVE_CACHE_KEY);
                setActiveUserEmail(null);
                setCurrentIndex(0);
                window.location.reload();
              }}
              className="text-xs text-brand-accent hover:text-white underline"
            >
              Reset Cache & Force Resync
            </button>
          </div>
        </div>
        </div>
      )}
    </>
  );
};
