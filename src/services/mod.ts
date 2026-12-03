import { supabase, isConfiguredWithProductionSupabase } from '@/services/supabase';
import { Poll } from '@/types';
import { MOCK_PUSH_HISTORY } from '@/mocks/polls';

export interface AdminPollItem extends Poll {
  total_votes?: number;
  counts?: Record<string, number>;
}

export interface PushBroadcastHistoryItem {
  id: string;
  title: string;
  body: string;
  sent_at: string;
  delivered: number;
}

export interface CSVParseResult {
  validRows: Array<{
    attendee_email: string;
    attendee_name: string;
    ticket_type: string;
    qr_payload: string;
    eventora_ticket_id?: string;
    eventora_order_id?: string;
    seat_info?: string;
  }>;
  errors: string[];
  totalParsed: number;
}

const MOD_PASSCODE_SESSION_KEY = 'tedx_mod_passcode';

/**
 * Mock poll data for demo / offline mode.
 * Only imported dynamically inside `if (IS_MOCK)` blocks.
 */
async function loadMockPolls() {
  const { MOCK_POLLS_DATA } = await import('@/mocks/polls');
  return MOCK_POLLS_DATA as unknown as AdminPollItem[];
}

async function loadMockLiveControl() {
  const { MOCK_LIVE_CONTROL } = await import('@/mocks/polls');
  return MOCK_LIVE_CONTROL;
}

async function invokeModApi<T = any>(
  action: string,
  payload?: Record<string, unknown>,
  passcodeOverride?: string,
  idempotencyKey?: string
): Promise<{ success: boolean; data?: T; error?: string }> {
  const passcode = passcodeOverride ?? ModService.getStoredPasscode();
  try {
    const { data, error } = await supabase.functions.invoke('mod-api', {
      body: { action, payload },
      headers: {
        'x-mod-passcode': passcode,
        ...(idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {}),
      },
    });

    if (error) {
      return { success: false, error: error.message };
    }
    if (data && data.success === false) {
      return { success: false, error: data.error || 'Operation failed.' };
    }
    return { success: true, data: data as T };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Organizer API request failed.' };
  }
}

