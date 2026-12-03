import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import { corsHeaders } from '../_shared/cors.ts';

/**
 * Organizer Console (/mod) Backend API
 * Authenticates via MOD_CONSOLE_PASSCODE secret or Supabase Admin JWT,
 * then executes privileged operations using SUPABASE_SERVICE_ROLE_KEY.
 */
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const modPasscode = Deno.env.get('MOD_CONSOLE_PASSCODE');

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Supabase environment variables are not configured.');
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Authenticate caller: require MOD_CONSOLE_PASSCODE header (fail closed if unset)
    const providedPasscode = req.headers.get('x-mod-passcode') ?? '';
    if (!modPasscode || providedPasscode !== modPasscode) {
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid or missing organizer passcode.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { action, payload } = await req.json();

    switch (action) {
      case 'verify_passcode': {
        return jsonResponse({ success: true });
      }

      case 'get_polls': {
        const { data: polls, error } = await supabase
          .from('polls')
          .select('*')
          .order('created_at', { ascending: false });

        if (error) throw error;

        // Fetch vote counts for all polls
        const enriched = await Promise.all(
          (polls || []).map(async (poll: any) => {
            const { data: votes } = await supabase
              .from('poll_votes')
              .select('option_id')
              .eq('poll_id', poll.id);

            const counts: Record<string, number> = {};
            (poll.options || []).forEach((o: any) => {
              counts[o.id] = 0;
            });
            (votes || []).forEach((v: any) => {
              counts[v.option_id] = (counts[v.option_id] || 0) + 1;
            });

            return {
              ...poll,
              total_votes: votes?.length || 0,
              counts,
            };
          })
        );

        return jsonResponse({ success: true, polls: enriched });
      }

      case 'create_poll': {
        const { question, options, trigger_home_banner } = payload || {};
        if (!question || !Array.isArray(options) || options.length < 2) {
          return jsonResponse({ success: false, error: 'Question and at least 2 options are required.' }, 400);
        }

        // Generate unique 4-digit room code
        let roomCode = '';
        for (let attempt = 0; attempt < 10; attempt++) {
          const candidate = Math.floor(1000 + Math.random() * 9000).toString();
          const { data: existing } = await supabase
            .from('polls')
            .select('id')
            .eq('room_code', candidate)
            .maybeSingle();
          if (!existing) {
            roomCode = candidate;
            break;
          }
        }
        if (!roomCode) {
          return jsonResponse({ success: false, error: 'Could not allocate unique room code.' }, 500);
        }

        const { data, error } = await supabase
          .from('polls')
          .insert({
            room_code: roomCode,
            question: question.trim(),
            options,
            status: 'draft',
            trigger_home_banner: Boolean(trigger_home_banner),
          })
          .select()
          .single();

        if (error) throw error;
        return jsonResponse({ success: true, poll: { ...data, total_votes: 0, counts: {} } });
      }

      case 'update_poll_status': {
        const { poll_id, status, trigger_home_banner } = payload || {};
        const updateData: Record<string, unknown> = {
          status,
          updated_at: new Date().toISOString(),
        };
        if (typeof trigger_home_banner === 'boolean') {
          updateData.trigger_home_banner = trigger_home_banner;
        }

        const { error } = await supabase.from('polls').update(updateData).eq('id', poll_id);
        if (error) throw error;
        return jsonResponse({ success: true });
      }

      case 'reset_poll_votes': {
        const { poll_id } = payload || {};
        const { error } = await supabase.from('poll_votes').delete().eq('poll_id', poll_id);
        if (error) throw error;
        return jsonResponse({ success: true });
      }

      case 'delete_poll': {
        const { poll_id } = payload || {};
        const { error } = await supabase.from('polls').delete().eq('id', poll_id);
        if (error) throw error;
        return jsonResponse({ success: true });
      }

      case 'simulate_vote': {
        const { poll_id, option_id } = payload || {};
        const { data: poll, error: pollErr } = await supabase
          .from('polls')
          .select('id, options')
          .eq('id', poll_id)
          .single();

        if (pollErr || !poll) {
          return jsonResponse({ success: false, error: 'Poll not found.' }, 404);
        }

        const opts = poll.options as Array<{ id: string }>;
        const targetOptionId = option_id || opts[Math.floor(Math.random() * opts.length)].id;
        const syntheticVoterId = `sim_${crypto.randomUUID()}`;

        const { error: insertErr } = await supabase.from('poll_votes').insert({
          poll_id,
          option_id: targetOptionId,
          voter_id: syntheticVoterId,
        });

        if (insertErr) throw insertErr;

        const { data: summary } = await supabase.rpc('get_poll_results', { p_poll_id: poll_id });
        return jsonResponse({
          success: true,
          total_votes: summary?.total_votes || 0,
          counts: summary?.counts || {},
        });
      }

      case 'update_live_control': {
        const { delay_minutes, live_banner_message } = payload || {};
        const updateData: Record<string, unknown> = {
          id: 1,
          delay_minutes: Number(delay_minutes) || 0,
          updated_at: new Date().toISOString(),
        };
        if (typeof live_banner_message !== 'undefined') {
          updateData.live_banner_message = live_banner_message || null;
        }

        const { error } = await supabase.from('live_control').upsert(updateData, { onConflict: 'id' });
        if (error) throw error;
        return jsonResponse({ success: true });
      }

      case 'bulk_upsert_tickets': {
        const { tickets } = payload || {};
        if (!Array.isArray(tickets) || tickets.length === 0) {
          return jsonResponse({ success: false, error: 'No tickets provided.' }, 400);
        }

        const rows = tickets.map((t: any) => ({
          attendee_email: String(t.attendee_email).trim().toLowerCase(),
          attendee_name: String(t.attendee_name).trim(),
          ticket_type: t.ticket_type || 'General Admission',
          qr_payload: t.qr_payload,
          eventora_ticket_id: t.eventora_ticket_id || t.qr_payload,
          eventora_order_id: t.eventora_order_id || null,
          seat_info: t.seat_info || null,
          status: 'valid',
          updated_at: new Date().toISOString(),
        }));

        const { error } = await supabase
          .from('tickets')
          .upsert(rows, { onConflict: 'eventora_ticket_id' });

        if (error) throw error;
        return jsonResponse({ success: true, insertedCount: rows.length });
      }

      case 'get_push_history': {
        const { data, error } = await supabase
          .from('push_broadcasts')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(25);

        if (error) throw error;
        return jsonResponse({ success: true, history: data || [] });
      }

      default:
        return jsonResponse({ success: false, error: `Unknown action: ${action}` }, 400);
    }
  } catch (err: any) {
    console.error('[mod-api] Error:', err);
    return jsonResponse({ success: false, error: err?.message || 'Internal server error.' }, 500);
  }
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

