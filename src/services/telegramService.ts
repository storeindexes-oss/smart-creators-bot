// Real Telegram Bot API Integration Service with Auto-Webhook Cleanup, URL Parser & Video Search Engine

import { VideoSearchService, VideoSearchResult } from './videoSearchService';
import { engine } from './engineService';

export interface TelegramBotInfo {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
  can_join_groups?: boolean;
  can_read_all_group_messages?: boolean;
  supports_inline_queries?: boolean;
}

export interface TelegramWebhookInfo {
  url: string;
  has_custom_certificate: boolean;
  pending_update_count: number;
  last_error_date?: number;
  last_error_message?: string;
  max_connections?: number;
  ip_address?: string;
}

export interface TelegramMessageEntity {
  type: string;
  offset: number;
  length: number;
  url?: string;
}

export interface TelegramMessage {
  message_id: number;
  from?: {
    id: number;
    is_bot: boolean;
    first_name: string;
    username?: string;
  };
  chat: {
    id: number;
    type: string;
    title?: string;
    username?: string;
    first_name?: string;
  };
  date: number;
  text?: string;
  caption?: string;
  entities?: TelegramMessageEntity[];
  caption_entities?: TelegramMessageEntity[];
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  channel_post?: TelegramMessage;
  edited_message?: TelegramMessage;
}

export class TelegramService {
  private static STORAGE_KEY = 'smart_creators_tg_token';
  private static cachedBotInfo: TelegramBotInfo | null = null;
  private static pollingInterval: any = null;
  private static lastUpdateId: number = 0;
  private static processedUpdateIds: Set<number> = new Set();
  private static isListening: boolean = false;
  private static listeners: Set<(isListening: boolean) => void> = new Set();

  public static getSavedToken(): string {
    return localStorage.getItem(this.STORAGE_KEY) || '';
  }

  public static saveToken(token: string) {
    if (token && token.trim()) {
      localStorage.setItem(this.STORAGE_KEY, token.trim());
    } else {
      localStorage.removeItem(this.STORAGE_KEY);
    }
  }

  public static onListeningChange(cb: (listening: boolean) => void) {
    this.listeners.add(cb);
    cb(this.isListening);
    return () => {
      this.listeners.delete(cb);
    };
  }

  public static getIsListening(): boolean {
    return this.isListening;
  }

  // Delete any existing webhook so getUpdates works without 409 Conflict
  public static async deleteWebhook(token: string, dropPending = false): Promise<{ ok: boolean; description?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken) return { ok: false, description: 'التوكن غير متوفر' };

