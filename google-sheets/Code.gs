/**
 * ============================================================================
 * Official TEDx Companion App - Google Sheets CMS Pipeline
 * Adds custom menu: "TEDx App -> �??? Publish to Live App"
 * Validates HH:MM formats, stages, and types before dispatching atomic JSON
 * to the Supabase sync-cms Edge Function with shared secret authentication.
 * All image URLs (speaker photos, BTS photos) are optimized via the
 * optimize-media Edge Function (WebP compression) before sync.
 * ============================================================================
 */

function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('TEDx App')
    .addItem('�??? Publish to Live App', 'publishToLiveApp')
    .addSeparator()
    .addItem('�??? Configure Sync Settings', 'configureSettings')
    .addToUi();
}

/**
 * Configure target Supabase Edge Function URL & Secret Key
 */
function configureSettings() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();

  const currentUrl = props.getProperty('SUPABASE_CMS_URL') || 'https://<your-project>.supabase.co/functions/v1/sync-cms';
  const currentSecret = props.getProperty('CMS_SYNC_SECRET') || '';
  const currentOptimizeUrl = props.getProperty('OPTIMIZE_MEDIA_URL') || 'https://<your-project>.supabase.co/functions/v1/optimize-media';

  const urlResponse = ui.prompt(
    '1. Supabase Edge Function URL',
    'Enter the sync-cms endpoint URL:\nCurrently: ' + currentUrl,
    ui.ButtonSet.OK_CANCEL
  );

  if (urlResponse.getSelectedButton() !== ui.Button.OK) return;
  const newUrl = urlResponse.getResponseText().trim();
  if (newUrl) props.setProperty('SUPABASE_CMS_URL', newUrl);

  const secretResponse = ui.prompt(
    '2. Shared Secret (CMS_SYNC_SECRET)',
    'Enter the shared secret matching your Supabase environment:\nCurrently: ' + (currentSecret ? '�?�?�?�?�?�?�?�?' : 'Not set'),
    ui.ButtonSet.OK_CANCEL
  );

  if (secretResponse.getSelectedButton() !== ui.Button.OK) return;
  const newSecret = secretResponse.getResponseText().trim();
  if (newSecret) props.setProperty('CMS_SYNC_SECRET', newSecret);

  const optimizeUrlResponse = ui.prompt(
    '3. Optimize Media Edge Function URL',
    'Enter the optimize-media endpoint URL:\nCurrently: ' + currentOptimizeUrl,
    ui.ButtonSet.OK_CANCEL
  );

  if (optimizeUrlResponse.getSelectedButton() !== ui.Button.OK) return;
  const newOptimizeUrl = optimizeUrlResponse.getResponseText().trim();
  if (newOptimizeUrl) props.setProperty('OPTIMIZE_MEDIA_URL', newOptimizeUrl);

  ui.alert('�??? Settings saved successfully!');
}

/**
 * Call the optimize-media Edge Function to convert an image to WebP.
 * Returns the public URL of the optimized image, or the original URL on failure.
 */
async function optimizeImage(sourceUrl, preset) {
  const props = PropertiesService.getScriptProperties();
  const optimizeUrl = props.getProperty('OPTIMIZE_MEDIA_URL');
  const syncSecret = props.getProperty('CMS_SYNC_SECRET');

  if (!optimizeUrl || !syncSecret || !sourceUrl) {
    return sourceUrl;
  }

  try {
    // Derive a bucket path from the source URL for dedup
    const urlHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sourceUrl)
      .map((b) => ('0' + (b & 0xFF).toString(16)).slice(-2))
      .join('')
      .substring(0, 12);

    const presetDir = preset === 'avatar' ? 'speakers' : preset === 'bts' ? 'bts' : 'partners';
    const bucketPath = `${presetDir}/${urlHash}.webp`;

    const response = UrlFetchApp.fetch(optimizeUrl, {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-cms-secret': syncSecret,
      },
      payload: JSON.stringify({ sourceUrl, bucketPath, preset }),
      muteHttpExceptions: true,
    });

    const result = JSON.parse(response.getContentText());
    if (result.success && result.publicUrl) {
      return result.publicUrl;
    }
  } catch (e) {
    Logger.warn('[OptimizeMedia] Failed to optimize image: ' + e.toString());
  }

  return sourceUrl;
}

/**
 * Main Publish Workflow
 */
