// Database definitions matching Supabase PostgreSQL tables & RPCs

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      tickets: {
        Row: {
          id: string;
          eventora_order_id: string | null;
          eventora_ticket_id: string | null;
          attendee_email: string;
          attendee_name: string;
          ticket_type: string;
          qr_payload: string;
          status: 'valid' | 'used' | 'cancelled';
          seat_info: string | null;
          checked_in_at: string | null;
          metadata: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          eventora_order_id?: string | null;
          eventora_ticket_id?: string | null;
          attendee_email: string;
          attendee_name: string;
          ticket_type?: string;
          qr_payload: string;
          status?: 'valid' | 'used' | 'cancelled';
          seat_info?: string | null;
          checked_in_at?: string | null;
          metadata?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          eventora_order_id?: string | null;
          eventora_ticket_id?: string | null;
          attendee_email?: string;
          attendee_name?: string;
          ticket_type?: string;
          qr_payload?: string;
          status?: 'valid' | 'used' | 'cancelled';
          seat_info?: string | null;
          checked_in_at?: string | null;
          metadata?: Json;
          updated_at?: string;
        };
      };
      schedule_items: {
        Row: {
          id: string;
          stage: 'Main Stage' | 'Workshops' | 'Breaks' | 'Performances';
          start_time: string;
          end_time: string;
          type: 'talk' | 'workshop' | 'break' | 'performance' | 'panel';
          title: string;
          speaker_name: string | null;
          speaker_tagline: string | null;
          bio: string | null;
          photo_url: string | null;
          resource_links: Json | null;
          order_index: number;
          is_visible: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          stage: 'Main Stage' | 'Workshops' | 'Breaks' | 'Performances';
          start_time: string;
          end_time: string;
          type: 'talk' | 'workshop' | 'break' | 'performance' | 'panel';
          title: string;
          speaker_name?: string | null;
          speaker_tagline?: string | null;
          bio?: string | null;
          photo_url?: string | null;
          resource_links?: Json | null;
          order_index?: number;
          is_visible?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          stage?: 'Main Stage' | 'Workshops' | 'Breaks' | 'Performances';
          start_time?: string;
          end_time?: string;
          type?: 'talk' | 'workshop' | 'break' | 'performance' | 'panel';
          title?: string;
          speaker_name?: string | null;
          speaker_tagline?: string | null;
          bio?: string | null;
          photo_url?: string | null;
          resource_links?: Json | null;
          order_index?: number;
          is_visible?: boolean;
          updated_at?: string;
        };
      };
      featured_talks: {
        Row: {
          id: string;
          slot: number;
          video_id: string;
          youtube_url: string;
          title: string;
          speaker: string;
          curator_note: string | null;
          tag: string | null;
          thumbnail_url: string;
          status: 'live' | 'draft';
          published_label: string | null;
          updated_at: string;
        };
        Insert: {
          id: string;
          slot: number;
          video_id: string;
          youtube_url: string;
          title: string;
          speaker: string;
          curator_note?: string | null;
          tag?: string | null;
          thumbnail_url: string;
          status?: 'live' | 'draft';
          published_label?: string | null;
          updated_at?: string;
        };
        Update: {
          slot?: number;
          video_id?: string;
          youtube_url?: string;
          title?: string;
          speaker?: string;
          curator_note?: string | null;
          tag?: string | null;
          thumbnail_url?: string;
          status?: 'live' | 'draft';
          published_label?: string | null;
          updated_at?: string;
        };
      };
      live_control: {
        Row: {
          id: number;
          delay_minutes: number;
          live_banner_message: string | null;
          active_poll_code: string | null;
          updated_at: string;
          tickets_mode: 'off_season' | 'live' | 'sold_out';
          schedule_v: number;
          talks_v: number;
          sponsors_v: number;
        };
        Insert: {
          id?: number;
          delay_minutes?: number;
          live_banner_message?: string | null;
          active_poll_code?: string | null;
          updated_at?: string;
          tickets_mode?: 'off_season' | 'live' | 'sold_out';
          schedule_v?: number;
          talks_v?: number;
          sponsors_v?: number;
        };
        Update: {
          delay_minutes?: number;
          live_banner_message?: string | null;
          active_poll_code?: string | null;
          updated_at?: string;
          tickets_mode?: 'off_season' | 'live' | 'sold_out';
          schedule_v?: number;
          talks_v?: number;
          sponsors_v?: number;
        };
      };
      polls: {
        Row: {
          id: string;
          room_code: string;
          question: string;
          options: Json;
          status: 'draft' | 'open' | 'closed';
          trigger_home_banner: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          room_code: string;
          question: string;
          options: Json;
          status?: 'draft' | 'open' | 'closed';
          trigger_home_banner?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          room_code?: string;
          question?: string;
          options?: Json;
          status?: 'draft' | 'open' | 'closed';
          trigger_home_banner?: boolean;
          updated_at?: string;
        };
      };
      poll_votes: {
        Row: {
          id: string;
          poll_id: string;
          option_id: string;
          voter_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          poll_id: string;
          option_id: string;
          voter_id: string;
          created_at?: string;
        };
        Update: {
          poll_id?: string;
          option_id?: string;
          voter_id?: string;
        };
      };
      device_tokens: {
        Row: {
          id: string;
          token: string;
          user_id: string | null;
          platform: 'android' | 'ios' | 'web';
          device_uuid: string | null;
          last_seen_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          token: string;
          user_id?: string | null;
          platform: 'android' | 'ios' | 'web';
          device_uuid?: string | null;
          last_seen_at?: string;
          created_at?: string;
        };
        Update: {
          token?: string;
          user_id?: string | null;
          platform?: 'android' | 'ios' | 'web';
          device_uuid?: string | null;
          last_seen_at?: string;
        };
      };
      partners: {
        Row: {
          id: string;
          name: string;
          tier: 'Title' | 'Platinum' | 'Gold' | 'In-Kind' | 'Community';
          description: string;
          booth_location: string | null;
          logo_url: string;
          website_url: string | null;
          order_index: number;
          is_visible: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          name: string;
          tier: 'Title' | 'Platinum' | 'Gold' | 'In-Kind' | 'Community';
          description: string;
          booth_location?: string | null;
          logo_url: string;
          website_url?: string | null;
          order_index?: number;
          is_visible?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          name?: string;
          tier?: 'Title' | 'Platinum' | 'Gold' | 'In-Kind' | 'Community';
          description?: string;
          booth_location?: string | null;
          logo_url?: string;
          website_url?: string | null;
          order_index?: number;
          is_visible?: boolean;
          updated_at?: string;
        };
      };
      push_broadcasts: {
        Row: {
          id: string;
          title: string;
          body: string;
          delivered_count: number;
          failed_count: number;
          total_targeted: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          body: string;
          delivered_count?: number;
          failed_count?: number;
          total_targeted?: number;
          created_at?: string;
        };
        Update: {
          delivered_count?: number;
          failed_count?: number;
        };
      };
    };
    Functions: {
      cast_poll_vote: {
        Args: {
          p_poll_id: string;
          p_option_id: string;
          p_voter_id: string;
        };
        Returns: Json;
      };
      get_poll_results: {
        Args: {
          p_poll_id: string;
        };
        Returns: Json;
      };
      get_poll_results_by_code: {
        Args: {
          p_room_code: string;
        };
        Returns: Json;
      };
      purge_post_event_data: {
        Args: {
          p_event_date?: string;
        };
        Returns: Json;
      };
    };
    Views: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

