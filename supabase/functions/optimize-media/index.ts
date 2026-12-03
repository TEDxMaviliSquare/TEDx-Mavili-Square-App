import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';
import { corsHeaders } from '../_shared/cors.ts';
import { resize } from 'https://esm.sh/@jsquash/resize@0.2.1';
import { encodeWebP } from 'https://esm.sh/@jsquash/webp@0.2.1';

interface OptimizeRequest {
  sourceUrl: string;
  bucketPath: string;
  preset: 'avatar' | 'bts' | 'sponsor';
}

interface OptimizeResponse {
  success: boolean;
  publicUrl?: string;
  error?: string;
}

/**
 * Normalize Google Drive sharing URLs to direct download URLs.
 */
function normalizeGoogleDriveUrl(url: string): string {
  const driveIdMatch = url.match(
    /(?:drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)|drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+))/
  );
  if (driveIdMatch) {
    const fileId = driveIdMatch[1] || driveIdMatch[2];
    return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }
  return url;
}

/**
 * Compute a deterministic hash from a string for dedup file naming.
 */
async function hashString(str: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  const hex = Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hex.substring(0, 8);
}

/**
 * Preset configuration for image optimization.
 */
const PRESETS: Record<'avatar' | 'bts' | 'sponsor', { maxWidth: number; maxHeight?: number; lossless: boolean; quality: number }> = {
  avatar: { maxWidth: 400, maxHeight: 400, lossless: false, quality: 80 },
  bts: { maxWidth: 1080, lossless: false, quality: 80 },
  sponsor: { maxWidth: 500, lossless: true, quality: 100 },
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Supabase environment variables are not configured.');
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const body: OptimizeRequest = await req.json();

    const { sourceUrl, bucketPath, preset } = body;

    if (!sourceUrl || !bucketPath || !preset) {
      return new Response(
        JSON.stringify({ success: false, error: 'sourceUrl, bucketPath, and preset are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!['avatar', 'bts', 'sponsor'].includes(preset)) {
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid preset. Must be avatar, bts, or sponsor.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const presetConfig = PRESETS[preset];

    // Deduplication: check if file already exists in the bucket
    const { data: existingFile } = await supabase.storage
      .from('event-media')
      .list('', { search: bucketPath });

    if (existingFile && existingFile.length > 0) {
      const publicUrl = supabase.storage.from('event-media').getPublicUrl(bucketPath).data.publicUrl;
      return new Response(
        JSON.stringify({ success: true, publicUrl, deduped: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Normalize Google Drive URLs
    const downloadUrl = normalizeGoogleDriveUrl(sourceUrl);

    // Download the source image
    const imageResponse = await fetch(downloadUrl);
    if (!imageResponse.ok) {
      throw new Error(`Failed to download image: ${imageResponse.status}`);
    }

    const imageBytes = await imageResponse.arrayBuffer();
    const imageBuffer = new Uint8Array(imageBytes);

    // Detect SVG passthrough for sponsor preset
    const isSvg = sourceUrl.toLowerCase().endsWith('.svg') || imageResponse.headers.get('content-type')?.includes('image/svg+xml');

    let outputBuffer: Uint8Array;

    if (isSvg && preset === 'sponsor') {
      // Pass SVG through untouched
      outputBuffer = imageBuffer;
    } else {
      // Decode the source image
      const img = await resize.decode(imageBuffer);

      // Calculate target dimensions preserving aspect ratio
      let targetWidth = img.width;
      let targetHeight = img.height;

      if (img.width > presetConfig.maxWidth) {
        targetWidth = presetConfig.maxWidth;
        targetHeight = Math.round((img.height * presetConfig.maxWidth) / img.width);
      }

      if (presetConfig.maxHeight && targetHeight > presetConfig.maxHeight) {
        targetHeight = presetConfig.maxHeight;
        targetWidth = Math.round((img.width * presetConfig.maxHeight) / img.height);
      }

      // Resize
      const resized = await resize.resize(img, {
        width: targetWidth,
        height: targetHeight,
        fit: 'inside',
      });

      // Encode as WebP
      if (presetConfig.lossless) {
        outputBuffer = await encodeWebP(resized, { lossless: true, quality: 100 });
      } else {
        outputBuffer = await encodeWebP(resized, { quality: presetConfig.quality });
      }
    }

    // Upload to Supabase Storage
    const { error: uploadError } = await supabase.storage
      .from('event-media')
      .upload(bucketPath, outputBuffer, {
        contentType: 'image/webp',
        cacheControl: '31536000', // 1 year
        upsert: false,
      });

    if (uploadError) {
      throw new Error(`Failed to upload image: ${uploadError.message}`);
    }

    const publicUrl = supabase.storage.from('event-media').getPublicUrl(bucketPath).data.publicUrl;

    return new Response(
      JSON.stringify({ success: true, publicUrl, deduped: false }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('[optimize-media] Error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Image optimization failed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
