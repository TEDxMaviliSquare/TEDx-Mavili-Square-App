import { NativeService } from '@/services/native';
import { supabase, isConfiguredWithProductionSupabase } from '@/services/supabase';
import { IS_MOCK, resolveTicketMode } from '@/config/env';
import { Ticket } from '@/types';

const TICKETS_CACHE_KEY = 'tedx_cached_tickets';
const USER_EMAIL_CACHE_KEY = 'tedx_cached_user_email';
const TICKETS_LIVE_CACHE_KEY = 'tedx_tickets_live_remote';

export type TicketView = 'wallet' | 'login' | 'presale';

/**
 * Resolve which Ticket screen to show.
 *
 * SAVED PASSES FIRST: a cached/unlocked QR pass ALWAYS returns 'wallet',
 * even in pre-sale mode (never lock out ticket holders).
 *
 * PRECEDENCE:
 *   1. hasCachedPass (handled by caller) -> 'wallet'
 *   2. remoteTicketsLive (Supabase live_control.tickets_mode, cached)
 *   3. BUILD_TICKETS_LIVE build-time flag -> 'live' or 'off_season'
 *
 * Always compare against the string 'true' — Vite exposes all env values as
 * strings, so `Boolean(import.meta.env.VITE_TICKETS_LIVE)` would treat
 * `"false"` as `true`.
 */
export function resolveTicketView(hasCachedPass: boolean, remoteTicketsMode?: 'off_season' | 'live' | 'sold_out'): TicketView {
  if (hasCachedPass) return 'wallet';
  // `||` not `??`: build-time `true` wins even when remote is explicitly `false`.
  // Only `undefined`/`null` remote falls through to the build flag.
  const isLive = resolveTicketMode(remoteTicketsMode, false) === 'live';
  return isLive ? 'login' : 'presale';
}

/**
 * Remote ticket-sale toggle from Supabase `live_control.tickets_mode`.
 * Returns 'live' | 'off_season' | 'sold_out' when known, `undefined` when
 * unknown/offline/unconfigured (caller falls back to BUILD_TICKETS_LIVE
 * via `resolveTicketView`).
 * Last known remote value is cached (`Preferences`) so Airplane Mode keeps it.
 */
export async function getTicketsLive(): Promise<'off_season' | 'live' | 'sold_out' | undefined> {
  const cached = await NativeService.storage.get<'off_season' | 'live' | 'sold_out'>(TICKETS_LIVE_CACHE_KEY);
  // `NativeService.storage.get` does `JSON.parse(...) as T` with no runtime check;
  // only accept real values so a corrupted/foreign entry can't override.
  const cachedValue = cached === 'live' || cached === 'off_season' || cached === 'sold_out' ? cached : undefined;

  if (!isConfiguredWithProductionSupabase()) {
    return cachedValue; // offline/unconfigured -> cached or undefined
  }

  try {
    const { data } = await (supabase.from('live_control') as any)
      .select('tickets_mode')
      .eq('id', 1)
      .maybeSingle();

    const remote = data?.tickets_mode;
    if (remote === 'live' || remote === 'off_season' || remote === 'sold_out') {
      await NativeService.storage.set(TICKETS_LIVE_CACHE_KEY, remote);
      return remote;
    }
    return cachedValue; // column absent / no row -> cached or undefined
  } catch {
    return cachedValue; // network error -> cached or undefined
  }
}

/**
 * Send 6-digit passwordless OTP to attendee email
 */
export async function sendEmailOtp(rawEmail: string): Promise<{ success: boolean; error?: string }> {
  const email = rawEmail.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return { success: false, error: 'Please enter a valid email address.' };
  }

  // Special bypass for Apple Store Reviewer / Demo testing
  // Only active in demo builds (IS_MOCK). In production builds this code is
  // dead-code-eliminated by Vite.
  if (IS_MOCK) {
    if (email === 'reviewer@tedx-review.test' || email === 'demo@tedx.test') {
      await NativeService.storage.set(USER_EMAIL_CACHE_KEY, email);
      return { success: true };
    }
  }

  if (!isConfiguredWithProductionSupabase()) {
    // Mock OTP dispatch for offline preview
    await NativeService.storage.set(USER_EMAIL_CACHE_KEY, email);
    return { success: true };
  }

  try {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true,
      },
    });

    if (error) {
      return { success: false, error: error.message };
    }

    await NativeService.storage.set(USER_EMAIL_CACHE_KEY, email);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to send OTP code.' };
  }
}

/**
 * Verify 6-digit Email OTP and load tickets
 */
