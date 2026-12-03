import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import { ScheduleItem } from '@/types';

const SAVED_IDS_KEY = 'tedx_saved_session_ids';
const LEAD_TIME_MINUTES = 10;

// Capacitor LocalNotifications requires a 32-bit positive integer ID
function toNotificationId(sessionId: string): number {
  let hash = 0;
  for (let i = 0; i < sessionId.length; i++) {
    hash = (hash << 5) - hash + sessionId.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) || 1;
}

// Convert HH:MM schedule time to local epoch timestamp (ms), using VITE_EVENT_DATE if configured
function parseSessionStartMs(startTime: string): number {
  const [hoursStr, minutesStr] = startTime.split(':');
  const eventDateEnv = (import.meta.env.VITE_EVENT_DATE as string | undefined)?.trim();
  const d = new Date();
  if (eventDateEnv && /^\d{4}-\d{2}-\d{2}$/.test(eventDateEnv)) {
    const [y, m, day] = eventDateEnv.split('-').map(Number);
    d.setFullYear(y, m - 1, day);
  }
  d.setHours(Number(hoursStr) || 0, Number(minutesStr) || 0, 0, 0);
  return d.getTime();
}

export async function getSavedSessionIds(): Promise<string[]> {
  try {
    const { value } = await Preferences.get({ key: SAVED_IDS_KEY });
    if (value) return JSON.parse(value);
  } catch {
    // Fallback to localStorage below
  }
  try {
    const raw = localStorage.getItem(SAVED_IDS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function persistSavedSessionIds(ids: string[]): Promise<void> {
  const serialized = JSON.stringify(ids);
  try {
    await Preferences.set({ key: SAVED_IDS_KEY, value: serialized });
  } catch {
    // Ignore on restricted storage
  }
  try {
    localStorage.setItem(SAVED_IDS_KEY, serialized);
  } catch {
    // Ignore on restricted storage
  }
}

async function scheduleOSNotification(
  session: ScheduleItem,
  delayMinutes: number
): Promise<'scheduled' | 'too_soon' | 'denied'> {
  const effectiveStartMs =
    parseSessionStartMs(session.start_time) + delayMinutes * 60_000;
  const triggerAtMs = effectiveStartMs - LEAD_TIME_MINUTES * 60_000;

  if (triggerAtMs <= Date.now()) {
    return 'too_soon';
  }

  if (!Capacitor.isNativePlatform()) {
    return 'scheduled';
  }

  try {
    let perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return 'denied';
    }

    const notifId = toNotificationId(session.id);

    // Cancel any prior version of this reminder before scheduling
    await LocalNotifications.cancel({ notifications: [{ id: notifId }] });

    await LocalNotifications.schedule({
      notifications: [
        {
          id: notifId,
          title: `Starting in ${LEAD_TIME_MINUTES} min • ${session.stage}`,
          body: session.speaker_name
            ? `${session.speaker_name} — ${session.title}`
            : session.title,
          schedule: { at: new Date(triggerAtMs), allowWhileIdle: true },
          extra: { sessionId: session.id },
        },
      ],
    });

    return 'scheduled';
  } catch (e) {
    console.warn('[Reminders] LocalNotifications schedule failed:', e);
    return 'scheduled';
  }
}

export async function toggleSessionReminder(
  session: ScheduleItem,
  delayMinutes = 0
): Promise<{ saved: boolean; status: 'scheduled' | 'removed' | 'too_soon' | 'denied' }> {
  const ids = await getSavedSessionIds();
  const exists = ids.includes(session.id);

  if (exists) {
    const next = ids.filter((id) => id !== session.id);
    await persistSavedSessionIds(next);
    if (Capacitor.isNativePlatform()) {
      try {
        await LocalNotifications.cancel({
          notifications: [{ id: toNotificationId(session.id) }],
        });
      } catch (e) {
        console.debug('[Reminders] Cancel notification skipped:', e);
      }
    }
    return { saved: false, status: 'removed' };
  }

  const status = await scheduleOSNotification(session, delayMinutes);
  if (status === 'denied') return { saved: false, status };

  // Still save to "My Lineup" even if it starts in <10 mins
  const next = [...ids, session.id];
  await persistSavedSessionIds(next);
  return { saved: true, status };
}

/**
 * Reconcile all saved reminders whenever schedule_items or live_control.delay_minutes updates.
 */
export async function reconcileSessionReminders(
  sessions: ScheduleItem[],
  delayMinutes: number
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const savedIds = await getSavedSessionIds();
  if (savedIds.length === 0) return;

  for (const session of sessions) {
    if (savedIds.includes(session.id)) {
      await scheduleOSNotification(session, delayMinutes);
    }
  }
}

/**
 * Listen for lock-screen local notification taps and route to the session.
 */
export function registerNotificationTapListener(
  onSelectSessionId: (sessionId: string) => void
): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};

  const handlePromise = LocalNotifications.addListener(
    'localNotificationActionPerformed',
    (action) => {
      const sessionId = action.notification?.extra?.sessionId;
      if (typeof sessionId === 'string' && sessionId.length > 0) {
        onSelectSessionId(sessionId);
      }
    }
  );

  return () => {
    handlePromise.then((h) => h.remove()).catch(() => {});
  };
}

