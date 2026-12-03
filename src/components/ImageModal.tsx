import React, { useEffect } from 'react';
import { X, Download, Share2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { NativeService } from '@/services/native';
import { BackStack } from '@/services/backStack';

interface ImageModalProps {
  imageUrl: string | null;
  title?: string;
  layoutId?: string;
  onClose: () => void;
}

export const ImageModal: React.FC<ImageModalProps> = ({ imageUrl, title, layoutId, onClose }) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Android back-gesture: close an open BTS photo lightbox before anything else.
  useEffect(() => {
    if (!imageUrl) return;
    const unregister = BackStack.register(() => {
      NativeService.hapticFeedback('light');
      onClose();
      return true;
    });
    return unregister;
  }, [imageUrl, onClose]);

  const handleShare = async () => {
    if (!imageUrl) return;
    NativeService.hapticFeedback('light');
    if (navigator.share) {
      try {
        await navigator.share({
          title: title || 'TEDx Photo',
          url: imageUrl,
        });
      } catch {
        // User cancelled share
      }
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(imageUrl);
      alert('Photo link copied to clipboard.');
    }
  };

  return (
    <AnimatePresence>
      {imageUrl && (
        <motion.div
          data-no-ptr
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4 bg-black/95 backdrop-blur-2xl select-none"
          onClick={() => {
            NativeService.hapticFeedback('light');
            onClose();
          }}
        >
          {/* Top Floating Control Bar */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-4xl flex items-center justify-between pb-3 px-2 z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-zinc-400 uppercase tracking-wider">
                Media Viewer
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleShare}
                className="w-10 h-10 rounded-full bg-zinc-900/90 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-300 hover:text-white transition-colors"
                title="Share Photo"
              >
                <Share2 className="w-4 h-4" />
              </button>

              <a
                href={imageUrl}
                target="_blank"
                rel="noreferrer"
                download
                className="w-10 h-10 rounded-full bg-zinc-900/90 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-300 hover:text-white transition-colors"
                title="Open Full Resolution"
              >
                <Download className="w-4 h-4" />
              </a>

              <button
                onClick={() => {
                  NativeService.hapticFeedback('light');
                  onClose();
                }}
                className="w-10 h-10 rounded-full bg-zinc-900/90 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-300 hover:text-white transition-colors"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </motion.div>

          {/* Main Image Container */}
          <div
            className="relative max-w-4xl w-full flex flex-col items-center justify-center max-h-[82vh]"
            onClick={(e) => {
              e.stopPropagation();
              NativeService.hapticFeedback('light');
              onClose();
            }}
          >
            <motion.img
              layoutId={layoutId}
              src={imageUrl}
              alt={title || 'Zoomed media'}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="max-h-[76vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl border border-white/10 cursor-pointer"
              loading="lazy"
              decoding="async"
            />

            {title && (
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2, delay: 0.05 }}
                className="text-xs sm:text-sm text-zinc-200 text-center mt-3 font-medium bg-zinc-900/80 border border-white/10 px-4 py-1.5 rounded-full backdrop-blur-md max-w-md truncate"
              >
                {title}
              </motion.p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
