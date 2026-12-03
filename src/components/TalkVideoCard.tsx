import React, { useState } from 'react';
import {
  Play,
  Bookmark,
  Share2,
  ExternalLink,
  WifiOff,
  Sparkles,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { NativeService } from '@/services/native';
import { ResilientImage } from '@/components/ResilientImage';
import { FeaturedTalk } from '@/types';

interface TalkVideoCardProps {
  talk: FeaturedTalk;
  isHero?: boolean;
  isSaved: boolean;
  isOnline: boolean;
  isBouncingBookmark?: boolean;
  onPlay: (talk: FeaturedTalk) => void;
  onToggleSave: (talkId: string, e: React.MouseEvent) => void;
  onShare: (talk: FeaturedTalk, e: React.MouseEvent) => void;
}

export const TalkVideoCard: React.FC<TalkVideoCardProps> = ({
  talk,
  isHero = false,
  isSaved,
  isOnline,
  isBouncingBookmark = false,
  onPlay,
  onToggleSave,
  onShare,
}) => {
  const [offlineTapNotice, setOfflineTapNotice] = useState(false);

  const handleTapFacade = () => {
    NativeService.hapticFeedback('light');
    if (!isOnline) {
      setOfflineTapNotice(true);
      setTimeout(() => setOfflineTapNotice(false), 2600);
      return;
    }
    onPlay(talk);
  };

  const handleOpenInYouTube = async (e: React.MouseEvent) => {
    e.stopPropagation();
    NativeService.hapticFeedback('light');
    const url = `https://www.youtube.com/watch?v=${talk.video_id}`;
    if (Capacitor.isNativePlatform()) {
      try {
        await Browser.open({ url });
        return;
      } catch (err) {
        console.warn('[TalkVideoCard] Browser.open failed:', err);
      }
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const showOfflineBadge = !isOnline || offlineTapNotice;

  return (
    <article
      className={`rounded-3xl overflow-hidden transition-all ${
        isHero
          ? 'glass-hero border border-white/15'
          : 'bg-[#0C0C10] border border-white/[0.08]'
      }`}
    >
      {/* Media Area: Thumbnail Facade Only (never a live iframe) */}
      <div className="relative aspect-video w-full bg-black overflow-hidden">
        <button
          type="button"
          onClick={handleTapFacade}
          className="relative w-full h-full block text-left group focus:outline-none"
          aria-label={`Play ${talk.title} by ${talk.speaker}`}
        >
          <ResilientImage
            src={talk.thumbnail_url}
            alt={talk.title}
            fallbackLabel={talk.title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/20" />

          {/* Top Badges: Editor's Pick #1 / Slot & Tag */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {isHero ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300 bg-amber-950/85 border border-amber-500/40 px-2.5 py-0.5 rounded-full backdrop-blur-md shadow-md">
                  <Sparkles className="w-3 h-3 text-amber-400" />
                  Editor&apos;s Pick #1
                </span>
              ) : (
                <span className="inline-flex items-center text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-300 bg-black/70 border border-white/15 px-2.5 py-0.5 rounded-full backdrop-blur-md">
                  #{talk.slot}
                </span>
              )}

              {talk.tag && (
                <span className="inline-flex items-center text-[10px] font-bold uppercase tracking-wider text-zinc-200 bg-black/70 border border-white/15 px-2.5 py-0.5 rounded-full backdrop-blur-md">
                  {talk.tag}
                </span>
              )}
            </div>
          </div>

          {/* Center TEDx Red Play Overlay OR Offline Notice */}
          <div className="absolute inset-0 flex items-center justify-center">
            {showOfflineBadge ? (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/85 border border-white/15 text-xs font-semibold text-zinc-200 backdrop-blur-md shadow-xl">
                <WifiOff className="w-3.5 h-3.5 text-zinc-400" />
                <span>Offline • Connect to stream this talk</span>
              </div>
            ) : (
              <div className="w-14 h-14 rounded-full bg-brand-accent/95 group-hover:bg-brand-accent flex items-center justify-center shadow-[0_10px_30px_rgba(235,0,40,0.45)] transition-transform duration-200 group-hover:scale-105 group-active:scale-95">
                <Play className="w-6 h-6 text-white fill-white ml-0.5" />
              </div>
            )}
          </div>
        </button>

        {/* Open in YouTube (small, subtle, bottom-right of media area) */}
        <button
          type="button"
          onClick={handleOpenInYouTube}
          className="absolute bottom-3 right-3 z-20 p-2 rounded-full bg-black/60 border border-white/10 hover:bg-black/80 hover:border-white/20 transition-all text-zinc-300 hover:text-white"
          aria-label="Open on YouTube"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Card Body */}
      <div className="p-5 space-y-2.5">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-accent">
            {talk.speaker}
          </p>
          <h2
            className={`${
              isHero ? 'text-lg font-black' : 'text-base font-extrabold'
            } text-white leading-snug`}
          >
            {talk.title}
          </h2>
        </div>

        {talk.curator_note && (
          <p className="text-xs text-zinc-300 leading-relaxed">{talk.curator_note}</p>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-2.5 border-t border-white/[0.06] text-xs">
          <span className="text-[10px] font-medium text-zinc-500 truncate pr-2">
            {talk.published_label || 'Curated TEDx Pick'}
          </span>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <motion.button
              type="button"
              onClick={(e) => onToggleSave(talk.id, e)}
              className={`p-2 rounded-xl transition-colors ${
                isSaved
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-white/5 text-zinc-400 hover:text-white'
              }`}
              title={isSaved ? 'Saved to bookmarks' : 'Save talk'}
              aria-label={isSaved ? 'Remove talk from saved' : 'Save talk'}
              animate={isBouncingBookmark ? { scale: [1, 1.32, 1] } : { scale: 1 }}
              transition={
                isBouncingBookmark
                  ? { duration: 0.3, type: 'spring', stiffness: 500, damping: 15 }
                  : {}
              }
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
            </motion.button>

            <button
              type="button"
              onClick={(e) => onShare(talk, e)}
              className="p-2 rounded-xl bg-white/5 text-zinc-400 hover:text-white transition-colors"
              title="Share talk"
              aria-label="Share talk"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};
