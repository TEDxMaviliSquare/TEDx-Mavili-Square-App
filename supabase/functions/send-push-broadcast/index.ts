import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import { corsHeaders } from '../_shared/cors.ts';

interface BroadcastPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

/**
 * Mint an OAuth2 access token for FCM HTTP v1 using a Firebase Service Account
 * and Deno's native Web Crypto API (RS256 JWT assertion).
 */
async function getFcmV1AccessToken(sa: FirebaseServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claimSet = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };

  const base64Url = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const unsignedJwt = `${base64Url(header)}.${base64Url(claimSet)}`;

  const pemBody = sa.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binaryDer = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    binaryDer.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsignedJwt)
  );

  const encodedSig = btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const assertion = `${unsignedJwt}.${encodedSig}`;

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  const tokenJson = await tokenResp.json();
  if (!tokenResp.ok || !tokenJson.access_token) {
    throw new Error(`OAuth token exchange failed: ${JSON.stringify(tokenJson)}`);
  }

  return tokenJson.access_token;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const modPasscode = Deno.env.get('MOD_CONSOLE_PASSCODE');
    const saJsonRaw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON');

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Supabase environment variables are not configured.');
    }

    // Verify caller has valid organizer passcode
    const providedPasscode = req.headers.get('x-mod-passcode') ?? '';
    if (!modPasscode || providedPasscode !== modPasscode) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized: Invalid organizer passcode.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const payload: BroadcastPayload = await req.json();

    if (!payload.title?.trim() || !payload.body?.trim()) {
      return new Response(
        JSON.stringify({ success: false, error: 'Title and body are required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: tokensData, error: tokensError } = await supabase
      .from('device_tokens')
      .select('id, token, platform');

    if (tokensError) {
      throw new Error(`Failed to fetch device tokens: ${tokensError.message}`);
    }

    const deviceTokens = tokensData || [];
    let deliveredCount = 0;
    let failedCount = 0;
    const tokensToRemove: string[] = [];

    if (deviceTokens.length > 0 && saJsonRaw) {
      const sa: FirebaseServiceAccount = JSON.parse(saJsonRaw);
      const accessToken = await getFcmV1AccessToken(sa);
      const fcmUrl = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

      for (const device of deviceTokens) {
        try {
          const fcmResponse = await fetch(fcmUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              message: {
                token: device.token,
                notification: {
                  title: payload.title.trim(),
                  body: payload.body.trim(),
                },
                data: payload.data || {},
                android: {
                  priority: 'HIGH',
                  notification: { sound: 'default' },
                },
                apns: {
                  payload: {
                    aps: { sound: 'default', badge: 1 },
                  },
                },
              },
            }),
          });

          if (fcmResponse.ok) {
            deliveredCount++;
          } else {
            failedCount++;
            const errJson = await fcmResponse.json().catch(() => ({}));
            const fcmErrCode = errJson?.error?.details?.[0]?.errorCode || errJson?.error?.status;
            if (fcmErrCode === 'UNREGISTERED' || fcmErrCode === 'INVALID_ARGUMENT') {
              tokensToRemove.push(device.id);
            }
          }
        } catch (fcmErr) {
          failedCount++;
          console.warn(`[PushBroadcast] Error dispatching to token ${device.id}:`, fcmErr);
        }
      }
    } else if (deviceTokens.length > 0 && !saJsonRaw) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'FIREBASE_SERVICE_ACCOUNT_JSON secret is not configured in Supabase Edge Functions.',
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (tokensToRemove.length > 0) {
      await supabase.from('device_tokens').delete().in('id', tokensToRemove);
    }

    // Persist broadcast record to push_broadcasts log
    const { data: logRow } = await supabase
      .from('push_broadcasts')
      .insert({
        title: payload.title.trim(),
        body: payload.body.trim(),
        delivered_count: deliveredCount,
        failed_count: failedCount,
        total_targeted: deviceTokens.length,
      })
      .select()
      .single();

    return new Response(
      JSON.stringify({
        success: true,
        deliveredCount,
        failedCount,
        prunedExpiredCount: tokensToRemove.length,
        totalRegistered: deviceTokens.length,
        broadcast: logRow || null,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('[send-push-broadcast] Error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Push broadcast failed.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