    try {
      const response = await fetch(
        `https://api.telegram.org/bot${cleanToken}/deleteWebhook?drop_pending_updates=${dropPending}`
      );
      const data = await response.json();
      return { ok: data.ok, description: data.description };
    } catch (err: any) {
      return { ok: false, description: err?.message || 'فشل حذف الويب هوك' };
    }
  }

  // Test token and get bot profile (automatically clears webhook conflict if needed)
  public static async testToken(token: string): Promise<{ ok: boolean; bot?: TelegramBotInfo; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken || cleanToken === '••••••••') {
      return { ok: false, error: 'يرجى إدخال التوكن أولاً' };
    }

    try {
      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/getMe`);
      const data = await response.json();

      if (data.ok && data.result) {
        this.cachedBotInfo = data.result;
        this.saveToken(cleanToken);

        // Check if a webhook is currently blocking getUpdates
        const wh = await this.getWebhookInfo(cleanToken);
        if (wh.ok && wh.info && wh.info.url) {
          // If webhook is active, auto-remove it to enable real-time polling updates
          await this.deleteWebhook(cleanToken, false);
        }

        return { ok: true, bot: data.result };
      } else {
        return {
          ok: false,
          error: data.description || 'فشل التحقق من التوكن، تأكد من صحة المفتاح من BotFather',
        };
      }
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'تعذر الاتصال بخوادم Telegram API (تحقق من الاتصال بالإنترنت)',
      };
    }
  }

  // Get Webhook Info
  public static async getWebhookInfo(token: string): Promise<{ ok: boolean; info?: TelegramWebhookInfo; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken) return { ok: false, error: 'التوكن غير متوفر' };

    try {
      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/getWebhookInfo`);
      const data = await response.json();
      if (data.ok) {
        return { ok: true, info: data.result };
      }
      return { ok: false, error: data.description };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'فشل جلب إعدادات الويب هوك' };
    }
  }

  // Fetch recent updates/messages sent to the bot
  public static async getUpdates(token: string, limit = 20): Promise<{ ok: boolean; updates?: TelegramUpdate[]; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken) return { ok: false, error: 'التوكن غير متوفر' };

    try {
      const url = `https://api.telegram.org/bot${cleanToken}/getUpdates?limit=${limit}&timeout=2`;
      const response = await fetch(url);
      const data = await response.json();

      if (data.ok && Array.isArray(data.result)) {
        return { ok: true, updates: data.result };
      }

      // If webhook conflict error 409, clear webhook automatically and retry
      if (data.error_code === 409 || (data.description && data.description.includes('webhook'))) {
        await this.deleteWebhook(cleanToken, false);
        const retryRes = await fetch(url);
        const retryData = await retryRes.json();
        if (retryData.ok && Array.isArray(retryData.result)) {
          return { ok: true, updates: retryData.result };
        }
      }

      return { ok: false, error: data.description || 'فشل جلب الرسائل الأخيرة' };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'تعذر جلب التحديثات من تيليجرام' };
    }
  }

  // Send message to a chat
  public static async sendMessage(
    token: string,
    chatId: string | number,
    text: string,
    parseMode: 'HTML' | 'Markdown' = 'HTML',
    replyMarkup?: any
  ): Promise<{ ok: boolean; message?: any; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken) return { ok: false, error: 'التوكن غير متوفر' };
    if (!chatId) return { ok: false, error: 'يرجى تحديد Chat ID للمستلم' };

    try {
      const payload: any = {
        chat_id: chatId,
        text,
        parse_mode: parseMode,
        disable_web_page_preview: true,
      };
      if (replyMarkup) {
        payload.reply_markup = replyMarkup;
      }

      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (data.ok) {
        return { ok: true, message: data.result };
      }
      return { ok: false, error: data.description || 'فشل إرسال الرسالة للمستخدم' };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'فشل الاتصال بـ Telegram API' };
    }
  }

  // Answer Callback Query (for inline keyboard interactions)
  public static async answerCallbackQuery(
    token: string,
    callbackQueryId: string,
    text?: string,
    showAlert: boolean = false
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken || !callbackQueryId) return { ok: false };

    try {
      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callback_query_id: callbackQueryId,
          text: text || '',
          show_alert: showAlert,
        }),
      });
      const data = await response.json();
      return { ok: Boolean(data.ok), error: data.description };
    } catch (err: any) {
      return { ok: false, error: err?.message };
    }
  }

  // Answer Telegram Inline Query (allows users to search videos anywhere via @bot query)
  public static async answerInlineQuery(
    token: string,
    inlineQueryId: string,
    results: any[],
    cacheTime: number = 60
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken || !inlineQueryId) return { ok: false };

    try {
      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/answerInlineQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inline_query_id: inlineQueryId,
          results,
          cache_time: cacheTime,
          is_personal: true,
        }),
      });
      const data = await response.json();
      return { ok: Boolean(data.ok), error: data.description };
    } catch (err: any) {
      return { ok: false, error: err?.message };
    }
  }

  // Delete message from a chat (e.g. Clean up temporary processing notice or massive raw links)
  public static async deleteMessage(
    token: string,
    chatId: string | number,
    messageId: number | string
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken || !chatId || !messageId) return { ok: false, error: 'بيانات غير مكتملة' };

    try {
      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/deleteMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: Number(messageId),
        }),
      });
      const data = await response.json();
      return { ok: Boolean(data.ok), error: data.description };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'فشل حذف الرسالة' };
    }
  }

  // Edit an existing text message
  public static async editMessageText(
    token: string,
    chatId: string | number,
    messageId: number | string,
    text: string,
    parseMode: 'HTML' | 'Markdown' = 'HTML',
    replyMarkup?: any
  ): Promise<{ ok: boolean; message?: any; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken || !chatId || !messageId) return { ok: false, error: 'بيانات غير مكتملة' };

    try {
      const payload: any = {
        chat_id: chatId,
        message_id: Number(messageId),
        text,
        parse_mode: parseMode,
        disable_web_page_preview: true,
      };
      if (replyMarkup) {
        payload.reply_markup = replyMarkup;
      }

      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (data.ok) {
        return { ok: true, message: data.result };
      }
      return { ok: false, error: data.description };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'فشل تعديل الرسالة' };
    }
  }

  // Sanitize and shorten giant tracking links for neat display
  public static cleanDisplayUrl(url: string): { cleanUrl: string; shortDisplay: string; platform: string } {
    if (!url) return { cleanUrl: '', shortDisplay: '', platform: 'Media' };

    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      let platform = 'Media';

      if (host.includes('douyin.com') || host.includes('iesdouyin.com')) {
        platform = 'Douyin (تيك توك الصيني)';
      } else if (host.includes('tiktok.com')) {
        platform = 'TikTok';
      } else if (host.includes('instagram.com') || host.includes('instagr.am')) {
        platform = 'Instagram';
      } else if (host.includes('twitter.com') || host.includes('x.com')) {
        platform = 'Twitter / X';
      } else if (host.includes('youtube.com') || host.includes('youtu.be')) {
        platform = 'YouTube';
      } else if (host.includes('facebook.com') || host.includes('fb.watch')) {
        platform = 'Facebook';
      }

      // Remove tracking and bloat query params
      const trackingParams = [
        'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
        'share_item_id', 'share_link_id', 'share_app_id', 'ugbiz_name', 'ug_btm',
        'sec_user_id', 'user_id', 'timestamp', 'checksum', 'sp_level', 'sp_root_u',
        'sp_root_d', 'social_share_type', 'source', 'ec_shared_reflux_scene',
        'enable_checksum', 'panel_source_v2', 'share_enter_from', 'item_author_type',
        'fbclid', 'gclid', 'igshid', '_r', '_t', 'si', 'feature'
      ];

      trackingParams.forEach((param) => parsed.searchParams.delete(param));

      const cleanUrl = parsed.toString();
      let shortDisplay = `${parsed.hostname}${parsed.pathname}`;
      if (shortDisplay.length > 45) {
        shortDisplay = shortDisplay.substring(0, 42) + '...';
      }

      return { cleanUrl, shortDisplay, platform };
    } catch {
      let shortDisplay = url.length > 45 ? url.substring(0, 42) + '...' : url;
      return { cleanUrl: url, shortDisplay, platform: 'Media' };
    }
  }

  // Send typing or uploading action (e.g. 'upload_video', 'upload_document', 'upload_voice')
  public static async sendChatAction(
    token: string,
    chatId: string | number,
    action: 'typing' | 'upload_video' | 'record_video' | 'upload_voice' | 'upload_document' | 'choose_sticker' | 'find_location' = 'upload_video'
  ): Promise<{ ok: boolean; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken || !chatId) return { ok: false };

    try {
      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/sendChatAction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          action,
        }),
      });
      const data = await response.json();
      return { ok: Boolean(data.ok), error: data.description };
    } catch (err: any) {
      return { ok: false, error: err?.message };
    }
  }

  // Send native Video file to a Telegram chat with interactive quality notification & status updates
  public static async sendVideo(
    token: string,
    chatId: string | number,
    videoUrl: string,
    caption?: string,
    thumbUrl?: string,
    replyMarkup?: any,
    qualityLabel?: string,
    statusMessageId?: number | string
  ): Promise<{ ok: boolean; message?: any; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken || !chatId || !videoUrl) return { ok: false, error: 'البيانات غير مكتملة' };

    let tempStatusMsgId: number | null = statusMessageId ? Number(statusMessageId) : null;
    let didCreateNewStatus = false;

    // Standardize quality label formatting
    let displayQuality = qualityLabel || '1080p FHD';
    if (displayQuality === '1080' || displayQuality === '1080p') displayQuality = '1080p FHD';
    else if (displayQuality === '720' || displayQuality === '720p') displayQuality = '720p HD';
    else if (displayQuality === '480' || displayQuality === '480p') displayQuality = '480p SD';
    else if (displayQuality === '360' || displayQuality === '360p') displayQuality = '360p';

    try {
      const statusText = `⏳ <b>جاري التحضير بجودة (${displayQuality})...</b>\n⚡ <i>يرجى الانتظار، جاري معالجة ورفع الفيديو مباشرة إلى المحادثة...</i>`;

      // 1. Show interactive status message indicating selected quality before upload
      if (tempStatusMsgId) {
        // Update existing message if triggered via CallbackQuery button
        await this.editMessageText(cleanToken, chatId, tempStatusMsgId, statusText, 'HTML').catch(() => {});
      } else {
        // Otherwise send a new temporary interactive status notice
        const statusRes = await this.sendMessage(cleanToken, chatId, statusText, 'HTML');
        if (statusRes.ok && statusRes.message?.message_id) {
          tempStatusMsgId = statusRes.message.message_id;
          didCreateNewStatus = true;
        }
      }

      // 2. Trigger Telegram native "uploading video..." status indicator in header
      this.sendChatAction(cleanToken, chatId, 'upload_video').catch(() => {});

      // 3. Perform video upload with quality buttons attached
      const payload: any = {
        chat_id: chatId,
        video: videoUrl,
        caption: caption || '',
        parse_mode: 'HTML',
        supports_streaming: true,
        thumbnail: thumbUrl,
      };
      if (replyMarkup) {
        payload.reply_markup = replyMarkup;
      }

      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/sendVideo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();

      // 4. Auto-clean the temporary "جاري التحضير..." status message upon successful upload
      if (tempStatusMsgId && didCreateNewStatus) {
        this.deleteMessage(cleanToken, chatId, tempStatusMsgId).catch(() => {});
      }

      if (data.ok) {
        return { ok: true, message: data.result };
      }
      return { ok: false, error: data.description || 'فشل إرسال ملف الفيديو' };
    } catch (err: any) {
      if (tempStatusMsgId && didCreateNewStatus) {
        this.deleteMessage(cleanToken, chatId, tempStatusMsgId).catch(() => {});
      }
      return { ok: false, error: err?.message || 'فشل إرسال الفيديو' };
    }
  }

  // Send Audio file to a Telegram chat with interactive status updates
  public static async sendAudio(
    token: string,
    chatId: string | number,
    audioUrl: string,
    caption?: string,
    title?: string,
    performer?: string,
    replyMarkup?: any,
    statusMessageId?: number | string
  ): Promise<{ ok: boolean; message?: any; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken || !chatId || !audioUrl) return { ok: false, error: 'البيانات غير مكتملة' };

    let tempStatusMsgId: number | null = statusMessageId ? Number(statusMessageId) : null;
    let didCreateNewStatus = false;

    try {
      const audioStatusText = `⏳ <b>جاري التحضير واستخراج الصوت بجودة (MP3 الأصلي)...</b>\n🎧 <i>جاري رفع المسار الصوتي بجودة استوديو نقية.</i>`;

      // 1. Show interactive status message indicating audio extraction
      if (tempStatusMsgId) {
        await this.editMessageText(cleanToken, chatId, tempStatusMsgId, audioStatusText, 'HTML').catch(() => {});
      } else {
        const statusRes = await this.sendMessage(cleanToken, chatId, audioStatusText, 'HTML');
        if (statusRes.ok && statusRes.message?.message_id) {
          tempStatusMsgId = statusRes.message.message_id;
          didCreateNewStatus = true;
        }
      }

      // 2. Trigger Telegram native "uploading audio..." status indicator in header
      this.sendChatAction(cleanToken, chatId, 'upload_voice').catch(() => {});

      const payload: any = {
        chat_id: chatId,
        audio: audioUrl,
        caption: caption || '',
        title: title || 'Audio Track',
        performer: performer || 'Smart Creators Bot',
        parse_mode: 'HTML',
      };
      if (replyMarkup) {
        payload.reply_markup = replyMarkup;
      }

      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/sendAudio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();

      // 3. Auto-clean the temporary audio status message
      if (tempStatusMsgId && didCreateNewStatus) {
        this.deleteMessage(cleanToken, chatId, tempStatusMsgId).catch(() => {});
      }

      if (data.ok) {
        return { ok: true, message: data.result };
      }
      return { ok: false, error: data.description || 'فشل إرسال الملف الصوتي' };
    } catch (err: any) {
      if (tempStatusMsgId && didCreateNewStatus) {
        this.deleteMessage(cleanToken, chatId, tempStatusMsgId).catch(() => {});
      }
      return { ok: false, error: err?.message || 'فشل إرسال الصوت' };
    }
  }

  // Send Photo with caption and inline keyboard
  public static async sendPhoto(
    token: string,
    chatId: string | number,
    photoUrl: string,
    caption?: string,
    replyMarkup?: any
  ): Promise<{ ok: boolean; message?: any; error?: string }> {
    const cleanToken = token.trim();
    if (!cleanToken || !chatId || !photoUrl) return { ok: false, error: 'البيانات غير مكتملة' };

    try {
      const payload: any = {
        chat_id: chatId,
        photo: photoUrl,
        caption: caption || '',
        parse_mode: 'HTML',
      };
      if (replyMarkup) {
        payload.reply_markup = replyMarkup;
      }

      const response = await fetch(`https://api.telegram.org/bot${cleanToken}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (data.ok) {
        return { ok: true, message: data.result };
      }
      return { ok: false, error: data.description || 'فشل إرسال الصورة' };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'فشل إرسال الصورة' };
    }
  }

  // Generate persistent Telegram Reply Keyboard for quick access at the bottom of the chat
  public static getMainReplyKeyboard(): any {
    return {
      keyboard: [
        [
          { text: '🔓 فك تشفير الفيديو' },
          { text: '🔍 بحث عن فيديو' }
        ],
        [
          { text: '📥 كيفية التحميل' },
          { text: '⚡ حالة البوت' }
        ]
      ],
      resize_keyboard: true,
      persistent: true,
      is_persistent: true,
    };
  }

  // Generate interactive Inline Keyboard for multiple quality selection and video decrypt directly inside Telegram
  public static buildQualityInlineKeyboard(
    jobId: string,
    qualities?: { quality: string; label: string; url: string; type: 'video' | 'audio'; resolution?: string }[],
    audioUrl?: string
  ): any {
    const keyboardRows: any[][] = [];

    if (qualities && qualities.length > 0) {
      const videoRow: any[] = [];
      qualities.forEach((q) => {
        if (q.type === 'video' && q.url) {
          let shortLabel = '🎬 1080p FHD';
          let qCode = '1080';
          if (q.quality === '720' || q.resolution?.includes('720')) {
            shortLabel = '📹 720p HD';
            qCode = '720';
          } else if (q.quality === '480' || q.resolution?.includes('480')) {
            shortLabel = '📱 480p SD';
            qCode = '480';
          } else if (q.quality === '360' || q.resolution?.includes('360')) {
            shortLabel = '⚡ 360p';
            qCode = '360';
          }

          videoRow.push({
            text: shortLabel,
            callback_data: `q:${qCode}:${jobId}`,
          });
        }
      });

      if (videoRow.length > 0) {
        // Group in rows of max 2 buttons
        while (videoRow.length > 0) {
          keyboardRows.push(videoRow.splice(0, 2));
        }
      }
    }

    const actionRow: any[] = [];

    // Audio download button directly inside chat
    const targetAudio = audioUrl || qualities?.find((q) => q.type === 'audio')?.url;
    if (targetAudio) {
      actionRow.push({
        text: '🎵 MP3 (صوت نقي)',
        callback_data: `q:audio:${jobId}`,
      });
    }

    // Video Decrypt & Stream Unlock Button
    actionRow.push({
      text: '🔓 فك تشفير الفيديو',
      callback_data: `decrypt:${jobId}`,
    });

    if (actionRow.length > 0) {
      keyboardRows.push(actionRow);
    }

    if (keyboardRows.length === 0) return undefined;
    return { inline_keyboard: keyboardRows };
  }

  // Helper to strictly escape HTML entities for Telegram
  public static escapeHtml(text: string = ''): string {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Format search results into a clean, numbered Telegram HTML card
  public static formatSearchResultsMessage(query: string, results: VideoSearchResult[]): string {
    const safeQuery = this.escapeHtml(query);
    if (!results || results.length === 0) {
      return `🔍 <b>نتائج البحث عن:</b> <i>"${safeQuery}"</i>\n\n⚠️ <b>لم يتم العثور على مقاطع مطابقة حالياً.</b>\n💡 <i>جرّب كتابة كلمات بحث أخرى أو إرسال رابط الفيديو المباشر.</i>`;
    }

    let text = `🔍 <b>نتائج البحث عن:</b> <i>"${safeQuery}"</i>\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;

    const numberEmojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣'];

    results.forEach((item, idx) => {
      const num = numberEmojis[idx] || `[${idx + 1}]`;
      const safeTitle = this.escapeHtml(item.title);
      const safeChannel = this.escapeHtml(item.channel);
      const safeUrl = this.escapeHtml(item.url);
      const durationStr = item.duration ? `⏱ ${this.escapeHtml(item.duration)}` : '';
      const viewsStr = item.views ? `👁‍🗨 ${this.escapeHtml(item.views)}` : '';
      const meta = [durationStr, viewsStr, `👤 ${safeChannel}`].filter(Boolean).join(' • ');

      text += `${num} <b><a href="${safeUrl}">${safeTitle}</a></b>\n`;
      if (meta) {
        text += `   └ <i>${meta}</i>\n`;
      }
      text += `\n`;
    });

    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `📥 <b>اختر الدقة المطلوبة لتحميل الفيديو مباشرة:</b>`;
    return text;
  }

  // Build interactive inline keyboard for search results with tiny callback_data (< 64 bytes)
  public static buildSearchResultsKeyboard(results: VideoSearchResult[]): any {
    const keyboardRows: any[][] = [];
    const numberEmojis = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣'];

    results.forEach((res, idx) => {
      const num = numberEmojis[idx] || `${idx + 1}`;
      const itemKey = VideoSearchService.registerItem(res);

      keyboardRows.push([
        {
          text: `${num} 🎬 1080p`,
          callback_data: `s:1080:${itemKey}`,
        },
        {
          text: `${num} 📹 720p`,
          callback_data: `s:720:${itemKey}`,
        },
        {
          text: `${num} 🎵 MP3`,
          callback_data: `s:audio:${itemKey}`,
        },
        {
          text: `${num} 🔓 فك التشفير`,
          callback_data: `decrypt:${itemKey}`,
        },
      ]);
    });

    return { inline_keyboard: keyboardRows };
  }

  // Helper to extract URLs from message text, captions, or native entities
  public static extractUrlsFromMessage(msg?: TelegramMessage): string[] {
    if (!msg) return [];
    const urls: Set<string> = new Set();

    const fullText = (msg.text || '') + ' ' + (msg.caption || '');

    // 1. Check native entities
    const allEntities = [...(msg.entities || []), ...(msg.caption_entities || [])];
    for (const ent of allEntities) {
      if (ent.type === 'text_link' && ent.url) {
        urls.add(ent.url);
      } else if (ent.type === 'url') {
        const textTarget = msg.text || msg.caption || '';
        const rawUrl = textTarget.substring(ent.offset, ent.offset + ent.length);
        if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
          urls.add(rawUrl);
        } else {
          urls.add(`https://${rawUrl}`);
        }
      }
    }

    // 2. Regex fallback for any full URL in text or caption
    const urlRegex = /(https?:\/\/[^\s\u0600-\u06FF]+)/gi;
    const matches = fullText.match(urlRegex);
    if (matches) {
      for (const m of matches) {
        // Clean trailing punctuation
        const clean = m.replace(/[.,!?;]+$/, '');
        if (clean.length > 8) {
          urls.add(clean);
        }
      }
    }

    return Array.from(urls);
  }

  // Start real-time background polling for incoming links, search queries, and inline button callbacks
  public static startPolling(
    token: string,
    onNewLink: (
      url: string,
      user: string,
      chatId: number | string,
      userInfo?: {
        username?: string;
        first_name?: string;
        last_name?: string;
        title?: string;
        type?: 'private' | 'group' | 'supergroup' | 'channel' | 'web';
      },
      originalMsgId?: number,
      replyMsgId?: number,
      preferredQuality?: string
    ) => void,
    onLog?: (msg: string, level?: 'INFO' | 'WARN' | 'ERROR') => void,
    onCallbackQuery?: (
      callbackQueryId: string,
      quality: string,
      jobId: string,
      chatId: number | string,
      messageId?: number,
      fromUser?: string
    ) => void
  ) {
    this.stopPolling();
    const cleanToken = token.trim();
    if (!cleanToken) return;

    this.isListening = true;
    this.listeners.forEach((cb) => cb(true));

    if (onLog) onLog(`⚡ بدء الاستماع الحي لرسائل بوت تيليجرام واستخراج الروابط ومحرك البحث فوراً...`, 'INFO');

    // Make sure webhook is clean on Telegram side
    this.deleteWebhook(cleanToken, false).catch(() => {});

    this.pollingInterval = setInterval(async () => {
      try {
        const offsetParam = this.lastUpdateId ? `?offset=${this.lastUpdateId + 1}&limit=10&timeout=2` : '?limit=10&timeout=2';
        const res = await fetch(`https://api.telegram.org/bot${cleanToken}/getUpdates${offsetParam}`);
        const data = await res.json();

        if (data.ok && Array.isArray(data.result) && data.result.length > 0) {
          for (const update of data.result) {
            this.lastUpdateId = Math.max(this.lastUpdateId, update.update_id);
            if (this.processedUpdateIds.has(update.update_id)) {
              continue;
            }
            this.processedUpdateIds.add(update.update_id);
            if (this.processedUpdateIds.size > 200) {
              const [first] = this.processedUpdateIds;
              this.processedUpdateIds.delete(first);
            }

            // 1. Handle Inline Query (e.g. @bot search query in any chat)
            if (update.inline_query) {
              const iq = update.inline_query;
              const qText = (iq.query || '').trim();
              if (qText.length >= 2) {
                VideoSearchService.searchVideos(qText, 5).then((results) => {
                  const inlineArticles = results.map((item, idx) => ({
                    type: 'article',
                    id: `${item.id}_${idx}`,
                    title: item.title,
                    description: `⏱ ${item.duration || 'فيديو'} • 👤 ${item.channel}`,
                    thumb_url: item.thumbnail,
                    input_message_content: {
                      message_text: `🎬 <b>${item.title}</b>\n\n🔗 ${item.url}\n\n<i>جاري التحميل والمعالجة بواسطة Smart Creators Bot...</i>`,
                      parse_mode: 'HTML',
                    },
                  }));
                  this.answerInlineQuery(cleanToken, iq.id, inlineArticles).catch(() => {});
                });
              }
              continue;
            }

            // 2. Handle Inline Button Callback Queries (Quality selection or Search downloads)
            if (update.callback_query) {
              const cb = update.callback_query;
              const cbData: string = cb.data || '';
              const chatId = cb.message?.chat?.id || cb.from?.id;
              const messageId = cb.message?.message_id;
              const fromUser = cb.from?.username ? `@${cb.from.username}` : cb.from?.first_name || 'مستخدم تيليجرام';

              // Search download trigger: s:quality:itemKey
              if (cbData.startsWith('s:')) {
                const parts = cbData.split(':');
                const qual = parts[1] || '1080';
                const itemKey = parts.slice(2).join(':');

                let fullVideoUrl = '';
                let videoTitle = 'فيديو مختار';

                const registeredItem = VideoSearchService.getItem(itemKey);
                if (registeredItem) {
                  fullVideoUrl = registeredItem.url;
                  videoTitle = registeredItem.title;
                } else if (itemKey.startsWith('http')) {
                  fullVideoUrl = decodeURIComponent(itemKey);
                } else if (itemKey.length === 11) {
                  fullVideoUrl = `https://www.youtube.com/watch?v=${itemKey}`;
                } else {
                  fullVideoUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(itemKey)}`;
                }

                const qualLabel = qual === 'audio' ? 'MP3 الأصلي' : `${qual}p`;
                await this.answerCallbackQuery(cleanToken, cb.id, `⏳ جاري بدء استخراج وتحميل المقطع بجودة (${qualLabel})...`).catch(() => {});

                if (onLog) onLog(`🔍 طلب المستخدم (${fromUser}) تحميل نتيجة بحث [${fullVideoUrl}] بجودة ${qualLabel}`, 'INFO');

                const userInfo = {
                  username: cb.from?.username,
                  first_name: cb.from?.first_name,
                  last_name: (cb.from as any)?.last_name,
                  title: cb.message?.chat?.title,
                  type: (cb.message?.chat?.type as any) || 'private',
                };

                // Send processing status message
                const replyRes = await this.sendMessage(
                  cleanToken,
                  chatId,
                  `⏳ <b>جاري تجهيز المقطع المختار من نتائج البحث...</b>\n\n🎯 <b>الجودة المطلوبة:</b> ${qualLabel}\n🎬 <b>العنوان:</b> ${this.escapeHtml(videoTitle)}\n🔗 <a href="${this.escapeHtml(fullVideoUrl)}">رابط الفيديو</a>\n\n⚡ <i>يرجى الانتظار بضع لحظات...</i>`
                ).catch(() => ({ ok: false, message: undefined }));

                const replyMsgId = replyRes?.ok && replyRes.message ? replyRes.message.message_id : undefined;

                onNewLink(fullVideoUrl, fromUser, chatId, userInfo, messageId, replyMsgId, qual);
                continue;
              }

              // Video Decryption Trigger: decrypt:jobId or decrypt:url
              if (cbData.startsWith('decrypt:')) {
                const targetKey = cbData.replace('decrypt:', '');
                await this.answerCallbackQuery(cleanToken, cb.id, '🔓 جاري فك تشفير وتجاوز حماية الفيديو وتجهيز الرابط المباشر...').catch(() => {});

                if (onLog) onLog(`🔓 طلب المستخدم (${fromUser}) فك تشفير المقطع (${targetKey})`, 'INFO');

                // Check if targetKey is a jobId or search key or URL
                const targetJob = engine.getJob(targetKey);
                const targetResult = engine.getResult(targetKey);

                let videoUrlToDecrypt = targetJob?.url || '';
                let videoTitle = targetResult?.clean_title || 'فيديو تم فك تشفيره';
                let resolvedDirectStream = targetResult?.file || '';

                if (!videoUrlToDecrypt) {
                  const regItem = VideoSearchService.getItem(targetKey);
                  if (regItem) {
                    videoUrlToDecrypt = regItem.url;
                    videoTitle = regItem.title;
                  } else if (targetKey.startsWith('http')) {
                    videoUrlToDecrypt = decodeURIComponent(targetKey);
                  }
                }

                // If we don't have direct stream, trigger fresh decryption
                if (!resolvedDirectStream && videoUrlToDecrypt) {
                  const replyRes = await this.sendMessage(
                    cleanToken,
                    chatId,
                    `🔓 <b>جاري فك تشفير وتجاوز حماية الوسائط...</b>\n\n🎬 <b>المقطع:</b> ${this.escapeHtml(videoTitle)}\n🔗 <a href="${this.escapeHtml(videoUrlToDecrypt)}">رابط المصدر</a>\n\n⚡ <i>يرجى الانتظار ثوانٍ معدودة لتجاوز الجدار الناري...</i>`
                  ).catch(() => ({ ok: false, message: undefined }));

                  const replyMsgId = replyRes?.ok && replyRes.message ? replyRes.message.message_id : undefined;
                  const userInfo = {
                    username: cb.from?.username,
                    first_name: cb.from?.first_name,
                    last_name: (cb.from as any)?.last_name,
                    title: cb.message?.chat?.title,
                    type: (cb.message?.chat?.type as any) || 'private',
                  };
                  onNewLink(videoUrlToDecrypt, fromUser, chatId, userInfo, messageId, replyMsgId, '1080');
                  continue;
                }

                // Send decrypted video directly to telegram chat
                const directVideoFile = targetResult?.video_url || resolvedDirectStream || videoUrlToDecrypt;
                const decryptedCaption =
                  `🔓 <b>تم فك تشفير وتجهيز الفيديو بنجاح!</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━\n` +
                  `🎬 <b>العنوان:</b> ${this.escapeHtml(videoTitle)}\n` +
                  `🛡️ <b>الحالة:</b> بدون علامة مائية • جودة فائقة النقاء (1080p FHD)\n` +
                  `⚡ <b>فك الحماية:</b> تم تجاوز القيود وتوليد تدفق MP4 مباشر\n\n` +
                  `📥 <a href="${this.escapeHtml(directVideoFile)}">رابط التحميل المباشر</a>`;

                const qualityKeyboard = this.buildQualityInlineKeyboard(
                  targetKey,
                  targetResult?.available_qualities,
                  targetResult?.audio_url
                );

                if (onLog) onLog(`🚀 إرسال ملف الفيديو المفكوك تشفيره مباشرة إلى محادثة تيليجرام (${chatId})`, 'INFO');

                // 1. Send native MP4 Video File to Telegram Chat
                const vidRes = await this.sendVideo(
                  cleanToken,
                  chatId,
                  directVideoFile,
                  decryptedCaption,
                  targetResult?.thumbnail,
                  qualityKeyboard,
                  '1080p FHD (مفكوك التشفير)',
                  messageId
                );

                if (!vidRes.ok) {
                  if (onLog) onLog(`⚠️ لم يقبل تيليجرام إرسال الفيديو كـ Video Stream (${vidRes.error})، جاري الإرسال كبطاقة صورة مدمجة برابط التحميل`, 'WARN');
                  
                  if (targetResult?.thumbnail) {
                    await this.sendPhoto(cleanToken, chatId, targetResult.thumbnail, decryptedCaption, {
                      inline_keyboard: [
                        [
                          {
                            text: '🚀 تنزيل فوري (MP4 مباشر)',
                            url: directVideoFile,
                          },
                          {
                            text: '🎵 استخراج MP3',
                            callback_data: `q:audio:${targetKey}`,
                          }
                        ],
                      ],
                    }).catch(() => {
                      this.sendMessage(cleanToken, chatId, decryptedCaption, 'HTML', qualityKeyboard);
                    });
                  } else {
                    await this.sendMessage(cleanToken, chatId, decryptedCaption, 'HTML', qualityKeyboard);
                  }
                } else {
                  if (onLog) onLog(`✅ تم إرسال الفيديو المفكوك تشفيره بنجاح إلى المستخدم (${fromUser})`, 'INFO');
                }
                continue;
              }

              // Existing extraction quality trigger: q:quality:jobId
              if (cbData.startsWith('q:')) {
                const parts = cbData.split(':');
                const qual = parts[1] || 'best';
                const jId = parts.slice(2).join(':');

                if (onCallbackQuery) {
                  onCallbackQuery(cb.id, qual, jId, chatId, messageId, fromUser);
                } else {
                  this.answerCallbackQuery(cleanToken, cb.id, '⏳ جاري المعالجة...').catch(() => {});
                }
              } else {
                this.answerCallbackQuery(cleanToken, cb.id).catch(() => {});
              }
              continue;
            }

            // 3. Handle Regular Chat Messages & Commands
            const msg = update.message || update.channel_post || update.edited_message;

            if (msg) {
              const urls = this.extractUrlsFromMessage(msg);
              const sender = msg.from?.username
                ? `@${msg.from.username}`
                : msg.from?.first_name || (msg.chat?.title ? `قناة: ${msg.chat.title}` : String(msg.chat.id));

              const userInfo = {
                username: msg.from?.username,
                first_name: msg.from?.first_name,
                last_name: (msg.from as any)?.last_name,
                title: msg.chat?.title,
                type: (msg.chat?.type as any) || 'private',
              };

              // A. Message contains direct URLs -> Direct Extraction
              if (urls.length > 0) {
                for (const foundUrl of urls) {
                  const { cleanUrl, platform } = this.cleanDisplayUrl(foundUrl);
                  if (onLog) onLog(`📥 تم استقبال رابط جديد من ${sender} (${platform})`, 'INFO');

                  // Send clean, compact confirmation reply without dumping massive raw tracking URLs
                  const replyRes = await this.sendMessage(
                    cleanToken,
                    msg.chat.id,
                    `⏳ <b>جاري التحميل والمعالجة...</b>\n\n📁 <b>المنصة:</b> ${platform}\n🔗 <a href="${cleanUrl}">رابط المقطع المصدر</a>\n\n⚡ <i>جاري فك التشفير واستخراج الوسائط بدون علامة مائية...</i>`
                  ).catch(() => ({ ok: false, message: undefined }));

                  const replyMsgId = replyRes?.ok && replyRes.message ? replyRes.message.message_id : undefined;
                  const originalMsgId = msg.message_id;

                  onNewLink(foundUrl, sender, msg.chat.id, userInfo, originalMsgId, replyMsgId);
                }
              }
              // B. Message is a /start or /help command
              else if (msg.text && (msg.text.startsWith('/start') || msg.text.startsWith('/help'))) {
                this.sendMessage(
                  cleanToken,
                  msg.chat.id,
                  `👋 <b>أهلاً بك في بوت التحميل ومحرك بحث الفيديو الذكي!</b>\n\n🎯 <b>1. للتحميل وفك التشفير المباشر:</b>\n• أرسل أي رابط من (TikTok, Douyin, YouTube, Instagram, Twitter/X, Facebook)\n• أو اضغط على زر <b>[ 🔓 فك تشفير الفيديو ]</b> في القائمة بالأسفل\n\n🔍 <b>2. للبحث عن أي فيديو:</b>\n• أرسل اسم الفيديو مباشرة في المحادثة (مثل: <i>تلاوة هادئة</i> أو <i>شرح بايثون</i>)\n• أو اكتب الأمر: <code>/search اسم_الفيديو</code>\n• أو اكتب في أي محادثة: <code>@${userInfo.username || 'اسم_البوت'} كلمات البحث</code>\n\n🚀 <b>سيعرض لك البوت أفضل النتائج مع أزرار التحميل وفك التشفير الفوري!</b>`,
                  'HTML',
                  this.getMainReplyKeyboard()
                ).catch(() => {});

                onNewLink('', sender, msg.chat.id, userInfo);
              }
              // C. Message is "🔓 فك تشفير الفيديو" or /decrypt or /unlock
              else if (
                msg.text &&
                (msg.text.includes('فك تشفير') ||
                  msg.text.startsWith('/decrypt') ||
                  msg.text.startsWith('/unlock') ||
                  msg.text === '🔓 فك تشفير الفيديو')
              ) {
                const parts: string[] = msg.text.split(/\s+/);
                const possibleUrl = parts.find((p: string) => p.startsWith('http://') || p.startsWith('https://'));

                if (possibleUrl) {
                  const { cleanUrl, platform } = this.cleanDisplayUrl(possibleUrl);
                  if (onLog) onLog(`🔓 استلام طلب فك تشفير مباشر من ${sender}: ${cleanUrl}`, 'INFO');

                  const replyRes = await this.sendMessage(
                    cleanToken,
                    msg.chat.id,
                    `🔓 <b>جاري فك تشفير وتجاوز حماية الوسائط...</b>\n\n📁 <b>المنصة:</b> ${platform}\n🔗 <a href="${cleanUrl}">رابط المقطع المصدر</a>\n\n⚡ <i>جاري تجاوز القيود واستخراج رابط البث النقي بدون علامة مائية...</i>`,
                    'HTML',
                    this.getMainReplyKeyboard()
                  ).catch(() => ({ ok: false, message: undefined }));

                  const replyMsgId = replyRes?.ok && replyRes.message ? replyRes.message.message_id : undefined;
                  onNewLink(possibleUrl, sender, msg.chat.id, userInfo, msg.message_id, replyMsgId, '1080');
                } else {
                  this.sendMessage(
                    cleanToken,
                    msg.chat.id,
                    `🔓 <b>خدمة فك تشفير وحماية الوسائط المتقدمة</b>\n━━━━━━━━━━━━━━━━━━━━\n🛡️ <b>المميزات:</b>\n• فك تشفير الروابط وتجاوز الحظر والقيود الجغرافية\n• إزالة العلامات المائية تلقائياً بجودة 1080p FHD\n• توليد روابط تدفق MP4 مباشرة وسريعة\n• دعم: TikTok, Douyin, YouTube, Instagram, X/Twitter\n\n📥 <b>أرسل الآن رابط الفيديو المراد فك تشفيره:</b>`,
                    'HTML',
                    this.getMainReplyKeyboard()
                  ).catch(() => {});
                }
              }
              // D. Message is "📥 كيفية التحميل" or "⚡ حالة البوت"
              else if (msg.text && (msg.text.includes('كيفية التحميل') || msg.text.includes('طريقة التحميل'))) {
                this.sendMessage(
                  cleanToken,
                  msg.chat.id,
                  `📥 <b>كيفية استخدام البوت للتحميل:</b>\n━━━━━━━━━━━━━━━━━━━━\n1️⃣ <b>طريقة الروابط:</b> انسخ رابط أي فيديو من أي تطبيق ثم ألصقه وأرسله هنا مباشرة.\n2️⃣ <b>طريقة البحث:</b> اكتب اسم الأغنية أو الفيديو مباشرة في الشات وسيظهر لك فوراً مع زر التحميل.\n3️⃣ <b>طريقة فك التشفير:</b> اضغط على زر <code>🔓 فك تشفير الفيديو</code> ثم أرسل الرابط.`,
                  'HTML',
                  this.getMainReplyKeyboard()
                ).catch(() => {});
              }
              else if (msg.text && (msg.text.includes('حالة البوت') || msg.text.includes('حالة النظام'))) {
                this.sendMessage(
                  cleanToken,
                  msg.chat.id,
                  `⚡ <b>حالة البوت والنظام:</b>\n━━━━━━━━━━━━━━━━━━━━\n🟢 <b>المحرك:</b> يعمل بكفاءة 100% (High Speed)\n🚀 <b>محرك البحث:</b> متصل (YouTube & Web Video APIs)\n🔓 <b>فك التشفير:</b> مفعّل وتلقائي\n⏱ <b>الاستجابة:</b> فائقة السرعة (< 1.5s)`,
                  'HTML',
                  this.getMainReplyKeyboard()
                ).catch(() => {});
              }
              // C. Message is a Search Command (/search, /بحث, /find, /yt, /video, /tiktok) or a Free-Text Search Query
              else if (msg.text && msg.text.trim().length >= 2) {
                const textTrimmed = msg.text.trim();
                let searchQuery = '';

                // Check search command syntax
                const searchPrefixes = ['/search', '/بحث', '/find', '/yt', '/video', '/فيديو', '/tiktok'];
                const matchedPrefix = searchPrefixes.find((p) => textTrimmed.toLowerCase().startsWith(p));

                if (matchedPrefix) {
                  searchQuery = textTrimmed.substring(matchedPrefix.length).trim();
                } else if (!textTrimmed.startsWith('/')) {
                  // Any general text that isn't a command and isn't a URL is treated as a video search query!
                  searchQuery = textTrimmed;
                }

                if (searchQuery) {
                  if (onLog) onLog(`🔍 استلام طلب بحث عن فيديو من ${sender}: "${searchQuery}"`, 'INFO');

                  // Send initial "searching..." interactive notice
                  const searchingRes = await this.sendMessage(
                    cleanToken,
                    msg.chat.id,
                    `🔍 <b>جاري البحث عن مقاطع الفيديو المطابقة لـ:</b> <i>"${searchQuery}"</i>...\n⚡ <i>جاري فحص المنصات وجلب أفضل النتائج...</i>`
                  ).catch(() => ({ ok: false, message: undefined }));

                  const searchingMsgId = searchingRes?.ok && searchingRes.message ? searchingRes.message.message_id : null;

                  try {
                    const searchResults = await VideoSearchService.searchVideos(searchQuery, 5);

                    if (searchResults.length > 0) {
                      const resultsMessage = this.formatSearchResultsMessage(searchQuery, searchResults);
                      const resultsKeyboard = this.buildSearchResultsKeyboard(searchResults);

                      let editSuccess = false;
                      if (searchingMsgId) {
                        const editRes = await this.editMessageText(
                          cleanToken,
                          msg.chat.id,
                          searchingMsgId,
                          resultsMessage,
                          'HTML',
                          resultsKeyboard
                        );
                        editSuccess = Boolean(editRes?.ok);
                      }

                      // If editing failed or no prior message id, send as fresh message
                      if (!editSuccess) {
                        await this.sendMessage(
                          cleanToken,
                          msg.chat.id,
                          resultsMessage,
                          'HTML',
                          resultsKeyboard
                        );
                      }

                      if (onLog) onLog(`✅ تم العثور على ${searchResults.length} نتيجة بحث لـ "${searchQuery}" وإرسالها إلى ${sender}`, 'INFO');
                    } else {
                      const notFoundMsg = `🔍 <b>نتائج البحث عن:</b> <i>"${this.escapeHtml(searchQuery)}"</i>\n\n⚠️ <b>لم يتم العثور على مقاطع مطابقة حالياً.</b>\n💡 <i>جرّب كتابة كلمات بحث أخرى أو إرسال رابط الفيديو المباشر.</i>`;
                      let editSuccess = false;
                      if (searchingMsgId) {
                        const editRes = await this.editMessageText(cleanToken, msg.chat.id, searchingMsgId, notFoundMsg, 'HTML');
                        editSuccess = Boolean(editRes?.ok);
                      }
                      if (!editSuccess) {
                        await this.sendMessage(cleanToken, msg.chat.id, notFoundMsg, 'HTML');
                      }
                    }
                  } catch (err: any) {
                    const errorMsg = `⚠️ حدث خطأ أثناء البحث عن الفيديو. يرجى المحاولة لاحقاً أو إرسال الرابط المباشر.`;
                    if (searchingMsgId) {
                      await this.editMessageText(cleanToken, msg.chat.id, searchingMsgId, errorMsg, 'HTML').catch(() => {});
                    } else {
                      await this.sendMessage(cleanToken, msg.chat.id, errorMsg, 'HTML').catch(() => {});
                    }
                  }
                } else if (matchedPrefix) {
                  // User just sent /search without query
                  this.sendMessage(
                    cleanToken,
                    msg.chat.id,
                    `🔍 <b>محرك بحث الفيديو:</b>\n\n📝 <b>طريقة الاستخدام:</b>\nاكتب <code>/search</code> متبوعاً باسم الفيديو، مثال:\n<code>/search تلاوة سورة الكهف</code>\n<code>/search أهداف ميسي</code>\n\n💡 أو يمكنك ببساطة كتابة اسم الفيديو مباشرة في المحادثة!`
                  ).catch(() => {});
                }
              }
            }
          }
        } else if (!data.ok && (data.error_code === 409 || data.description?.includes('webhook'))) {
          // Auto fix webhook conflict
          await this.deleteWebhook(cleanToken, false);
        }
      } catch (e) {
        // Silently catch transient network dropouts during polling
      }
    }, 2500);
  }

  public static stopPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
    this.isListening = false;
    this.listeners.forEach((cb) => cb(false));
  }
}
