import React, { useEffect, useState } from 'react';
import {
  MapPin,
  Wifi,
  Copy,
  Check,
  ChevronDown,
  ExternalLink,
  Award,
  HelpCircle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Partner, FAQItem } from '@/types';
import { FeedService } from '@/services/feed';
import { NativeService } from '@/services/native';

export const InfoScreen: React.FC = () => {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [faqs, setFaqs] = useState<FAQItem[]>([]);
  const [openFaqId, setOpenFaqId] = useState<string | null>('faq_1');
  const [copiedWifi, setCopiedWifi] = useState(false);

  useEffect(() => {
    setFaqs(FeedService.getFAQs());

    FeedService.getPartners((fresh) => {
      setPartners(fresh);
    }).then((initial) => {
      setPartners(initial);
    });
  }, []);

  const handleCopyWifi = () => {
    NativeService.hapticSuccess();
    if (navigator.clipboard) {
      navigator.clipboard.writeText('unchartedhorizons');
    }
    setCopiedWifi(true);
    setTimeout(() => setCopiedWifi(false), 2000);
  };

  const toggleFaq = (id: string) => {
    NativeService.hapticFeedback('light');
    setOpenFaqId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="px-4 py-2 space-y-6 max-w-lg mx-auto pb-14">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-black text-white tracking-tight">Event Guide & Partners</h1>
        <p className="text-xs text-zinc-400 mt-1">
          Auditorium logistics, Wi-Fi connectivity, FAQs, and our community partners.
        </p>
      </div>

      {/* 1. Wi-Fi & Venue Logistics Card */}
      <div className="glass-card rounded-3xl p-5 space-y-4">
        {/* Venue Location (Tap for Directions) */}
        <a
          href="https://maps.google.com/?q=Grand+Theater+%26+Conference+Center+100+Innovation+Boulevard"
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => NativeService.hapticFeedback('light')}
          className="flex items-start justify-between gap-3.5 group rounded-2xl p-1 -m-1 hover:bg-white/[0.03] transition-colors"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-2xl bg-brand-accent/15 border border-brand-accent/30 flex items-center justify-center flex-shrink-0 text-brand-accent">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white group-hover:text-brand-accent transition-colors">
                Grand Theater & Conference Center
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                100 Innovation Boulevard • Levels 1 & 2
              </p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-zinc-500 group-hover:text-white flex-shrink-0 mt-1 transition-colors" />
        </a>

        {/* Wi-Fi Credentials */}
        <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Wifi className="w-4 h-4 text-emerald-400" />
            <div>
              <p className="text-[10px] uppercase font-bold text-zinc-400">Auditorium Wi-Fi</p>
              <p className="text-xs font-mono font-bold text-white">TEDx-Auditorium-Guest</p>
            </div>
          </div>
          <button
            onClick={handleCopyWifi}
            className="glass-pill px-3 py-1.5 rounded-xl text-xs font-medium text-zinc-200 hover:text-white flex items-center gap-1.5"
          >
            {copiedWifi ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Password</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Interactive FAQ Accordion */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-brand-accent" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-300">
            Frequently Asked Questions
          </h2>
        </div>

        <div className="space-y-2.5">
          {faqs.map((faq) => {
            const isOpen = openFaqId === faq.id;
            return (
              <div
                key={faq.id}
                className="glass-card rounded-2xl overflow-hidden transition-all duration-200"
              >
                <button
                  onClick={() => toggleFaq(faq.id)}
                  className="w-full p-4 text-left flex items-center justify-between gap-3 text-sm font-bold text-white"
                >
                  <span className="leading-snug">{faq.question}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-400 transition-transform duration-200 flex-shrink-0 ${
                      isOpen ? 'rotate-180 text-brand-accent' : ''
                    }`}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="px-4 pb-4 pt-1 text-xs text-zinc-300 leading-relaxed border-t border-white/5">
                        {faq.answer}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Tiered Partners & Sponsors Showcase */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-300">
            Partners & Sponsors
          </h2>
        </div>

        <div className="space-y-3">
          {partners.map((partner) => (
            <div
              key={partner.id}
              className="glass-card rounded-2xl p-4 flex items-start gap-4 transition-all duration-200"
            >
              <img
                src={partner.logo_url}
                alt={partner.name}
                className="w-14 h-14 rounded-xl object-cover border border-white/10 flex-shrink-0 bg-zinc-900"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white truncate">{partner.name}</h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 bg-amber-950/60 border border-amber-500/30 px-2 py-0.5 rounded-full">
                    {partner.tier}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed line-clamp-2">
                  {partner.description}
                </p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5 text-[11px]">
                  {partner.booth_location ? (
                    <span className="text-zinc-500 font-medium">{partner.booth_location}</span>
                  ) : <span />}
                  {partner.website_url && (
                    <a
                      href={partner.website_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-brand-accent hover:underline inline-flex items-center gap-1 font-semibold"
                    >
                      Visit <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

