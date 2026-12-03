/**
 * Mock featured talks for demo / offline testing.
 *
 * Only imported dynamically inside `if (IS_MOCK)` blocks in
 * `src/services/talks.ts` so that production builds (`VITE_USE_MOCK !== 'true'`)
 * contain zero demo talk code — 100% tree-shaken.
 */

import type { FeaturedTalk } from '@/types';

export const MOCK_FEATURED_TALKS: FeaturedTalk[] = [
  {
    id: 'slot-1',
    slot: 1,
    video_id: 'iG9CE55wbtY',
    youtube_url: 'https://www.youtube.com/watch?v=iG9CE55wbtY',
    title: "Do schools kill creativity?",
    speaker: 'Sir Ken Robinson',
    curator_note: 'The most-watched talk in TED history—essential viewing on rethinking how we nurture original ideas.',
    tag: 'Education',
    thumbnail_url: 'https://i.ytimg.com/vi/iG9CE55wbtY/hqdefault.jpg',
    status: 'live',
    published_label: 'Bi-Weekly Pick • Dec 2026',
    updated_at: new Date().toISOString(),
  },
  {
    id: 'slot-2',
    slot: 2,
    video_id: 'qp0HIF3SfI4',
    youtube_url: 'https://www.youtube.com/watch?v=qp0HIF3SfI4',
    title: 'How great leaders inspire action',
    speaker: 'Simon Sinek',
    curator_note: 'Why starting with "Why" separates movements from ordinary organizations.',
    tag: 'Leadership',
    thumbnail_url: 'https://i.ytimg.com/vi/qp0HIF3SfI4/hqdefault.jpg',
    status: 'live',
    published_label: 'Bi-Weekly Pick • Dec 2026',
    updated_at: new Date().toISOString(),
  },
  {
    id: 'slot-3',
    slot: 3,
    video_id: 'iCvmsMzlF7o',
    youtube_url: 'https://www.youtube.com/watch?v=iCvmsMzlF7o',
    title: 'The power of vulnerability',
    speaker: 'Brené Brown',
    curator_note: 'A candid look at human connection, courage, and embracing imperfection.',
    tag: 'Psychology',
    thumbnail_url: 'https://i.ytimg.com/vi/iCvmsMzlF7o/hqdefault.jpg',
    status: 'live',
    published_label: 'Bi-Weekly Pick • Dec 2026',
    updated_at: new Date().toISOString(),
  },
  {
    id: 'slot-4',
    slot: 4,
    video_id: 'eIho2S0ZahI',
    youtube_url: 'https://www.youtube.com/watch?v=eIho2S0ZahI',
    title: 'How to speak so that people want to listen',
    speaker: 'Julian Treasure',
    curator_note: 'Practical vocal habits and frameworks every speaker and storyteller can use.',
    tag: 'Communication',
    thumbnail_url: 'https://i.ytimg.com/vi/eIho2S0ZahI/hqdefault.jpg',
    status: 'live',
    published_label: 'Bi-Weekly Pick • Dec 2026',
    updated_at: new Date().toISOString(),
  },
  {
    id: 'slot-5',
    slot: 5,
    video_id: 'arj7oStGLkU',
    youtube_url: 'https://www.youtube.com/watch?v=arj7oStGLkU',
    title: 'Inside the mind of a master procrastinator',
    speaker: 'Tim Urban',
    curator_note: 'A hilarious yet sharp reminder about long-term deadlines and intentional focus.',
    tag: 'Mindset',
    thumbnail_url: 'https://i.ytimg.com/vi/arj7oStGLkU/hqdefault.jpg',
    status: 'live',
    published_label: 'Bi-Weekly Pick • Dec 2026',
    updated_at: new Date().toISOString(),
  },
];
