import { createClient, SupportedStorage } from '@supabase/supabase-js';
import { Preferences } from '@capacitor/preferences';
import { Database } from '@/types/database';

// Environment variables with graceful fallbacks
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://demo-tedx-companion.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy_anon_key_for_offline_dev';

/**
 * Custom Async Storage Adapter backed by @capacitor/preferences
 * Guarantees auth tokens survive app kill and cold restarts on iOS and Android.
 */
const capacitorAuthStorage: SupportedStorage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      const { value } = await Preferences.get({ key });
      return value;
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      await Preferences.set({ key, value });
    } catch (e) {
      console.warn('[SupabaseAuthStorage] setItem failed:', e);
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      await Preferences.remove({ key });
    } catch (e) {
      console.warn('[SupabaseAuthStorage] removeItem failed:', e);
    }
  },
};

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: capacitorAuthStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
  global: {
    headers: {
      'x-client-info': 'tedx-companion-app/1.0.0',
    },
  },
});

export const isConfiguredWithProductionSupabase = (): boolean => {
  return (
    !!import.meta.env.VITE_SUPABASE_URL &&
    !import.meta.env.VITE_SUPABASE_URL.includes('demo-tedx-companion')
  );
};

