import { NativeService } from '@/services/native';
import { supabase, isConfiguredWithProductionSupabase } from '@/services/supabase';

const PUSH_TOKEN_CACHE_KEY = 'tedx_registered_push_token';

export interface ForegroundNotificationPayload {
  title: string;
  body: string;
}

type NotificationListener = (payload: ForegroundNotificationPayload) => void;
const listeners = new Set<NotificationListener>();

export const PushService = {
  /**
   * Subscribe to foreground push notification banners in the UI
   */
  onForegroundNotification: (cb: NotificationListener): (() => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },

  /**
   * Request permission, register with APNs/FCM, and upsert token to Supabase device_tokens
   */
  registerDevice: async (): Promise<void> => {
    if (!NativeService.isNative()) return;

    await NativeService.initPushNotifications(
      async (token: string) => {
        if (!token) return;

        const cachedToken = await NativeService.storage.get<string>(PUSH_TOKEN_CACHE_KEY);
        if (cachedToken === token) {
          // Still update last_seen_at silently if production Supabase is configured
          if (isConfiguredWithProductionSupabase()) {
            await (supabase.from('device_tokens') as any)
              .update({ last_seen_at: new Date().toISOString() })
              .eq('token', token);
          }
          return;
        }

        await NativeService.storage.set(PUSH_TOKEN_CACHE_KEY, token);

        if (!isConfiguredWithProductionSupabase()) return;

        try {
          const deviceUuid = await NativeService.getOrCreateVoterId();
          const platform = NativeService.getPlatform() === 'ios' ? 'ios' : 'android';
          const { data: sessionData } = await supabase.auth.getSession();
          const userId = sessionData?.session?.user?.id || null;

          const { error } = await (supabase.from('device_tokens') as any).upsert(
            {
              token,
              platform,
              device_uuid: deviceUuid,
              user_id: userId,
              last_seen_at: new Date().toISOString(),
            },
            { onConflict: 'token' }
          );

          if (error) {
            console.warn('[PushService] Failed to save device token:', error.message);
          }
        } catch (err) {
          console.warn('[PushService] Device token registration error:', err);
        }
      },
      (notification: any) => {
        const title = notification?.title || 'TEDx Update';
        const body = notification?.body || '';
        if (title || body) {
          listeners.forEach((cb) => cb({ title, body }));
        }
      }
    );
  },
};

