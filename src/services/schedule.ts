import { NativeService } from '@/services/native';
import { supabase, isConfiguredWithProductionSupabase } from '@/services/supabase';
import { ScheduleItem, LiveControl } from '@/types';
import seedData from '@/data/seed.json';

const SCHEDULE_STORAGE_KEY = 'tedx_cached_schedule';
const LIVE_CONTROL_STORAGE_KEY = 'tedx_cached_live_control';

export interface LiveStatusSummary {
  currentSession: ScheduleItem | null;
  currentSessionIds: string[];
  nextSession: ScheduleItem | null;
  delayMinutes: number;
  delayIndicator: string | null;
  progressPercent: number;
}

/**
 * Real fallback schedule data for offline cold-start.
 * NOT behind IS_MOCK — always bundled so fresh installs render real content
 * even in Airplane Mode.
 */
const FALLBACK_SCHEDULE: ScheduleItem[] = seedData.items as ScheduleItem[];

const FALLBACK_LIVE_CONTROL: LiveControl = seedData.control as LiveControl;

export const ScheduleService = {
  /**
   * Get cached schedule and live control state immediately
   */
  getCachedData: async (): Promise<{ items: ScheduleItem[]; control: LiveControl }> => {
    const cachedItems = await NativeService.storage.get<ScheduleItem[]>(SCHEDULE_STORAGE_KEY);
    const cachedControl = await NativeService.storage.get<LiveControl>(LIVE_CONTROL_STORAGE_KEY);

    return {
      items: cachedItems && cachedItems.length > 0 ? cachedItems : FALLBACK_SCHEDULE,
      control: cachedControl || FALLBACK_LIVE_CONTROL,
    };
  },

  /**
   * Stale-While-Revalidate: Return cached data immediately, then fetch fresh data
   */
  loadScheduleWithSWR: async (
    onFreshData?: (data: { items: ScheduleItem[]; control: LiveControl }) => void
  ): Promise<{ items: ScheduleItem[]; control: LiveControl }> => {
    const cached = await ScheduleService.getCachedData();

    // Trigger background fetch if online or configured
    ScheduleService.refreshFromNetwork()
      .then((fresh) => {
        if (fresh && onFreshData) {
          onFreshData(fresh);
        }
      })
      .catch((err) => {
        console.debug('[ScheduleService] Silent background refresh failed, using cache:', err);
      });

    return cached;
  },

  /**
   * Explicit Network Refresh from Supabase (or fallback when unconfigured)
   *
   * Uses delta sync: fetches live_control first, compares version counters
   * against locally cached versions, and only fetches full tables whose
   * version has increased. This minimizes bandwidth on metered connections.
   */
  refreshFromNetwork: async (): Promise<{ items: ScheduleItem[]; control: LiveControl } | null> => {
    if (!isConfiguredWithProductionSupabase()) {
      return null;
    }

    try {
      // Step 1: Fetch live_control first (small, ~150 bytes)
      const { data: controlData, error: controlError } = await (supabase.from('live_control') as any)
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (controlError) throw controlError;

      const cachedControl = await NativeService.storage.get<LiveControl>(LIVE_CONTROL_STORAGE_KEY);

      // Handle case where live_control row doesn't exist yet
      let remoteControl = controlData;
      if (!remoteControl) {
        const { data: inserted, error: insertError } = await (supabase.from('live_control') as any)
          .insert({
            id: 1,
            delay_minutes: 0,
            live_banner_message: null,
            active_poll_code: null,
            schedule_v: 0,
            sponsors_v: 0,
            tickets_mode: 'off_season',
            updated_at: new Date().toISOString(),
          })
          .select()
          .single();

        if (insertError) throw insertError;
        remoteControl = inserted;
      }

      // Determine which tables need refreshing based on version counters
      const needSchedule = !cachedControl || remoteControl.schedule_v !== cachedControl.schedule_v;

      let items: ScheduleItem[];

      if (needSchedule) {
        const { data: scheduleRes, error: scheduleError } = await (supabase.from('schedule_items') as any)
          .select('*')
          .eq('is_visible', true)
          .order('start_time', { ascending: true });

        if (scheduleError) throw scheduleError;

        items = (scheduleRes.data || []).map((row: any) => ({
          id: row.id,
          stage: row.stage as ScheduleItem['stage'],
          start_time: String(row.start_time).substring(0, 5),
          end_time: String(row.end_time).substring(0, 5),
          type: row.type as ScheduleItem['type'],
          title: row.title,
          speaker_name: row.speaker_name,
          speaker_tagline: row.speaker_tagline,
          bio: row.bio,
          photo_url: row.photo_url,
          resource_links: (row.resource_links as any) || null,
          order_index: row.order_index,
          is_visible: row.is_visible,
          topic_tag: row.topic_tag ?? null,
          linkedin_url: row.linkedin_url ?? null,
          instagram_url: row.instagram_url ?? null,
          website_url: row.website_url ?? null,
        }));
      } else {
        // Use cached items
        const cachedItems = await NativeService.storage.get<ScheduleItem[]>(SCHEDULE_STORAGE_KEY);
        items = cachedItems || [...FALLBACK_SCHEDULE];
      }

      const control: LiveControl = {
        id: String(remoteControl.id),
        delay_minutes: remoteControl.delay_minutes || 0,
        live_banner_message: remoteControl.live_banner_message,
        active_poll_code: remoteControl.active_poll_code,
        updated_at: remoteControl.updated_at,
        tickets_mode: remoteControl.tickets_mode ?? 'off_season',
        schedule_v: remoteControl.schedule_v,
        sponsors_v: remoteControl.sponsors_v,
      };

      // Update offline storage cache
      await NativeService.storage.set(SCHEDULE_STORAGE_KEY, items);
      await NativeService.storage.set(LIVE_CONTROL_STORAGE_KEY, control);

      return { items, control };
    } catch (err) {
      console.warn('[ScheduleService] Network refresh error:', err);
      return null;
    }
  },

  /**
   * Convert 'HH:MM' string to minutes from start of day (0-1440)
   */
  timeToMinutes: (timeStr: string): number => {
    const parts = timeStr.split(':');
    const hours = parseInt(parts[0], 10) || 0;
    const minutes = parseInt(parts[1], 10) || 0;
    return hours * 60 + minutes;
  },

  /**
   * Compute Happening Now & Up Next sessions taking into account global delay_minutes
   */
  computeLiveStatus: (
    items: ScheduleItem[],
    delayMinutes: number = 0,
    referenceTime: Date = new Date()
  ): LiveStatusSummary => {
    const currentMinutes = referenceTime.getHours() * 60 + referenceTime.getMinutes();

    let currentSession: ScheduleItem | null = null;
    const currentSessionIds: string[] = [];
    let nextSession: ScheduleItem | null = null;
    let progressPercent = 0;

    // Sort chronologically so parallel sessions are evaluated together
    const sorted = [...items].sort((a, b) => {
      return ScheduleService.timeToMinutes(a.start_time) - ScheduleService.timeToMinutes(b.start_time);
    });

    for (let i = 0; i < sorted.length; i++) {
      const item = sorted[i];
      const startMin = ScheduleService.timeToMinutes(item.start_time) + delayMinutes;
      const endMin = ScheduleService.timeToMinutes(item.end_time) + delayMinutes;

      if (currentMinutes >= startMin && currentMinutes < endMin) {
        currentSessionIds.push(item.id);
        if (!currentSession) {
          currentSession = item;
          const totalDuration = endMin - startMin;
          const elapsed = currentMinutes - startMin;
          progressPercent = Math.min(100, Math.max(0, Math.round((elapsed / totalDuration) * 100)));
        }
      } else if (currentMinutes < startMin && !nextSession) {
        nextSession = item;
      }
    }

    // Delay indicator text
    let delayIndicator: string | null = null;
    if (delayMinutes > 0) {
      delayIndicator = `Running ${delayMinutes} min behind`;
    } else if (delayMinutes < 0) {
      delayIndicator = `Running ${Math.abs(delayMinutes)} min ahead`;
    }

    return {
      currentSession,
      currentSessionIds,
      nextSession,
      delayMinutes,
      delayIndicator,
      progressPercent,
    };
  },
};