export async function verifyEmailOtp(
  rawEmail: string,
  rawOtp: string
): Promise<{ success: boolean; tickets: Ticket[]; error?: string }> {
  const email = rawEmail.trim().toLowerCase();
  const token = rawOtp.trim();

  // Apple Reviewer / Demo test bypass.
  // SECURITY: require BOTH a known reviewer email AND the hardcoded reviewer OTP.
  // Previously `|| token === '123456'` let ANY email unlock demo tickets.
  // `sendEmailOtp` returns success for reviewer emails so no real code is emailed;
  // `handleOneTapReviewerAccess` submits exactly `reviewer@tedx-review.test` + `123456`.
  // Only active in demo builds.
  if (IS_MOCK) {
    const { REVIEWER_DEMO_TICKETS, REVIEWER_OTP } = await import('@/mocks/tickets');
    const isReviewerEmail = email === 'reviewer@tedx-review.test' || email === 'demo@tedx.test';
    if (isReviewerEmail && token === REVIEWER_OTP) {
      await NativeService.storage.set(USER_EMAIL_CACHE_KEY, email);
      await NativeService.storage.set(TICKETS_CACHE_KEY, REVIEWER_DEMO_TICKETS);
      return { success: true, tickets: REVIEWER_DEMO_TICKETS };
    }
  }

  if (!isConfiguredWithProductionSupabase()) {
    const demoTickets: Ticket[] = [
      {
        id: 'demo_tkt_1',
        attendee_email: email,
        attendee_name: 'Alex Morgan',
        ticket_type: 'General Admission',
        qr_payload: `EVENTORA:TEDX2026:${email.toUpperCase()}:TKT-DEMO-01`,
        status: 'valid',
        seat_info: 'Balcony Row A, Seat 4',
        created_at: new Date().toISOString(),
      },
    ];
    await NativeService.storage.set(USER_EMAIL_CACHE_KEY, email);
    await NativeService.storage.set(TICKETS_CACHE_KEY, demoTickets);
    return { success: true, tickets: demoTickets };
  }

  try {
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: 'email',
    });

    if (error || !data.user) {
      return { success: false, tickets: [], error: error?.message || 'Invalid 6-digit code.' };
    }

    // Fetch official tickets matching verified email
    const tickets = await TicketService.fetchRemoteTickets(email);
    return { success: true, tickets };
  } catch (err: any) {
    return { success: false, tickets: [], error: err?.message || 'Verification failed.' };
  }
}

/**
 * Fetch tickets from Supabase for authenticated user and cache locally
 */
export async function fetchRemoteTickets(email: string): Promise<Ticket[]> {
  try {
    const { data, error } = await (supabase.from('tickets') as any)
      .select('*')
      .eq('status', 'valid')
      .order('created_at', { ascending: true });

    if (error) {
      console.warn('[TicketService] Remote tickets query error, checking cache:', error);
      return (await TicketService.getCachedTickets()) || [];
    }

    const tickets: Ticket[] = (data || []).map((row: any) => ({
      id: row.id,
      attendee_email: row.attendee_email,
      attendee_name: row.attendee_name,
      ticket_type: row.ticket_type,
      qr_payload: row.qr_payload,
      status: row.status as Ticket['status'],
      seat_info: row.seat_info,
      created_at: row.created_at,
    }));

    // Immediately cache to @capacitor/preferences for full airplane mode support
    await NativeService.storage.set(TICKETS_CACHE_KEY, tickets);
    await NativeService.storage.set(USER_EMAIL_CACHE_KEY, email);

    return tickets;
  } catch (err) {
    console.warn('[TicketService] Fetch remote failed, falling back to cache:', err);
    return (await TicketService.getCachedTickets()) || [];
  }
}

/**
 * Look up tickets by email using the custom SECURITY DEFINER RPC.
 * Bypasses Supabase Auth's 2 emails/hour Free tier limit.
 * Used by the TicketScreen login flow as an alternative to signInWithOtp
 * when the attendee already knows their email and has tickets on file.
 */
export async function getTicketByEmail(email: string): Promise<Ticket[]> {
  try {
    const { data, error } = await (supabase.rpc as any)('get_ticket_by_email', {
      p_email: email.trim().toLowerCase(),
    });

    if (error) {
      console.warn('[TicketService] get_ticket_by_email RPC error:', error);
      return [];
    }

    const tickets: Ticket[] = (data || []).map((row: any) => ({
      id: row.id,
      attendee_email: row.attendee_email,
      attendee_name: row.attendee_name,
      ticket_type: row.ticket_type,
      qr_payload: row.qr_payload,
      status: row.status as Ticket['status'],
      seat_info: row.seat_info,
      created_at: row.created_at,
    }));

    // Cache the found tickets
    if (tickets.length > 0) {
      await NativeService.storage.set(TICKETS_CACHE_KEY, tickets);
      await NativeService.storage.set(USER_EMAIL_CACHE_KEY, email);
    }

    return tickets;
  } catch (err) {
    console.warn('[TicketService] getTicketByEmail failed:', err);
    return [];
  }
}

/**
 * Get cached tickets from @capacitor/preferences (works offline in Airplane Mode)
 */
export async function getCachedTickets(): Promise<Ticket[] | null> {
  return await NativeService.storage.get<Ticket[]>(TICKETS_CACHE_KEY);
}

/**
 * Get logged-in attendee email from cache or auth session
 */
export async function getCachedEmail(): Promise<string | null> {
  return await NativeService.storage.get<string>(USER_EMAIL_CACHE_KEY);
}

/**
 * Sign out and clear cached tickets
 */
export async function signOut(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch (e) {
    console.debug('[TicketService] SignOut error:', e);
  }
  await NativeService.storage.remove(TICKETS_CACHE_KEY);
  await NativeService.storage.remove(USER_EMAIL_CACHE_KEY);
  await NativeService.storage.remove(TICKETS_LIVE_CACHE_KEY);
}

async function isDemoModeEnabled(): Promise<boolean> {
  if (!isConfiguredWithProductionSupabase()) return true;
  try {
    const { data } = await (supabase.from('app_config') as any)
      .select('value')
      .eq('key', 'demo_mode')
      .maybeSingle();
    if (data && data.value === 'false') return false;
  } catch {
    // Default to true if check fails
  }
  return true;
}

export const TicketService = {
  getCachedTickets,
  getCachedEmail,
  fetchRemoteTickets,
  getTicketByEmail,
  signOut,
  verifyEmailOtp,
  sendEmailOtp,
  getTicketsLive,
  resolveTicketView,
  isDemoMode: isDemoModeEnabled,
};
