import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Maximize2, ExternalLink } from 'lucide-react';
import { NativeService } from '@/services/native';
import { Browser } from '@capacitor/browser';
import { PUBLIC_WEB_URL } from '@/config/env';
import { FeaturedTalk } from '@/types';

interface TheaterModalProps {
  talk: FeaturedTalk | null;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * TheaterModal — premium fullscreen video viewing experience.
 *
 * Dark auditorium aesthetic (#000000 / #0C0C10), elegant entrance transitions,
 * backdrop-blur, ambient glow around the player, and minimal controls that
 * fade into the background so the talk takes center stage. The YouTube iframe
 * is sandboxed inside a clean HTML bridge (public/yt-embed.html) so no
 * YouTube branding or related-video clutter leaks into the TEDx experience.
 *
 * Controls are deliberately minimal: Close, Open in YouTube, and Fullscreen.
 * Play/pause/volume are YouTube-owned (the iframe autoplays), so we don't
 * render non-functional placeholder buttons.
 */
export const TheaterModal: React.FC<TheaterModalProps> = ({
  talk,
  isOpen,
  onClose,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const videoRef = useRef<HTMLDivElement | null>(null);

  // Close on Escape, fullscreen on F
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      videoRef.current?.requestFullscreen().then(() => setIsFullscreen(true));
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false));
    }
  };

  const handleOpenInYouTube = async (e: React.MouseEvent) => {
    e.stopPropagation();
    NativeService.hapticFeedback('light');
    if (!talk) return;
    const url = `https://www.youtube.com/watch?v=${talk.video_id}`;
    if (Capacitor.isNativePlatform()) {
      try {
        await Browser.open({ url });
        return;
      } catch {
        // fall through to window.open
      }
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  if (!isOpen || !talk) return null;

  return (
    <AnimatePresence mode="popLayout">
      {/* Backdrop: deep black with blur, click to close */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        onClick={onClose}
        className="fixed inset-0 z-50 bg-[#000000] backdrop-blur-xl flex items-center justify-center p-6"
      >
        {/* Theater shell: elegant scale entrance, ambient glow */}
        <motion.div
          initial={{ scale: 0.94, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.94, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          onClick={(e) => e.stopPropagation()}
          className="relative w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
        >
          {/* Header: Close + Open in YouTube */}
          <div className="absolute inset-0 flex justify-between items-start p-6 pointer-events-none z-30">
            <button
              type="button"
              onClick={onClose}
              className="relative z-40 pointer-events-auto p-3.5 rounded-full bg-black/55 border border-white/10 hover:bg-black/80 hover:border-white/20 transition-all text-zinc-300 hover:text-white backdrop-blur-sm"
              aria-label="Close theater"
            >
              <X className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleOpenInYouTube}
              className="relative z-40 pointer-events-auto p-3 rounded-full bg-black/55 border border-white/10 hover:bg-black/80 hover:border-white/20 transition-all text-zinc-300 hover:text-white backdrop-blur-sm flex items-center gap-2 whitespace-nowrap"
              aria-label="Open on YouTube"
            >
              <ExternalLink className="w-4 h-4" />
              <span className="text-[11px] font-bold tracking-wider">
                Open on YouTube
              </span>
            </button>
          </div>

          {/* Video Container with Ambient Glow */}
          <div
            ref={videoRef}
            className="relative aspect-video w-full bg-[#000000] flex items-center justify-center overflow-hidden mx-auto"
          >
            {/* Ambient glow ring behind the player for a premium cinema feel */}
            <div className="absolute inset-0 bg-brand-accent/20 blur-[100px] -z-10 opacity-50 animate-pulse" />

            {/* YouTube iframe via HTTPS bridge */}
            <iframe
              src={`${PUBLIC_WEB_URL}/yt-embed.html?v=${encodeURIComponent(talk.video_id)}`}
              title={talk.title}
              className="w-full h-full border-0 bg-[#000000]"
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              loading="eager"
            />

            {/* Fullscreen toggle — always accessible */}
            {!isFullscreen && (
              <button
                type="button"
                onClick={toggleFullscreen}
                className="absolute bottom-8 right-8 z-50 p-3.5 rounded-full bg-black/60 border border-white/10 hover:bg-black/80 hover:border-white/20 transition-all text-white backdrop-blur-sm shadow-xl"
                aria-label="Toggle fullscreen"
              >
                <Maximize2 className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Talk Info Panel — elegant typography, lots of whitespace */}
          <div className="relative z-30 mt-8 px-6 space-y-3">
            {talk.tag && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 bg-amber-950/80 border border-amber-500/40 px-2.5 py-0.5 rounded-full backdrop-blur-md shadow-lg">
                {talk.tag}
              </span>
            )}
            <h2
              className="text-2xl md:text-3xl font-black text-white leading-snug tracking-tight"
            >
              {talk.title}
            </h2>
            <p className="text-xs font-mono font-bold text-zinc-400 tracking-widest uppercase">
              {talk.speaker}
            </p>
            {talk.curator_note && (
              <p className="text-base text-zinc-300 leading-relaxed max-w-3xl font-light">
                {talk.curator_note}
              </p>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
