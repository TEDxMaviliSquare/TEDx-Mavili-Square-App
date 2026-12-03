import { IS_MOCK } from '@/config/env';
import seedData from '@/data/seed.json';
import { NativeService } from '@/services/native';
import { supabase, isConfiguredWithProductionSupabase } from '@/services/supabase';
import { FeaturedTalk } from '@/types';

export const TALKS_CACHE_KEY = 'tedx_cached_featured_talks';
export const TALKS_VERSION_CACHE_KEY = 'tedx_talks_version';
export const SAVED_TALKS_STORAGE_KEY = 'tedx_saved_talks';

const SEED_TALKS: FeaturedTalk[] = ((seedData as any).featuredTalks || []) as FeaturedTalk[];

function sortBySlot(talks: FeaturedTalk[]): FeaturedTalk[] {
  return [...talks].sort((a, b) => a.slot - b.slot);
}

/**
 * Synchronous initial read from localStorage (or seed.json) for zero-flash first paint,
 * even in Airplane Mode on a brand-new install.
 */
export function getInitialTalksSync(): FeaturedTalk[] {
  if (IS_MOCK) {
    return sortBySlot(SEED_TALKS);
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(TALKS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return sortBySlot(parsed);
        }
      }
    }
  } catch {
    // Fall back to bundled seed
  }
  return sortBySlot(SEED_TALKS);
}

export function getCachedTalksVersionSync(): number | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(TALKS_VERSION_CACHE_KEY);
      if (raw !== null) {
        const n = Number(raw);
        if (Number.isFinite(n)) return n;
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

export const TalksService = {
  /**
   * Load Featured Talks.
   * - When IS_MOCK is true, dynamically imports MOCK_FEATURED_TALKS so Vite
   *   dead-code-eliminates src/mocks/featuredTalks.ts from production builds.
   * - Otherwise uses delta sync via live_control.talks_v + localStorage/Preferences cache.
   */
  getFeaturedTalks: async (
    onFreshData?: (talks: FeaturedTalk[]) => void
  ): Promise<FeaturedTalk[]> => {
    if (IS_MOCK) {
      const { MOCK_FEATURED_TALKS } = await import('../mocks/featuredTalks');
      return sortBySlot(MOCK_FEATURED_TALKS);
    }

    const prefCached = await NativeService.storage.get<FeaturedTalk[]>(TALKS_CACHE_KEY);
    const initial =
      prefCached && prefCached.length > 0
        ? sortBySlot(prefCached)
        : getInitialTalksSync();

    if (isConfiguredWithProductionSupabase()) {
      TalksService.refreshFromNetwork(false)
        .then((res) => {
          if (res.talks && onFreshData) {
            onFreshData(res.talks);
          }
        })
        .catch((err) => {
          console.debug('[TalksService] Background talks refresh skipped:', err);
        });
    }

    return initial;
  },

  /**
   * Delta-sync refresh from Supabase.
   * Checks live_control.talks_v first and only queries featured_talks if version increased
   * (or if no cached talks exist). Returns { talks, online } for pull-to-refresh feedback.
   */
  refreshFromNetwork: async (
    force = false
  ): Promise<{ talks: FeaturedTalk[] | null; online: boolean }> => {
    if (IS_MOCK) {
      const { MOCK_FEATURED_TALKS } = await import('../mocks/featuredTalks');
      return { talks: sortBySlot(MOCK_FEATURED_TALKS), online: true };
    }

    if (!isConfiguredWithProductionSupabase()) {
      return { talks: null, online: false };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { talks: null, online: false };
    }

    try {
      const { data: controlData, error: controlError } = await (
        supabase.from('live_control') as any
      )
        .select('talks_v')
        .eq('id', 1)
        .maybeSingle();

      if (controlError) throw controlError;

      const remoteVersion: number =
        typeof controlData?.talks_v === 'number' ? controlData.talks_v : 1;

      const cachedVersion =
        (await NativeService.storage.get<number>(TALKS_VERSION_CACHE_KEY)) ??
        getCachedTalksVersionSync();
      const cachedTalks = await NativeService.storage.get<FeaturedTalk[]>(TALKS_CACHE_KEY);

      const needsFetch =
        force ||
        cachedVersion === null ||
        remoteVersion > cachedVersion ||
        !cachedTalks ||
        cachedTalks.length === 0;

      if (!needsFetch) {
        return { talks: sortBySlot(cachedTalks!), online: true };
      }

      const { data, error } = await (supabase.from('featured_talks') as any)
        .select('*')
        .eq('status', 'live')
        .order('slot', { ascending: true });

      if (error) throw error;

      const fresh: FeaturedTalk[] = sortBySlot(
        (data || []).map((row: any) => ({
          id: row.id,
          slot: Number(row.slot),
          video_id: row.video_id,
          youtube_url: row.youtube_url,
          title: row.title,
          speaker: row.speaker,
          curator_note: row.curator_note ?? null,
          tag: row.tag ?? null,
          thumbnail_url: row.thumbnail_url,
          status: row.status as FeaturedTalk['status'],
          published_label: row.published_label ?? null,
          updated_at: row.updated_at,
        }))
      );

      if (fresh.length > 0) {
        await NativeService.storage.set(TALKS_CACHE_KEY, fresh);
        await NativeService.storage.set(TALKS_VERSION_CACHE_KEY, remoteVersion);
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(TALKS_CACHE_KEY, JSON.stringify(fresh));
            localStorage.setItem(TALKS_VERSION_CACHE_KEY, String(remoteVersion));
          }
        } catch {
          // Storage full or unavailable
        }
        return { talks: fresh, online: true };
      }

      return { talks: null, online: true };
    } catch (err) {
      console.warn('[TalksService] Network refresh failed:', err);
      return { talks: null, online: false };
    }
  },

  /**
   * Fetch cached & remote talks_v for DiagnosticsModal
   */
  getVersionDiagnostics: async (): Promise<{
    cachedVersion: number | null;
    remoteVersion: number | null;
  }> => {
    const cachedVersion =
      (await NativeService.storage.get<number>(TALKS_VERSION_CACHE_KEY)) ??
      getCachedTalksVersionSync();

    if (!isConfiguredWithProductionSupabase() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      return { cachedVersion, remoteVersion: null };
    }

    try {
      const { data } = await (supabase.from('live_control') as any)
        .select('talks_v')
        .eq('id', 1)
        .maybeSingle();
      return {
        cachedVersion,
        remoteVersion: typeof data?.talks_v === 'number' ? data.talks_v : null,
      };
    } catch {
      return { cachedVersion, remoteVersion: null };
    }
  },

  /**
   * Saved/Bookmarked talk IDs backed by localStorage + @capacitor/preferences
   */
  getSavedTalkIds: async (): Promise<string[]> => {
    const pref = await NativeService.storage.get<string[]>(SAVED_TALKS_STORAGE_KEY);
    if (Array.isArray(pref)) return pref;
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(SAVED_TALKS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      }
    } catch {
      // Ignore
    }
    return [];
  },

  saveTalkIds: async (ids: string[]): Promise<void> => {
    await NativeService.storage.set(SAVED_TALKS_STORAGE_KEY, ids);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SAVED_TALKS_STORAGE_KEY, JSON.stringify(ids));
      }
    } catch {
      // Ignore
    }
  },
};
