import React, { useEffect, useState, Suspense, useRef } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Navigate,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  Calendar,
  QrCode,
  PlayCircle,
  Vote,
  Info,
  ShieldAlert,
  Projector,
  Bell,
  X,
} from 'lucide-react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { NativeService } from '@/services/native';
import { BackStack } from '@/services/backStack';
import { PushService, ForegroundNotificationPayload } from '@/services/notifications';
import { registerNotificationTapListener } from '@/services/reminders';
import { ScheduleScreen } from '@/screens/ScheduleScreen';
import { TicketScreen } from '@/screens/TicketScreen';
import { ScheduleService } from '@/services/schedule';
import { FeaturedTalksScreen } from '@/screens/FeaturedTalksScreen';
import { PollsScreen } from '@/screens/PollsScreen';
import { InfoScreen } from '@/screens/InfoScreen';
import { ScreenErrorBoundary } from '@/components/ScreenErrorBoundary';

const ModScreen = React.lazy(() =>
  import('@/screens/ModScreen').then((m) => ({ default: m.ModScreen }))
);
const StageProjectorScreen = React.lazy(() =>
  import('@/screens/StageProjectorScreen').then((m) => ({ default: m.StageProjectorScreen }))
);
const VoteScreen = React.lazy(() =>
  import('@/screens/VoteScreen').then((m) => ({ default: m.VoteScreen }))
);

// Route crossfade transition
const routeVariants = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -2 },
};