export const ModService = {
  getStoredPasscode: (): string => {
    try {
      return sessionStorage.getItem(MOD_PASSCODE_SESSION_KEY) || '';
    } catch {
      return '';
    }
  },

  clearPasscode: (): void => {
    try {
      sessionStorage.removeItem(MOD_PASSCODE_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  },

  /**
   * Verify organizer passcode against mod-api Edge Function in production,
   * or demo passcode in offline preview.
   */
  verifyPasscode: async (rawPin: string): Promise<{ success: boolean; error?: string }> => {
    const pin = rawPin.trim();
    if (!pin) return { success: false, error: 'Passcode is required.' };

    if (!isConfiguredWithProductionSupabase()) {
      if (pin === 'tedx2026' || pin === 'admin') {
        try {
          sessionStorage.setItem(MOD_PASSCODE_SESSION_KEY, pin);
        } catch {}
        return { success: true };
      }
      return { success: false, error: 'Invalid passcode. Try "tedx2026" or "admin".' };
    }

    const res = await invokeModApi('verify_passcode', undefined, pin);
    if (res.success) {
      try {
        sessionStorage.setItem(MOD_PASSCODE_SESSION_KEY, pin);
      } catch {}
      return { success: true };
    }
    return {
      success: false,
      error:
        res.error ||
        'Invalid organizer passcode. Set MOD_CONSOLE_PASSCODE in your Supabase edge function env.',
    };
  },

  /**
   * Fetch all polls for Organizer Control Panel
   */
  getAdminPolls: async (): Promise<AdminPollItem[]> => {
    if (!isConfiguredWithProductionSupabase()) {
      return loadMockPolls();
    }

    const res = await invokeModApi<{ polls: AdminPollItem[] }>('get_polls');
    return res.success && res.data?.polls ? res.data.polls : [];
  },

  /**
   * Create a new poll with an auto-generated unique 4-digit room code
   */
  createPoll: async (
    question: string,
    optionsText: string[],
    triggerHomeBanner: boolean = false
  ): Promise<{ success: boolean; poll?: Poll; error?: string }> => {
    const options = optionsText
      .filter((t) => t.trim().length > 0)
      .map((text, idx) => ({
        id: `opt_${idx + 1}`,
        text: text.trim(),
      }));

    if (options.length < 2) {
      return { success: false, error: 'At least 2 options are required.' };
    }

    if (!isConfiguredWithProductionSupabase()) {
      const roomCode = Math.floor(1000 + Math.random() * 9000).toString();
      const mockPoll: AdminPollItem = {
        id: `poll_${Date.now()}`,
        room_code: roomCode,
        question: question.trim(),
        options,
        status: 'draft',
        trigger_home_banner: triggerHomeBanner,
        created_at: new Date().toISOString(),
        total_votes: 0,
        counts: options.reduce((acc, opt) => ({ ...acc, [opt.id]: 0 }), {}),
      };
      return { success: true, poll: mockPoll };
    }

    const res = await invokeModApi<{ poll: AdminPollItem }>('create_poll', {
      question: question.trim(),
      options,
      trigger_home_banner: triggerHomeBanner,
    });
    return { success: res.success, poll: res.data?.poll, error: res.error };
  },

  /**
   * Update poll status ('draft' | 'open' | 'closed') and home banner flag
   */
  updatePollStatus: async (
    pollId: string,
    status: 'draft' | 'open' | 'closed',
    triggerHomeBanner?: boolean
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isConfiguredWithProductionSupabase()) {
      return { success: true };
    }

    const res = await invokeModApi('update_poll_status', {
      poll_id: pollId,
      status,
      trigger_home_banner: triggerHomeBanner,
    });
    return { success: res.success, error: res.error };
  },

  /**
   * Delete poll
   */
  deletePoll: async (pollId: string): Promise<{ success: boolean; error?: string }> => {
    if (!isConfiguredWithProductionSupabase()) {
      return { success: true };
    }

    const res = await invokeModApi('delete_poll', { poll_id: pollId });
    return { success: res.success, error: res.error };
  },

  /**
   * Reset all votes for a poll (Dry run cleanup)
   */
  resetPollVotes: async (pollId: string): Promise<{ success: boolean; error?: string }> => {
    if (!isConfiguredWithProductionSupabase()) {
      return { success: true };
    }

    const res = await invokeModApi('reset_poll_votes', { poll_id: pollId });
    return { success: res.success, error: res.error };
  },

  /**
   * Get Live Stage Delay & Announcement state
   */
  getLiveControl: async (): Promise<{ delay_minutes: number; live_banner_message: string | null }> => {
    if (!isConfiguredWithProductionSupabase()) {
      return loadMockLiveControl();
    }

    try {
      const { data } = await (supabase.from('live_control') as any)
        .select('delay_minutes, live_banner_message')
        .eq('id', 1)
        .single();

      return {
        delay_minutes: data?.delay_minutes ?? 0,
        live_banner_message: data?.live_banner_message ?? null,
      };
    } catch {
      return { delay_minutes: 0, live_banner_message: null };
    }
  },

  /**
   * Update Live Stage Delay offset and announcement banner
   */
  updateLiveControl: async (
    delayMinutes: number,
    bannerMessage?: string | null
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isConfiguredWithProductionSupabase()) {
      return { success: true };
    }

    const res = await invokeModApi('update_live_control', {
      delay_minutes: delayMinutes,
      live_banner_message: bannerMessage,
    });
    return { success: res.success, error: res.error };
  },

  /**
   * Dispatch Push Broadcast via Supabase Edge Function
   */
  sendPushBroadcast: async (
    title: string,
    body: string
  ): Promise<{ success: boolean; delivered?: number; error?: string }> => {
    if (!title.trim() || !body.trim()) {
      return { success: false, error: 'Title and body are required.' };
    }

    if (!isConfiguredWithProductionSupabase()) {
      return { success: true, delivered: 1250 };
    }

    try {
      const { data, error } = await supabase.functions.invoke('send-push-broadcast', {
        body: { title: title.trim(), body: body.trim() },
        headers: { 'x-mod-passcode': ModService.getStoredPasscode() },
      });

      if (error) {
        return { success: false, error: error.message };
      }
      if (data && data.success === false) {
        return { success: false, error: data.error || 'Push dispatch failed.' };
      }

      return { success: true, delivered: data?.deliveredCount || 0 };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Push dispatch failed.' };
    }
  },

  /**
   * Get push broadcast history from database (or demo store)
   */
  getPushHistory: async (): Promise<PushBroadcastHistoryItem[]> => {
    if (!isConfiguredWithProductionSupabase()) {
      return MOCK_PUSH_HISTORY;
    }

    const res = await invokeModApi<{ history: any[] }>('get_push_history');
    if (!res.success || !res.data?.history) return [];

    return res.data.history.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      sent_at: row.created_at,
      delivered: row.delivered_count ?? 0,
    }));
  },

  /**
   * Find poll by room code (used by Stage Projector and Moderator)
   */
  getPollByRoomCode: async (roomCode: string): Promise<AdminPollItem | null> => {
    const code = roomCode.trim().toUpperCase();
    if (!isConfiguredWithProductionSupabase()) {
      return loadMockPolls().then((polls) => {
        const found = polls.find((p) => p.room_code.toUpperCase() === code);
        return found ? { ...found } : null;
      });
    }

    try {
      const { data, error } = await (supabase.from('polls') as any)
        .select('*')
        .eq('room_code', code)
        .single();

      if (error || !data) return null;
      return {
        id: data.id,
        room_code: data.room_code,
        question: data.question,
        options: data.options,
        status: data.status,
        trigger_home_banner: data.trigger_home_banner,
        created_at: data.created_at,
      };
    } catch {
      return null;
    }
  },

  /**
   * Simulate +1 vote for dry runs and rehearsals (works in both demo & production)
   */
  simulateVote: async (
    pollId: string,
    optionId?: string
  ): Promise<{ success: boolean; total_votes?: number; counts?: Record<string, number> }> => {
    if (!isConfiguredWithProductionSupabase()) {
      return loadMockPolls().then((polls) => {
        const poll = polls.find((p) => p.id === pollId);
        if (!poll) return { success: false };

        if (!poll.counts) {
          poll.counts = poll.options.reduce((acc, opt) => ({ ...acc, [opt.id]: 0 }), {});
        }

        const targetOptId = optionId || poll.options[Math.floor(Math.random() * poll.options.length)].id;
        poll.counts[targetOptId] = (poll.counts[targetOptId] || 0) + 1;
        poll.total_votes = (poll.total_votes || 0) + 1;

        return { success: true, total_votes: poll.total_votes, counts: { ...poll.counts } };
      });
    }

    const res = await invokeModApi<{ total_votes: number; counts: Record<string, number> }>(
      'simulate_vote',
      { poll_id: pollId, option_id: optionId }
    );
    return {
      success: res.success,
      total_votes: res.data?.total_votes,
      counts: res.data?.counts,
    };
  },

  /**
   * Robust CSV Parser for Eventora Participant Exports
   */
  parseEventoraCSV: (csvContent: string): CSVParseResult => {
    const lines = csvContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length < 2) {
      return { validRows: [], errors: ['CSV file must contain a header and at least one data row.'], totalParsed: 0 };
    }

    const parseLine = (line: string): string[] => {
      const result: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"' || char === "'") {
          inQuotes = !inQuotes;
        } else if ((char === ',' || char === '\t' || char === ';') && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      result.push(current.trim());
      return result;
    };

    const header = parseLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, '_'));

    const emailIdx = header.findIndex((h) => h.includes('email'));
    const nameIdx = header.findIndex((h) => h.includes('name') || h.includes('attendee'));
    const qrIdx = header.findIndex((h) => h.includes('qr') || h.includes('barcode') || h.includes('code') || h.includes('ticket_id'));
    const typeIdx = header.findIndex((h) => h.includes('type') || h.includes('tier') || h.includes('category'));
    const seatIdx = header.findIndex((h) => h.includes('seat') || h.includes('row'));
    const orderIdx = header.findIndex((h) => h.includes('order'));

    if (emailIdx === -1) {
      return { validRows: [], errors: ['Could not find an Email column in CSV header.'], totalParsed: 0 };
    }

    const validRows: CSVParseResult['validRows'] = [];
    const errors: string[] = [];

    for (let r = 1; r < lines.length; r++) {
      const row = parseLine(lines[r]);
      const email = (row[emailIdx] || '').trim().toLowerCase();
      if (!email || !email.includes('@')) {
        errors.push(`Row ${r + 1}: Missing or invalid email (${row[emailIdx] || 'empty'})`);
        continue;
      }

      const name = nameIdx !== -1 && row[nameIdx] ? row[nameIdx] : email.split('@')[0];
      const ticketType = typeIdx !== -1 && row[typeIdx] ? row[typeIdx] : 'General Admission';
      const qrPayload =
        qrIdx !== -1 && row[qrIdx]
          ? row[qrIdx]
          : `EVENTORA:TEDX2026:${email.toUpperCase()}:TKT-${r}`;
      const seatInfo = seatIdx !== -1 && row[seatIdx] ? row[seatIdx] : undefined;
      const orderId = orderIdx !== -1 && row[orderIdx] ? row[orderIdx] : undefined;

      validRows.push({
        attendee_email: email,
        attendee_name: name,
        ticket_type: ticketType,
        qr_payload: qrPayload,
        eventora_ticket_id: qrPayload,
        eventora_order_id: orderId,
        seat_info: seatInfo,
      });
    }

    return {
      validRows,
      errors,
      totalParsed: lines.length - 1,
    };
  },

  /**
   * Bulk Upsert Eventora Tickets in Batches via mod-api Edge Function
   */
  bulkUpsertTickets: async (
    tickets: CSVParseResult['validRows'],
    onProgress?: (processed: number, total: number) => void
  ): Promise<{ success: boolean; insertedCount: number; error?: string }> => {
    if (tickets.length === 0) {
      return { success: false, insertedCount: 0, error: 'No valid tickets to import.' };
    }

    if (!isConfiguredWithProductionSupabase()) {
      return { success: true, insertedCount: tickets.length };
    }

    const BATCH_SIZE = 100;
    let totalProcessed = 0;

    for (let i = 0; i < tickets.length; i += BATCH_SIZE) {
      const batch = tickets.slice(i, i + BATCH_SIZE);
      const res = await invokeModApi<{ insertedCount: number }>('bulk_upsert_tickets', {
        tickets: batch,
      });

      if (!res.success) {
        return { success: false, insertedCount: totalProcessed, error: res.error || 'Ticket import failed.' };
      }

      totalProcessed += batch.length;
      if (onProgress) onProgress(totalProcessed, tickets.length);
    }

    return { success: true, insertedCount: totalProcessed };
  },
};
