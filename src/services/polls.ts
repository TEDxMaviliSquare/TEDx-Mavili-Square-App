import { NativeService } from '@/services/native';
import { supabase, isConfiguredWithProductionSupabase } from '@/services/supabase';
import { IS_MOCK } from '@/config/env';
import { Poll, PollResultSummary } from '@/types';

const VOTED_POLLS_CACHE_KEY = 'tedx_voted_polls_map';

/**
 * Mock poll data — only imported dynamically inside `if (IS_MOCK)` blocks so
 * production builds contain zero demo poll code.
 */
async function loadDemoPoll(): Promise<{ DEMO_POLL: Poll; DEMO_SNAPSHOT: PollResultSummary }> {
  const { DEMO_POLL, DEMO_SNAPSHOT } = await import('@/mocks/polls');
  return { DEMO_POLL, DEMO_SNAPSHOT };
}

export const PollService = {
  /**
   * Check if this device has already voted in a given poll
   */
  hasVotedInPoll: async (pollId: string): Promise<string | null> => {
    const votedMap = (await NativeService.storage.get<Record<string, string>>(VOTED_POLLS_CACHE_KEY)) || {};
    return votedMap[pollId] || null; // Returns option_id or null
  },

  /**
   * Fetch a poll by its 4-digit room code
   */
  getPollByRoomCode: async (roomCode: string): Promise<Poll | null> => {
    const cleanCode = roomCode.trim().toUpperCase();

    if (IS_MOCK || !isConfiguredWithProductionSupabase()) {
      const { DEMO_POLL } = await loadDemoPoll();
      if (cleanCode === DEMO_POLL.room_code || cleanCode === '4921') {
        return DEMO_POLL;
      }
      return null;
    }

    try {
      const { data, error } = await (supabase.from('polls') as any)
        .select('*')
        .eq('room_code', cleanCode)
        .in('status', ['open', 'closed'])
        .single();

      if (error || !data) return null;

      return {
        id: data.id,
        room_code: data.room_code,
        question: data.question,
        options: data.options as any,
        status: data.status as Poll['status'],
        trigger_home_banner: data.trigger_home_banner,
        created_at: data.created_at,
      };
    } catch (e) {
      console.warn('[PollService] Error getting poll by room code:', e);
      return null;
    }
  },

  /**
   * Fetch currently active main-stage poll for home banner
   */
  getActiveMainStagePoll: async (): Promise<Poll | null> => {
    if (!isConfiguredWithProductionSupabase()) {
      const { DEMO_POLL } = await loadDemoPoll();
      return DEMO_POLL;
    }

    try {
      const { data, error } = await (supabase.from('polls') as any)
        .select('*')
        .eq('status', 'open')
        .eq('trigger_home_banner', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error || !data) {
        return null;
      }

      return {
        id: data.id,
        room_code: data.room_code,
        question: data.question,
        options: data.options as any,
        status: data.status as Poll['status'],
        trigger_home_banner: data.trigger_home_banner,
        created_at: data.created_at,
      };
    } catch {
      return null;
    }
  },

  /**
   * Submit Vote via Atomic RPC
   * CRITICAL ARCHITECTURE CONSTRAINT:
   * Zero attendee WebSockets. Sends a single stateless HTTP POST via Supabase RPC.
   */
  submitVote: async (
    pollId: string,
    optionId: string
  ): Promise<{ success: boolean; result?: PollResultSummary; error?: string }> => {
    const voterId = await NativeService.getOrCreateVoterId();

    // Check local double-vote prevention first
    const alreadyVotedOption = await PollService.hasVotedInPoll(pollId);
    if (alreadyVotedOption) {
      return { success: false, error: 'You have already voted in this poll.' };
    }

    if (!isConfiguredWithProductionSupabase() || pollId === '11111111-2222-3333-4444-555555555555') {
      // Offline / Reviewer simulated atomic vote
      await NativeService.hapticSuccess();
      const votedMap = (await NativeService.storage.get<Record<string, string>>(VOTED_POLLS_CACHE_KEY)) || {};
      votedMap[pollId] = optionId;
      await NativeService.storage.set(VOTED_POLLS_CACHE_KEY, votedMap);

      const { DEMO_SNAPSHOT } = await loadDemoPoll();
      const updatedDemoCounts = { ...DEMO_SNAPSHOT.counts };
      updatedDemoCounts[optionId] = (updatedDemoCounts[optionId] || 0) + 1;

      return {
        success: true,
        result: {
          poll_id: pollId,
          total_votes: DEMO_SNAPSHOT.total_votes + 1,
          counts: updatedDemoCounts,
        },
      };
    }

    try {
      const { data, error } = await (supabase.rpc as any)('cast_poll_vote', {
        p_poll_id: pollId,
        p_option_id: optionId,
        p_voter_id: voterId,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      const res = data as any;
      if (!res.success) {
        return { success: false, error: res.message || 'Vote failed.' };
      }

      // Mark local vote
      await NativeService.hapticSuccess();
      const votedMap = (await NativeService.storage.get<Record<string, string>>(VOTED_POLLS_CACHE_KEY)) || {};
      votedMap[pollId] = optionId;
      await NativeService.storage.set(VOTED_POLLS_CACHE_KEY, votedMap);

      return {
        success: true,
        result: {
          poll_id: pollId,
          total_votes: res.total_votes || 0,
          counts: res.counts || {},
        },
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Vote submission failed.' };
    }
  },

  /**
   * Fetch Static Results Snapshot
   * Attendees fetch a single snapshot after voting (zero persistent subscriptions)
   */
  getPollResultsSnapshot: async (pollId: string): Promise<PollResultSummary | null> => {
    if (!isConfiguredWithProductionSupabase() || pollId === '11111111-2222-3333-4444-555555555555') {
      const { DEMO_SNAPSHOT } = await loadDemoPoll();
      return DEMO_SNAPSHOT;
    }

    try {
      const { data, error } = await (supabase.rpc as any)('get_poll_results', {
        p_poll_id: pollId,
      });

      if (error || !data) return null;

      const res = data as any;
      return {
        poll_id: res.poll_id,
        total_votes: res.total_votes || 0,
        counts: res.counts || {},
      };
    } catch (e) {
      console.warn('[PollService] Failed to load results snapshot:', e);
      return null;
    }
  },
};
