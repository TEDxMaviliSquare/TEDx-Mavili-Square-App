// Core TypeScript interfaces shared across mobile client, web routes, and edge functions

export type ScheduleStage = 'Main Stage' | 'Workshops' | 'Breaks' | 'Performances';

export type ScheduleItemType = 'talk' | 'workshop' | 'break' | 'performance' | 'panel';

export interface ScheduleItem {
  id: string;
  stage: ScheduleStage;
  start_time: string; // HH:MM
  end_time: string;   // HH:MM
  type: ScheduleItemType;
  title: string;
  speaker_name?: string | null;
  speaker_tagline?: string | null;
  bio?: string | null;
  photo_url?: string | null;
  resource_links?: Array<{ title: string; url: string }> | null;
  is_visible: boolean;
  order_index?: number;
  /** Optional scan-at-a-glance theme (e.g. "AI & Society", "Design"). */
  topic_tag?: string | null;
  /** Optional speaker social links (opened via @capacitor/browser). */
  linkedin_url?: string | null;
  instagram_url?: string | null;
  website_url?: string | null;
}

export interface LiveControl {
  id: string;
  delay_minutes: number;
  live_banner_message: string | null;
  active_poll_code: string | null;
  updated_at: string;
  /** Remote ticket-sale mode: 'live' | 'off_season' | 'sold_out'. */
  tickets_mode?: 'off_season' | 'live' | 'sold_out';
  /** Version counters for delta sync */
  schedule_v?: number;
  talks_v?: number;
  sponsors_v?: number;
}

export interface Ticket {
  id: string;
  attendee_email: string;
  attendee_name: string;
  ticket_type: string;
  qr_payload: string; // Verbatim Eventora QR string
  status: 'valid' | 'used' | 'cancelled';
  seat_info?: string | null;
  created_at: string;
}

export interface FeaturedTalk {
  id: string;
  slot: number; // 1..5
  video_id: string; // 11-char YouTube ID
  youtube_url: string;
  title: string;
  speaker: string;
  curator_note?: string | null;
  tag?: string | null;
  thumbnail_url: string;
  status: 'live' | 'draft';
  published_label?: string | null;
  updated_at: string;
}

export interface BTSPost {
  id: string;
  published_at: string;
  tag: string;
  title: string;
  body: string;
  image_url?: string | null;
  pinned: boolean;
  is_visible: boolean;
}

export interface PollOption {
  id: string;
  text: string;
}

export interface Poll {
  id: string;
  room_code: string; // 4-digit code e.g. "4921"
  question: string;
  options: PollOption[];
  status: 'draft' | 'open' | 'closed';
  trigger_home_banner: boolean;
  created_at: string;
}

export interface PollVotePayload {
  poll_id: string;
  option_id: string;
  voter_id: string; // Persisted device UUID or authenticated user ID
}

export interface PollResultSummary {
  poll_id: string;
  total_votes: number;
  counts: Record<string, number>; // option_id -> vote count
}

export interface Partner {
  id: string;
  name: string;
  tier: 'Title' | 'Platinum' | 'Gold' | 'In-Kind' | 'Community';
  description: string;
  booth_location?: string | null;
  logo_url: string;
  website_url?: string | null;
  order_index: number;
  is_visible: boolean;
}

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: 'venue' | 'schedule' | 'tickets' | 'accessibility';
}