// Animated route outlet
const AnimatedRoutes: React.FC = () => {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        variants={routeVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
      >
        <Routes location={location}>
          <Route path="/" element={<Navigate to="/schedule" replace />} />
          <Route path="/schedule" element={<ScheduleScreen />} />
          <Route path="/ticket" element={<TicketScreen />} />
          <Route
            path="/talks"
            element={
              <ScreenErrorBoundary screenName="Featured Talks">
                <FeaturedTalksScreen />
              </ScreenErrorBoundary>
            }
          />
          <Route path="/polls" element={<PollsScreen />} />
          <Route path="/info" element={<InfoScreen />} />
          <Route path="*" element={<Navigate to="/schedule" replace />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
};

// Attendee Mobile Layout with VisionOS Spatial Floating Glass Navigation Bar
const AttendeeLayout: React.FC = () => {
  const location = useLocation();

  const handleNavClick = () => {
    NativeService.hapticFeedback('light');
  };

  const navItems = [
    { to: '/schedule', label: 'Schedule', icon: Calendar, fillOnActive: true },
    { to: '/ticket', label: 'My Ticket', icon: QrCode, fillOnActive: false },
    { to: '/talks', label: 'Talks', icon: PlayCircle, fillOnActive: false },
    { to: '/polls', label: 'Polls', icon: Vote, fillOnActive: true },
    { to: '/info', label: 'Info', icon: Info, fillOnActive: true },
  ];

  return (
    <div className="flex flex-col h-screen min-h-screen bg-surface-ground">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-surface-ground/85 backdrop-blur-xl border-b border-white/[0.06] pt-safe px-4 pb-3 flex items-center justify-between">
        <div className="flex items-center">
          <img
            src="/tedx-logo.png"
            alt="TEDx Logo"
            className="h-8 md:h-9 w-auto object-contain"
          />
        </div>

        {/* Operational web route quick links on desktop preview */}
        {!NativeService.isNative() && (
          <div className="hidden sm:flex items-center gap-2 text-xs">
            <a
              href="/mod"
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1 rounded-xl glass-pill text-zinc-300 hover:text-white flex items-center gap-1.5"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
              <span>/mod</span>
            </a>
            <a
              href="/stage/4921"
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1 rounded-xl glass-pill text-zinc-300 hover:text-white flex items-center gap-1.5"
            >
              <Projector className="w-3.5 h-3.5 text-amber-400" />
              <span>/stage/4921</span>
            </a>
          </div>
        )}
      </header>

      {/* Main Content Area - Generous bottom padding to clear the floating capsule */}
      <main id="app-scroll" className="flex-1 pb-28 overflow-y-auto overscroll-y-none" style={{ minHeight: 0 }}>
        <AnimatedRoutes />
      </main>

      {/* =====================================================================
          VISIONOS SPATIAL FLOATING GLASS CAPSULE TAB BAR
          Shared layoutId ring glides between active tabs with spring physics
          ===================================================================== */}
      <div className="fixed bottom-3 left-4 right-4 z-40 max-w-md mx-auto bottom-dock">
        <LayoutGroup>
          <nav className="vision-nav-capsule rounded-full p-1.5 flex items-center justify-between">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname.startsWith(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={handleNavClick}
                  className="relative flex flex-col items-center justify-center flex-1 py-1.5 px-2 rounded-full select-none"
                >
                  {/* Shared layout animated active bubble ring */}
                  {isActive && (
                    <motion.div
                      layoutId="nav-active-ring"
                      className="absolute inset-0 rounded-full vision-active-bubble"
                      transition={{
                        type: 'spring',
                        stiffness: 450,
                        damping: 32,
                      }}
                    />
                  )}
                  <motion.div
                    className="relative flex items-center justify-center z-10"
                    whileTap={{ scale: 0.9 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                  >
                    <Icon
                      className={`w-5 h-5 transition-all duration-200 ${
                        isActive
                          ? 'text-brand-accent stroke-[2.3] [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.6))]'
                          : 'text-zinc-400 stroke-[1.8]'
                      }`}
                    />
                  </motion.div>
                  <span
                    className={`relative z-10 text-[10px] tracking-tight mt-0.5 transition-colors ${
                      isActive ? 'text-white font-bold [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]' : 'text-zinc-400 font-medium'
                    }`}
                  >
                    {item.label}
                  </span>
                </NavLink>
              );
            })}
          </nav>
        </LayoutGroup>
      </div>
    </div>
  );
};

// Route listener for lock-screen local notification deep links
const NotificationRouterBridge: React.FC = () => {
  const navigate = useNavigate();

  useEffect(() => {
    return registerNotificationTapListener((sessionId) => {
      navigate(`/schedule?sessionId=${encodeURIComponent(sessionId)}`);
    });
  }, [navigate]);

  return null;
};

export const App: React.FC = () => {
  const [foregroundAlert, setForegroundAlert] = useState<ForegroundNotificationPayload | null>(null);

  // App Lifecycle: Pause & Jittered Re-Sync
  // When backgrounded: pause active timers, close any open Supabase Realtime channels.
  // When foregrounded: if > 60s since last sync, wait a random jitter (0-6s) before
  // querying live_control so 400 attendees unlocking phones simultaneously after a talk
  // do not spike Supabase.
  const lastSyncRef = useRef<number>(Date.now());

  // Android back-gesture stack (@capacitor/app 'backButton'):
  // Close any open overlay first (LIFO); otherwise navigate history; otherwise exit.
  // NOTE: once a 'backButton' listener is attached, Capacitor stops auto-goBack,
  // so the fallback must be implemented here.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (BackStack.handle()) return; // an open Speaker Sheet / lightbox / etc. consumed it
      if (canGoBack) {
        window.history.back(); // react-router listens to popstate
        return;
      }
      CapacitorApp.exitApp().catch(() => {});
    });
    return () => {
      listenerPromise.then((handle) => handle.remove()).catch(() => {});
    };
  }, []);

  // App lifecycle: pause timers & channels on background, jittered re-sync on foreground.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listener = CapacitorApp.addListener('appStateChange', (state) => {
      if (state.isActive) {
        // App came to foreground: re-sync if > 60s since last sync, with jitter.
        const elapsed = Date.now() - lastSyncRef.current;
        if (elapsed > 60_000) {
          const jitter = Math.floor(Math.random() * 6000);
          setTimeout(() => {
            ScheduleService.refreshFromNetwork().catch(() => {});
            lastSyncRef.current = Date.now();
          }, jitter);
        }
      } else {
        // App backgrounded: pause active timers/channels (handled by individual
        // components via their own cleanup); mark last sync time so we know
        // when we last attempted a fetch.
        lastSyncRef.current = Date.now();
      }
    });

    return () => {
      listener.then((h) => h.remove()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    NativeService.initAppChrome();
    // `PushService.registerDevice` no-ops unless push is enabled + Firebase configured;
    // attach a catch so a JS-side rejection can't surface as an unhandled promise.
    // (Native Firebase crashes are prevented by not calling `register()`; see native.ts.)
    PushService.registerDevice().catch((e) => console.warn('[App] Push registration skipped:', e));

    const unsubscribe = PushService.onForegroundNotification((payload) => {
      setForegroundAlert(payload);
      setTimeout(() => {
        setForegroundAlert(null);
      }, 6000);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  return (
    <>
      <AnimatePresence>
        {foregroundAlert && (
          <motion.div
            initial={{ y: -16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -16, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            className="fixed top-4 left-4 right-4 z-50 max-w-md mx-auto glass-card rounded-2xl p-3.5 border border-white/20 shadow-2xl flex items-start gap-3"
          >
            <div className="w-8 h-8 rounded-xl bg-brand-accent/20 border border-brand-accent/40 flex items-center justify-center flex-shrink-0 mt-0.5">
              <Bell className="w-4 h-4 text-brand-accent" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white truncate">{foregroundAlert.title}</p>
              {foregroundAlert.body && (
                <p className="text-[11px] text-zinc-300 leading-snug mt-0.5">{foregroundAlert.body}</p>
              )}
            </div>
            <button
              onClick={() => setForegroundAlert(null)}
              className="text-zinc-400 hover:text-white p-1"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <BrowserRouter>
        <NotificationRouterBridge />
        <Suspense fallback={<div className="min-h-screen bg-surface-ground" />}>
          <Routes>
            <Route path="/mod" element={<ModScreen />} />
            <Route path="/stage/:code" element={<StageProjectorScreen />} />
            <Route path="/vote/:roomCode" element={<VoteScreen />} />
            <Route path="/*" element={<AttendeeLayout />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </>
  );
};

export default App;
