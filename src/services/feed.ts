import { NativeService } from '@/services/native';
import { supabase, isConfiguredWithProductionSupabase } from '@/services/supabase';
import { BTSPost, Partner, FAQItem } from '@/types';

const BTS_CACHE_KEY = 'tedx_cached_bts_posts';
const PARTNERS_CACHE_KEY = 'tedx_cached_partners';

const FALLBACK_BTS_POSTS: BTSPost[] = [
  {
    id: 'bts_01',
    published_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    tag: 'Behind the Scenes',
    title: 'Stage Lighting Calibration in the Grand Auditorium',
    body: 'Our technical production crew spent the last 48 hours mapping the acoustic ceiling fixtures and tuning the 4K projector feeds to ensure pitch-black auditorium contrast for all talks.',
    image_url: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=800&auto=format&fit=crop',
    pinned: true,
    is_visible: true,
  },
  {
    id: 'bts_02',
    published_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    tag: 'Speaker Spotlight',
    title: 'Sneak Peek: Dr. Elena Rostova on Spatial Memory',
    body: 'Get ready for Session 1! Dr. Rostova has prepared an interactive auditorium experiment exploring how ceiling height influences creative problem solving.',
    image_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=800&auto=format&fit=crop',
    pinned: false,
    is_visible: true,
  },
  {
    id: 'bts_03',
    published_at: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
    tag: 'Teaser',
    title: 'Exclusive Event Lanyards & Eco Merch Drop',
    body: 'Every attendee will receive an RFID-free, 100% recycled organic bamboo lanyard designed in collaboration with our title partner.',
    image_url: 'https://images.unsplash.com/photo-1511578314322-379afb476865?w=800&auto=format&fit=crop',
    pinned: false,
    is_visible: true,
  },
  {
    id: 'bts_04',
    published_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
    tag: 'Announcement',
    title: 'Auditorium Door Opening Schedule & Check-in Details',
    body: 'Registration desks in the main gallery foyer open at 08:00 AM sharp. Please have your in-app Eventora ticket ready on your screen for seamless 100% brightness scanning.',
    image_url: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=800&auto=format&fit=crop',
    pinned: false,
    is_visible: true,
  },
  {
    id: 'bts_05',
    published_at: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString(),
    tag: 'Behind the Scenes',
    title: 'Speaker Green Room Setup & Acoustic Rehearsals',
    body: 'Behind the red curtain: sound engineers are fine-tuning individual lavalier microphones and confidence monitors for tomorrow’s morning sessions.',
    image_url: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=800&auto=format&fit=crop',
    pinned: false,
    is_visible: true,
  },
];

const FALLBACK_PARTNERS: Partner[] = [
  {
    id: 'ptn_01',
    name: 'Nova Labs',
    tier: 'Title',
    description: 'Pioneering sustainable computing architectures and ethical neural models for modern research.',
    booth_location: 'Main Foyer, Booth A1',
    logo_url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=200&auto=format&fit=crop',
    website_url: 'https://example.com/novalabs',
    order_index: 1,
    is_visible: true,
  },
  {
    id: 'ptn_02',
    name: 'Vanguard Studio',
    tier: 'Platinum',
    description: 'Award-winning architectural studio shaping low-carbon community spaces worldwide.',
    booth_location: 'Innovation Gallery, Booth B3',
    logo_url: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=200&auto=format&fit=crop',
    website_url: 'https://example.com/vanguard',
    order_index: 2,
    is_visible: true,
  },
  {
    id: 'ptn_03',
    name: 'Artisan Roast',
    tier: 'In-Kind',
    description: 'Official specialty coffee partner keeping our speakers, organizers, and attendees energized.',
    booth_location: 'Atrium Coffee Bar',
    logo_url: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?w=200&auto=format&fit=crop',
    website_url: 'https://example.com/artisan',
    order_index: 3,
    is_visible: true,
  },
];

