import React, { useCallback, useEffect, useState } from 'react';
import { X, ExternalLink, Clock, MapPin, Bell, BellRing, Share2, Check, Linkedin, Instagram, Globe } from 'lucide-react';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useTransform,
  PanInfo,
} from 'framer-motion';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { ScheduleItem } from '@/types';
import { NativeService } from '@/services/native';
import { BackStack } from '@/services/backStack';

interface SpeakerSheetProps {
  item: ScheduleItem | null;
  isReminderSaved?: boolean;
  onToggleReminder?: (item: ScheduleItem) => void;
  onClose: () => void;
}

/** Ensure a usable absolute URL (prepend https:// when scheme is missing). */
function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^mailto:|^tel:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const SpeakerSheet: React.FC<SpeakerSheetProps> = ({
  item,
  isReminderSaved = false,
  onToggleReminder,
  onClose,
}) => {
  const dragY = useMotionValue(0);
  const backdropOpacity = useTransform(dragY, [0, 220], [0.8, 0]);
  const [copiedShare, setCopiedShare] = useState(false);

  // Android back-gesture: close an open Speaker Sheet before anything else.
  useEffect(() => {
    if (!item) return;
    const unregister = BackStack.register(() => {
      NativeService.hapticFeedback('light');
      onClose();
      return true;
    });
    return unregister;
  }, [item, onClose]);

  // Social pills open in the system/in-app browser so attendees return to the app.
  const openExternal = useCallback(async (url: string) => {
    NativeService.hapticFeedback('light');
    const target = normalizeUrl(url);
    if (!target) return;
    if (Capacitor.isNativePlatform()) {
      try {
        await Browser.open({ url: target });
        return;
      } catch (e) {
        console.warn('[SpeakerSheet] Browser.open failed, falling back:', e);
      }
    }
    if (typeof window !== 'undefined') {
      window.open(target, '_blank', 'noopener,noreferrer');
    }
  }, []);

  const handleDragEnd = useCallback(
    (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      if (info.offset.y > 110 || info.velocity.y > 500) {
        NativeService.hapticFeedback('light');
        onClose();
      }
    },
    [onClose]
  );

  const handleLinkClick = () => {
    NativeService.hapticFeedback('light');
  };

  const handleShareSession = async () => {
    if (!item) return;
    NativeService.hapticFeedback('light');

    const text = item.speaker_name
      ? `Watching ${item.speaker_name} — "${item.title}" live at #TEDxMaviliSquare`
      : `Checking out "${item.title}" live at #TEDxMaviliSquare`;

    const result = await NativeService.shareContent({
      title: item.title,
      text,
      url: typeof window !== 'undefined' ? window.location.origin : undefined,
    });

    if (result === 'copied') {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  const socialLinks: Array<{ key: string; label: string; url: string; icon: React.ReactNode }> = [];
  if (item) {
    if (item.linkedin_url) socialLinks.push({ key: 'linkedin', label: 'LinkedIn', url: item.linkedin_url, icon: <Linkedin className="w-3.5 h-3.5" /> });
    if (item.instagram_url) socialLinks.push({ key: 'instagram', label: 'Instagram', url: item.instagram_url, icon: <Instagram className="w-3.5 h-3.5" /> });
    if (item.website_url) socialLinks.push({ key: 'website', label: 'Website', url: item.website_url, icon: <Globe className="w-3.5 h-3.5" /> });
  }

  return (
    <AnimatePresence>
      {item && (
        <div data-no-ptr className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          {/* Animated backdrop with drag-linked opacity */}
          <motion.div
            className="absolute inset-0 bg-black backdrop-blur-md"
            style={{ opacity: backdropOpacity }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.8 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => {
              NativeService.hapticFeedback('light');
              onClose();
            }}
          />

          {/* Draggable sheet */}
          <motion.div
            className="w-full max-w-lg glass-modal rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto relative z-10"
            style={{ y: dragY }}
            drag="y"
            dragConstraints={{ top: 0 }}
            dragElastic={0.3}
            onDragEnd={handleDragEnd}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag handle for mobile */}
            <div className="w-12 h-1.5 bg-zinc-700/60 rounded-full mx-auto mb-3 sm:hidden cursor-grab active:cursor-grabbing" />

            {/* Floating Close Button */}
            <button
              onClick={() => {
                NativeService.hapticFeedback('light');
                onClose();
              }}
              className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 border border-white/10 flex items-center justify-center text-zinc-300 hover:text-white backdrop-blur-md transition-colors shadow-lg"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>

            {/* ===================================================================
                LARGE SPEAKER HERO PHOTO
                =================================================================== */}
            {item.photo_url ? (
              <div className="relative w-full h-72 sm:h-80 rounded-2xl overflow-hidden border border-white/10 shadow-2xl mb-5 flex-shrink-0 bg-zinc-900">
                <img
                  src={item.photo_url}
                  alt={item.speaker_name || item.title}
                  className="w-full h-full object-cover object-top"
                  loading="lazy"
                  decoding="async"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />

                {/* Bottom Photo Overlay with Speaker Name & Tagline */}
                <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-3">
                  <div className="min-w-0 pr-2">
                    {item.speaker_name && (
                      <h3 className="text-xl sm:text-2xl font-black text-white leading-tight drop-shadow-md truncate">
                        {item.speaker_name}
                      </h3>
                    )}
                    {item.speaker_tagline && (
                      <p className="text-xs sm:text-sm text-zinc-300 font-medium drop-shadow-sm mt-0.5 line-clamp-2">
                        {item.speaker_tagline}
                      </p>
                    )}
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-brand-accent bg-black/70 backdrop-blur-md border border-brand-accent/30 px-3 py-1 rounded-full shadow-sm flex-shrink-0">
                    {item.type}
                  </span>
                </div>
              </div>
            ) : (
              /* Header when no photo is provided */
              <div className="mb-4 pr-10">
                <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-brand-accent bg-brand-accent-subtle px-3 py-0.5 rounded-full mb-2">
                  {item.type}
                </span>
                {item.speaker_name && (
                  <p className="text-base font-bold text-zinc-200 mt-1">{item.speaker_name}</p>
                )}
                {item.speaker_tagline && (
                  <p className="text-xs text-zinc-400 mt-0.5">{item.speaker_tagline}</p>
                )}
              </div>
            )}

            {/* Session Talk Title */}
            <h2 className="text-xl sm:text-2xl font-black text-white leading-snug tracking-tight">
              {item.title}
            </h2>

            {/* Time and Stage Meta Bar */}
            <div className="flex items-center gap-3 mt-4 p-3.5 rounded-2xl bg-white/[0.04] border border-white/5 text-xs text-zinc-300">
              <div className="flex items-center gap-1.5 font-mono">
                <Clock className="w-4 h-4 text-brand-accent" />
                <span className="font-semibold text-white">
                  {item.start_time} - {item.end_time}
                </span>
              </div>
              <span className="text-zinc-600">•</span>
              <div className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-400" />
                <span className="font-medium">{item.stage}</span>
              </div>
            </div>

            {/* Reminder & Organic Share Action Row */}
            <div className="flex items-center gap-2.5 mt-3.5">
              {onToggleReminder && (
                <button
                  type="button"
                  onClick={() => onToggleReminder(item)}
                  className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border transition-all active:scale-[0.98] ${
                    isReminderSaved
                      ? 'bg-brand-accent/20 border-brand-accent/50 text-brand-accent'
                      : 'bg-white/[0.05] hover:bg-white/[0.09] border-white/10 text-white'
                  }`}
                >
                  {isReminderSaved ? (
                    <>
                      <BellRing className="w-4 h-4" />
                      <span>Reminder Set (10m before)</span>
                    </>
                  ) : (
                    <>
                      <Bell className="w-4 h-4" />
                      <span>Remind me (10 min before)</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleShareSession}
                className="py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 text-zinc-200 hover:text-white transition-all active:scale-[0.98]"
                title="Share Session"
              >
                {copiedShare ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    <span>Share</span>
                  </>
                )}
              </button>
            </div>

            {/* Bio / Description */}
            {item.bio && (
              <div className="mt-5 space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">About the Session</h4>
                <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line">{item.bio}</p>
              </div>
            )}

            {/* Optional speaker social pills (compact; opens in-app browser; returns to app) */}
            {socialLinks.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {socialLinks.map((link) => (
                  <button
                    key={link.key}
                    type="button"
                    onClick={() => openExternal(link.url)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 text-zinc-200 hover:text-white transition-colors active:scale-[0.98]"
                    aria-label={`Open ${link.label}`}
                  >
                    {link.icon}
                    <span>{link.label}</span>
                    <ExternalLink className="w-3 h-3 text-zinc-400" />
                  </button>
                ))}
              </div>
            )}

            {/* Post-Talk Resource Links */}
            {item.resource_links && item.resource_links.length > 0 && (
              <div className="mt-5 space-y-2 border-t border-white/5 pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Post-Talk Resources</h4>
                <div className="space-y-2">
                  {item.resource_links.map((link, idx) => (
                    <a
                      key={idx}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={handleLinkClick}
                      className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/5 text-xs font-medium text-white transition-colors"
                    >
                      <span className="truncate pr-2">{link.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 text-zinc-400 flex-shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