function publishToLiveApp() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();

  const syncUrl = props.getProperty('SUPABASE_CMS_URL');
  const syncSecret = props.getProperty('CMS_SYNC_SECRET');
  const optimizeUrl = props.getProperty('OPTIMIZE_MEDIA_URL');

  if (!syncUrl || !syncSecret) {
    ui.alert(
      '�??? Setup Required',
      'Please configure your Supabase URL and shared secret first via:\nTEDx App -> �??? Configure Sync Settings',
      ui.ButtonSet.OK
    );
    return;
  }

  if (!optimizeUrl) {
    ui.alert(
      '�??? Setup Required',
      'Please configure your Optimize Media URL first via:\nTEDx App -> �??? Configure Sync Settings',
      ui.ButtonSet.OK
    );
    return;
  }

  try {
    // -------------------------------------------------------------------------
    // 1. Validate & Parse 'Schedule' Tab
    // -------------------------------------------------------------------------
    const scheduleSheet = ss.getSheetByName('Schedule');
    if (!scheduleSheet) {
      throw new Error("Missing required sheet tab: 'Schedule'");
    }

    const scheduleData = scheduleSheet.getDataRange().getValues();
    if (scheduleData.length < 2) {
      throw new Error("'Schedule' tab must contain a header row and at least one item.");
    }

    const scheduleItems = [];
    const validStages = ['Main Stage', 'Workshops', 'Breaks', 'Performances'];
    const validTypes = ['talk', 'workshop', 'break', 'performance', 'panel'];
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

    // Columns: id(0), stage(1), start_time(2), end_time(3), type(4), title(5), speaker_name(6), speaker_tagline(7), bio(8), photo_url(9), is_visible(10)
    // Optional appended columns (11+): topic_tag(11), linkedin_url(12), instagram_url(13), website_url(14)
    for (let r = 1; r < scheduleData.length; r++) {
      const row = scheduleData[r];
      const rowNum = r + 1;

      const id = String(row[0] || '').trim();
      if (!id) continue; // Skip completely empty trailing rows

      const stage = String(row[1] || '').trim();
      if (!validStages.includes(stage)) {
        throw new Error(
          "Row " + rowNum + " in 'Schedule': Invalid stage '" + stage + "'. Must be one of: " + validStages.join(', ')
        );
      }

      // Format & validate start_time
      const startTime = formatHHMM(row[2]);
      if (!timeRegex.test(startTime)) {
        throw new Error(
          "Row " + rowNum + " in 'Schedule': Invalid start_time '" + row[2] + "'. Must be 24-hour HH:MM format (e.g. 09:30 or 14:00)."
        );
      }

      // Format & validate end_time
      const endTime = formatHHMM(row[3]);
      if (!timeRegex.test(endTime)) {
        throw new Error(
          "Row " + rowNum + " in 'Schedule': Invalid end_time '" + row[3] + "'. Must be 24-hour HH:MM format (e.g. 10:15 or 15:30)."
        );
      }

      const type = String(row[4] || '').trim().toLowerCase();
      if (!validTypes.includes(type)) {
        throw new Error(
          "Row " + rowNum + " in 'Schedule': Invalid type '" + row[4] + "'. Must be one of: " + validTypes.join(', ')
        );
      }

      const title = String(row[5] || '').trim();
      if (!title) {
        throw new Error("Row " + rowNum + " in 'Schedule': Title is required.");
      }

      // Optimize speaker photo via optimize-media Edge Function
      let photo_url = row[9] ? String(row[9]).trim() : null;
      if (photo_url) {
        photo_url = await optimizeImage(photo_url, 'avatar');
      }

      scheduleItems.push({
        id: id,
        stage: stage,
        start_time: startTime,
        end_time: endTime,
        type: type,
        title: title,
        speaker_name: row[6] ? String(row[6]).trim() : null,
        speaker_tagline: row[7] ? String(row[7]).trim() : null,
        bio: row[8] ? String(row[8]).trim() : null,
        photo_url: photo_url,
        is_visible: row[10] !== false && String(row[10]).toLowerCase() !== 'false',
        order_index: r,
        topic_tag: row[11] ? String(row[11]).trim() : null,
        linkedin_url: row[12] ? String(row[12]).trim() : null,
        instagram_url: row[13] ? String(row[13]).trim() : null,
        website_url: row[14] ? String(row[14]).trim() : null,
      });
    }

    // -------------------------------------------------------------------------
    // 2. Validate & Parse 'Featured_Talks' Tab (5 Bi-Weekly YouTube Talks)
    // -------------------------------------------------------------------------
    const talksSheet = ss.getSheetByName('Featured_Talks');
    if (!talksSheet) {
      throw new Error("Missing required sheet tab: 'Featured_Talks'");
    }

    const talksData = talksSheet.getDataRange().getValues();
    const featuredTalks = [];
    const seenLiveSlots = {};
    const ytRegex = /^(?:https?:\/\/)?(?:(?:www|m)\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})(?:[?&#\/].*)?$/i;

    // Columns: slot(0), youtube_url(1), curator_note(2), tag(3), title(4), speaker(5), status(6)
    for (let r = 1; r < talksData.length; r++) {
      const row = talksData[r];
      const rowNum = r + 1;

      const slotRaw = String(row[0] || '').trim();
      const youtubeUrl = String(row[1] || '').trim();
      if (!slotRaw && !youtubeUrl) continue; // Skip blank trailing rows

      const status = String(row[6] || '').trim().toLowerCase();
      if (status !== 'live') continue; // Ignore draft/inactive rows

      const slotNum = parseInt(slotRaw, 10);
      if (isNaN(slotNum) || slotNum < 1 || slotNum > 5) {
        throw new Error("Row " + rowNum + " in 'Featured_Talks': Slot must be 1 through 5.");
      }
      if (seenLiveSlots[slotNum]) {
        throw new Error("Row " + rowNum + " in 'Featured_Talks': Duplicate live slot " + slotNum + ".");
      }
      seenLiveSlots[slotNum] = true;

      if (!ytRegex.test(youtubeUrl)) {
        throw new Error("Row " + rowNum + " in 'Featured_Talks': Invalid YouTube URL '" + youtubeUrl + "'.");
      }

      featuredTalks.push({
        slot: slotNum,
        youtube_url: youtubeUrl,
        curator_note: row[2] ? String(row[2]).trim() : null,
        tag: row[3] ? String(row[3]).trim() : null,
        title: row[4] ? String(row[4]).trim() : null,
        speaker: row[5] ? String(row[5]).trim() : null,
        status: 'live',
      });
    }

    // -------------------------------------------------------------------------
    // 3. Validate & Parse 'Live_Control' Tab
    // -------------------------------------------------------------------------
    const liveSheet = ss.getSheetByName('Live_Control');
    if (!liveSheet) {
      throw new Error("Missing required sheet tab: 'Live_Control'");
    }

    const liveData = liveSheet.getDataRange().getValues();
    let delayMinutes = 0;
    let liveBanner = null;
    let ticketsLive = false;

    // Row 2: delay_minutes (Col A), live_banner_message (Col B), tickets_live (Col C, optional; for now pre-sales are on => false)
    if (liveData.length >= 2) {
      const parsedDelay = parseInt(liveData[1][0], 10);
      delayMinutes = isNaN(parsedDelay) ? 0 : parsedDelay;
      liveBanner = liveData[1][1] ? String(liveData[1][1]).trim() : null;
      ticketsLive = liveData[1][2] === true || String(liveData[1][2]).trim().toLowerCase() === 'true';
    }

    // -------------------------------------------------------------------------
    // 4. Dispatch Atomic JSON Payload via HTTP POST
    // -------------------------------------------------------------------------
    const payload = {
      schedule: scheduleItems,
      featured_talks: featuredTalks,
      live_control: {
        delay_minutes: delayMinutes,
        live_banner_message: liveBanner || null,
        tickets_live: ticketsLive,
      },
    };

    const options = {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-cms-secret': syncSecret,
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    };

    const response = UrlFetchApp.fetch(syncUrl, options);
    const statusCode = response.getResponseCode();
    const responseText = response.getContentText();

    if (statusCode >= 200 && statusCode < 300) {
      const result = JSON.parse(responseText);
      ui.alert(
        '�??? Published to Live App!',
        'Successfully synced to attendee phones:\n\n' +
          '�?? ' + scheduleItems.length + ' Schedule Sessions\n' +
          '�?? ' + btsPosts.length + ' BTS Posts\n' +
          '�?? Global Delay Offset: ' + (delayMinutes >= 0 ? '+' : '') + delayMinutes + ' minutes\n' +
          '�?? Live Banner: ' + (liveBanner ? '"' + liveBanner + '"' : 'None') + '\n\n' +
          'Changes are now live in the mobile app and stage tools.',
        ui.ButtonSet.OK
      );
    } else {
      ui.alert(
        '�?? Publish Failed (HTTP ' + statusCode + ')',
        responseText || 'Unknown server response. Check sync URL and secret.',
        ui.ButtonSet.OK
      );
    }
  } catch (error) {
    ui.alert('�?? Error During Validation', error.message, ui.ButtonSet.OK);
  }
}

/**
 * Format Google Sheets date or time cell into 24h 'HH:MM'
 */
function formatHHMM(cellValue) {
  if (!cellValue) return '';
  if (cellValue instanceof Date) {
    const hours = String(cellValue.getHours()).padStart(2, '0');
    const minutes = String(cellValue.getMinutes()).padStart(2, '0');
    return hours + ':' + minutes;
  }
  const str = String(cellValue).trim();
  // If already "09:30"
  if (/^\d{1,2}:\d{2}$/.test(str)) {
    const parts = str.split(':');
    return parts[0].padStart(2, '0') + ':' + parts[1];
  }
  return str;
}