const FAQS: FAQItem[] = [
  {
    id: 'faq_1',
    category: 'tickets',
    question: 'How do I check in at the entrance?',
    answer:
      'Open the "My Ticket" tab in this app. Ensure your screen is awake; your brightness will automatically boost to 100% so door staff can scan your Eventora QR code directly. The original Eventora PDF confirmation email is also valid.',
  },
  {
    id: 'faq_2',
    category: 'venue',
    question: 'What is the Wi-Fi network and password?',
    answer: 'SSID: "TEDx-Auditorium-Guest", Password: "unchartedhorizons". High-speed 5GHz coverage is available across all theater zones.',
  },
  {
    id: 'faq_3',
    category: 'schedule',
    question: 'How are session delays displayed?',
    answer:
      'The "Schedule" tab automatically computes start times using the live production delay offset. Check the "Happening Now" hero card for real-time adjustments.',
  },
  {
    id: 'faq_4',
    category: 'accessibility',
    question: 'Are there assisted listening devices and wheelchair access?',
    answer:
      'Yes. Wheelchair-accessible seating is located on Level 1 (Rows A-D). Assisted listening FM receivers can be picked up at the Information Desk in the main foyer.',
  },
];

export const FeedService = {
  /**
   * Load BTS posts with Stale-While-Revalidate caching
   */
  getBTSPosts: async (
    onFreshData?: (posts: BTSPost[]) => void
  ): Promise<BTSPost[]> => {
    const cached = await NativeService.storage.get<BTSPost[]>(BTS_CACHE_KEY);
    const initial = cached && cached.length > 0 ? cached : FALLBACK_BTS_POSTS;

    if (isConfiguredWithProductionSupabase()) {
      (async () => {
        try {
          const { data, error } = await (supabase.from('bts_posts') as any)
            .select('*')
            .eq('is_visible', true)
            .order('pinned', { ascending: false })
            .order('published_at', { ascending: false });

          if (!error && Array.isArray(data)) {
            const fresh: BTSPost[] = data.map((d: any) => ({
              id: d.id,
              published_at: d.published_at,
              tag: d.tag as BTSPost['tag'],
              title: d.title,
              body: d.body,
              image_url: d.image_url,
              pinned: d.pinned,
              is_visible: d.is_visible,
            }));
            await NativeService.storage.set(BTS_CACHE_KEY, fresh);
            if (onFreshData) onFreshData(fresh);
          }
        } catch (e) {
          console.debug('[FeedService] Background BTS refresh error:', e);
        }
      })();
    }

    return initial;
  },

  /**
   * Load Partners with Stale-While-Revalidate caching
   */
  getPartners: async (
    onFreshData?: (partners: Partner[]) => void
  ): Promise<Partner[]> => {
    const cached = await NativeService.storage.get<Partner[]>(PARTNERS_CACHE_KEY);
    const initial = cached && cached.length > 0 ? cached : FALLBACK_PARTNERS;

    if (isConfiguredWithProductionSupabase()) {
      (async () => {
        try {
          const { data, error } = await (supabase.from('partners') as any)
            .select('*')
            .eq('is_visible', true)
            .order('order_index', { ascending: true });

          if (!error && Array.isArray(data)) {
            const fresh: Partner[] = data.map((d: any) => ({
              id: d.id,
              name: d.name,
              tier: d.tier as Partner['tier'],
              description: d.description,
              booth_location: d.booth_location,
              logo_url: d.logo_url,
              website_url: d.website_url,
              order_index: d.order_index,
              is_visible: d.is_visible,
            }));
            await NativeService.storage.set(PARTNERS_CACHE_KEY, fresh);
            if (onFreshData) onFreshData(fresh);
          }
        } catch (e) {
          console.debug('[FeedService] Background Partners refresh error:', e);
        }
      })();
    }

    return initial;
  },

  /**
   * Static FAQs
   */
  getFAQs: (): FAQItem[] => {
    return FAQS;
  },
};
