/**
 * Mock poll data for demo / offline mode.
 *
 * Only imported dynamically inside `if (IS_MOCK)` blocks so that
 * production builds (`vite build` with VITE_USE_MOCK !== 'true')
 * contain zero demo poll code.
 */

import type { Poll, PollResultSummary } from '@/types';

export const DEMO_POLL: Poll = {
  id: '11111111-2222-3333-4444-555555555555',
  room_code: '4921',
  question: 'Which emerging shift will redefine human connection the most over the next decade?',
  options: [
    { id: 'opt_ai', text: 'Empathic AI & Conversational Companions' },
    { id: 'opt_ar', text: 'Spatial Computing & Holographic Workspaces' },
    { id: 'opt_bio', text: 'Synthetic Biology & Neural Interfaces' },
    { id: 'opt_climate', text: 'Regenerative Communities & Localism' },
  ],
  status: 'open',
  trigger_home_banner: true,
  created_at: new Date().toISOString(),
};

export const DEMO_SNAPSHOT: PollResultSummary = {
  poll_id: DEMO_POLL.id,
  total_votes: 184,
  counts: {
    opt_ai: 72,
    opt_ar: 48,
    opt_bio: 35,
    opt_climate: 29,
  },
};

export const MOCK_POLLS_DATA = [
  {
    ...DEMO_POLL,
    total_votes: 184,
    counts: {
      opt_ai: 72,
      opt_ar: 48,
      opt_bio: 35,
      opt_climate: 29,
    },
  },
  {
    id: '22222222-3333-4444-5555-666666666666',
    room_code: '8802',
    question: 'Workshop Check-in: What is your primary design focus?',
    options: [
      { id: 'opt_ux', text: 'UI/UX & Design Systems' },
      { id: 'opt_arch', text: 'Systems Architecture' },
      { id: 'opt_prod', text: 'Product Strategy' },
    ],
    status: 'closed',
    trigger_home_banner: false,
    created_at: new Date(Date.now() - 3600000).toISOString(),
    total_votes: 45,
    counts: {
      opt_ux: 24,
      opt_arch: 14,
      opt_prod: 7,
    },
  },
];

export const MOCK_LIVE_CONTROL = {
  delay_minutes: 0,
  live_banner_message: null as string | null,
};

export const MOCK_PUSH_HISTORY: PushBroadcastHistoryItem[] = [
  {
    id: 'push_1',
    title: 'Welcome to TEDx 2026',
    body: 'Auditorium doors are now open. Please take your seats.',
    sent_at: new Date(Date.now() - 7200000).toISOString(),
    delivered: 1250,
  },
];

export interface PushBroadcastHistoryItem {
  id: string;
  title: string;
  body: string;
  sent_at: string;
  delivered: number;
}
