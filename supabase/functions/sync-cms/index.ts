import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import { corsHeaders } from '../_shared/cors.ts';

interface CMSPayload {
  schedule?: Array<{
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
    resource_links?: Array<{ title: string; url: string }> | null;
    order_index?: number;
    is_visible?: boolean;
    topic_tag?: string | null;
    linkedin_url?: string | null;
    instagram_url?: string | null;
    website_url?: string | null;
  }>;
  featured_talks?: Array<{
    slot: number | string;
    youtube_url: string;
    curator_note?: string | null;
    tag?: string | null;
    title?: string | null;
    speaker?: string | null;
    status: string;
    published_label?: string | null;
  }>;
  live_control?: {
    delay_minutes?: number;
    live_banner_message?: string | null;
    active_poll_code?: string | null;
    tickets_live?: boolean;
  };
}

/**
 * Extract 11-character YouTube video ID from:
 * - youtube.com/watch?v={ID}
 * - youtu.be/{ID}
 * - youtube.com/shorts/{ID}
 * - youtube.com/embed/{ID}
 * - m.youtube.com/watch?v={ID}
 */
function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  const regex =
    /^(?:https?:\/\/)?(?:(?:www|m)\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})(?:[?&#/].*)?$/i;
  const match = trimmed.match(regex);
  if (match && match[1]) return match[1];
  return null;
}

async function fetchYouTubeOEmbed(
  videoId: string
): Promise<{ title?: string; author_name?: string } | null> {
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const res = await fetch(oembedUrl);
    if (!res.ok) return null;
    const data = await res.json();
    return {
      title: typeof data?.title === 'string' ? data.title.trim() : undefined,
      author_name: typeof data?.author_name === 'string' ? data.author_name.trim() : undefined,
    };
  } catch {
    return null;
  }
}

const STAGE_MAP: Record<string, 'Main Stage' | 'Workshops' | 'Breaks' | 'Performances'> = {
  'main stage': 'Main Stage',
  'mainstage': 'Main Stage',
  'workshops': 'Workshops',
  'workshop': 'Workshops',
  'breaks': 'Breaks',
  'break': 'Breaks',
  'performances': 'Performances',
  'performance': 'Performances',
};

const TYPE_MAP: Record<string, 'talk' | 'workshop' | 'break' | 'performance' | 'panel'> = {
  talk: 'talk',
  workshop: 'workshop',
  break: 'break',
  performance: 'performance',
  panel: 'panel',
};

const TAG_MAP: Record<string, 'Behind the Scenes' | 'Teaser' | 'Announcement' | 'Speaker Spotlight'> = {
  'behind the scenes': 'Behind the Scenes',
  'backstage': 'Behind the Scenes',
  'teaser': 'Teaser',
  'announcement': 'Announcement',
  'notice': 'Announcement',
  'speaker spotlight': 'Speaker Spotlight',
  'spotlight': 'Speaker Spotlight',
};

function normalizeTimeHHMM(raw: string): string {
  const trimmed = String(raw || '').trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return trimmed;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

serve(async (req) => {
  // Handle CORS Preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 1. Shared Secret Header Verification
    const clientSecret = req.headers.get('x-cms-secret');
    const configuredSecret = Deno.env.get('CMS_SYNC_SECRET');

    if (!configuredSecret || clientSecret !== configuredSecret) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Unauthorized: Invalid or missing x-cms-secret header.',
        }),
        {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // 2. Initialize Service Role Supabase Client
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Supabase service environment variables are not configured.');
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const payload: CMSPayload = await req.json();

    let scheduleUpserted = 0;
    let talksUpserted = 0;

    // 3. Atomic Upsert for Schedule Items + soft-hide rows deleted from Sheet
    if (payload.schedule && Array.isArray(payload.schedule) && payload.schedule.length > 0) {
      const scheduleRows = payload.schedule.map((item, idx) => ({
        id: String(item.id).trim(),
        stage: STAGE_MAP[String(item.stage || '').trim().toLowerCase()] || 'Main Stage',
        start_time: normalizeTimeHHMM(item.start_time),
        end_time: normalizeTimeHHMM(item.end_time),
        type: TYPE_MAP[String(item.type || '').trim().toLowerCase()] || 'talk',
        title: String(item.title || '').trim(),
        speaker_name: item.speaker_name ? String(item.speaker_name).trim() : null,
        speaker_tagline: item.speaker_tagline ? String(item.speaker_tagline).trim() : null,
        bio: item.bio ? String(item.bio).trim() : null,
        photo_url: item.photo_url ? String(item.photo_url).trim() : null,
        resource_links: item.resource_links ?? [],
        order_index: item.order_index ?? idx + 1,
        is_visible: item.is_visible !== false,
        topic_tag: item.topic_tag ? String(item.topic_tag).trim() || null : null,
        linkedin_url: item.linkedin_url ? String(item.linkedin_url).trim() || null : null,
        instagram_url: item.instagram_url ? String(item.instagram_url).trim() || null : null,
        website_url: item.website_url ? String(item.website_url).trim() || null : null,
        updated_at: new Date().toISOString(),
      }));

      const { error: scheduleError } = await supabase
        .from('schedule_items')
        .upsert(scheduleRows, { onConflict: 'id' });

      if (scheduleError) {
        throw new Error(`Schedule upsert failed: ${scheduleError.message}`);
      }

      // Soft-hide any schedule_items removed from Google Sheets
      const activeIds = new Set(scheduleRows.map((r) => r.id));
      const { data: existingSchedule } = await supabase
        .from('schedule_items')
        .select('id')
        .eq('is_visible', true);
      const removedIds = (existingSchedule || [])
        .map((r: any) => r.id)
        .filter((id: string) => !activeIds.has(id));
      if (removedIds.length > 0) {
        await supabase
          .from('schedule_items')
          .update({ is_visible: false, updated_at: new Date().toISOString() })
          .in('id', removedIds);
      }

      scheduleUpserted = scheduleRows.length;

      // Increment schedule version counter for delta sync
      await supabase.rpc('increment_live_control_version', {
        table_name: 'schedule',
      });
    }

    // 4. Validate, Auto-Fill via oEmbed, and Sync Featured Talks (Slots 1-5)
    if (payload.featured_talks && Array.isArray(payload.featured_talks)) {
      const liveRowsInput = payload.featured_talks.filter(
        (row) => String(row.status || '').trim().toLowerCase() === 'live'
      );

      const seenSlots = new Set<number>();
      const talkRows: Array<Record<string, any>> = [];

      for (let i = 0; i < liveRowsInput.length; i++) {
        const row = liveRowsInput[i];
        const slotNum = Number(row.slot);
        if (!Number.isInteger(slotNum) || slotNum < 1 || slotNum > 5) {
          return new Response(
            JSON.stringify({
              success: false,
              error: `Featured_Talks row ${i + 1}: Invalid slot "${row.slot}". Must be an integer between 1 and 5.`,
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        if (seenSlots.has(slotNum)) {
          return new Response(
            JSON.stringify({
              success: false,
              error: `Featured_Talks slot ${slotNum}: Duplicate 'live' slot detected.`,
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        seenSlots.add(slotNum);

        const rawYoutubeUrl = String(row.youtube_url || '').trim();
        const videoId = extractYouTubeVideoId(rawYoutubeUrl);
        if (!videoId) {
          return new Response(
            JSON.stringify({
              success: false,
              error: `Featured_Talks slot ${slotNum}: Invalid or unparseable youtube_url "${rawYoutubeUrl}".`,
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        let title = row.title ? String(row.title).trim() : '';
        let speaker = row.speaker ? String(row.speaker).trim() : '';

        if (!title || !speaker) {
          const meta = await fetchYouTubeOEmbed(videoId);
          if (!title && meta?.title) title = meta.title;
          if (!speaker && meta?.author_name) speaker = meta.author_name;
        }

        if (!title || !speaker) {
          return new Response(
            JSON.stringify({
              success: false,
              error: `Featured_Talks slot ${slotNum}: Could not auto-fill title/speaker from YouTube oEmbed. Please enter them manually in the Sheet.`,
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        talkRows.push({
          id: `slot-${slotNum}`,
          slot: slotNum,
          video_id: videoId,
          youtube_url: rawYoutubeUrl,
          title,
          speaker,
          curator_note: row.curator_note ? String(row.curator_note).trim() || null : null,
          tag: row.tag ? String(row.tag).trim() || null : null,
          thumbnail_url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          status: 'live',
          published_label: row.published_label
            ? String(row.published_label).trim() || null
            : null,
          updated_at: new Date().toISOString(),
        });
      }

      if (talkRows.length > 0) {
        const { error: talksError } = await supabase
          .from('featured_talks')
          .upsert(talkRows, { onConflict: 'id' });

        if (talksError) {
          throw new Error(`Featured Talks upsert failed: ${talksError.message}`);
        }
      }

      // Delete any stale rows no longer in the live set
      const activeIds = new Set(talkRows.map((r) => r.id));
      const { data: existingTalks } = await supabase
        .from('featured_talks')
        .select('id');
      const staleIds = (existingTalks || [])
        .map((r: any) => r.id)
        .filter((id: string) => !activeIds.has(id));
      if (staleIds.length > 0) {
        await supabase.from('featured_talks').delete().in('id', staleIds);
      }

      talksUpserted = talkRows.length;

      // Increment talks_v version counter for delta sync
      await supabase.rpc('increment_live_control_version', {
        table_name: 'talks_v',
      });
    }

    // 5. Atomic Update for Live Control Singleton
    if (payload.live_control) {
      const controlUpdate: Record<string, any> = {
        id: 1,
        updated_at: new Date().toISOString(),
      };

      if (typeof payload.live_control.delay_minutes === 'number') {
        controlUpdate.delay_minutes = payload.live_control.delay_minutes;
      }
      if (typeof payload.live_control.live_banner_message !== 'undefined') {
        controlUpdate.live_banner_message = payload.live_control.live_banner_message;
      }
      if (payload.live_control.active_poll_code) {
        controlUpdate.active_poll_code = payload.live_control.active_poll_code;
      }
      // tickets_mode must be one of: 'off_season' | 'live' | 'sold_out'.
      // Reject anything else to prevent invalid state.
      if (Object.prototype.hasOwnProperty.call(payload.live_control, 'tickets_mode')) {
        const v: unknown = (payload.live_control as { tickets_mode?: unknown }).tickets_mode;
        if (v === 'off_season' || v === 'live' || v === 'sold_out') {
          controlUpdate.tickets_mode = v;
        } else {
          return new Response(
            JSON.stringify({
              success: false,
              error: 'tickets_mode must be one of: "off_season", "live", "sold_out".',
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      }

      const { error: controlError } = await supabase
        .from('live_control')
        .upsert(controlUpdate, { onConflict: 'id' });

      if (controlError) {
        throw new Error(`Live Control update failed: ${controlError.message}`);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Google Sheets CMS synced successfully.',
        synced_at: new Date().toISOString(),
        counts: {
          schedule: scheduleUpserted,
          featured_talks: talksUpserted,
          live_control_synced: Boolean(payload.live_control),
        },
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err.message || 'Internal server error while syncing CMS.',
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});

