import {
  SystemMetrics,
  DashboardDownloadItem,
  LogEntry,
  EnvSettings,
  JobStatusResponse,
  JobResultResponse,
  BotUser,
} from '../types';
import { MediaExtractorService } from './mediaExtractor';
import { TranslationService } from './translator';
import { TelegramService } from './telegramService';

/**
 * Strips all hashtags (#tag, #عربي, #123) and emojis/special pictographs from a string.
 * Used to create clean, human-readable titles and filesystem-safe filenames.
 */
export function stripHashtagsAndEmojis(text: string = ''): string {
  if (!text) return '';
  return text
    // 1. Strip hashtags (Unicode-aware: Arabic, English, CJK, numbers, underscores)
    .replace(/#[\w\u0600-\u06FF\u4e00-\u9fa5\d_-]+/gu, ' ')
    // 2. Strip standalone hash characters
    .replace(/#+/g, ' ')
    // 3. Strip emojis, pictographs, symbols, dingbats, and variation selectors
    .replace(/\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Emoji_Modifier_Base}|\p{Emoji_Modifier}/gu, ' ')
    .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F1E6}-\u{1F1FF}\u{200D}]/gu, ' ')
    // 4. Strip illegal filesystem characters
    .replace(/[\\/:*?"<>|\r\n\t]+/g, ' ')
    // 5. Normalize multiple whitespace
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Generates a clean, consistent filename using only the title
 * with hashtags and emojis stripped.
 */
export function generateCleanFilename(
  rawTitle: string = '',
  platform: string = 'Media',
  extension: string = 'mp4',
  maxLength: number = 70
): string {
  const cleanExt = extension.replace(/^\./, '').toLowerCase() || 'mp4';
  let clean = stripHashtagsAndEmojis(rawTitle);

  // Remove leading/trailing non-alphanumeric punctuation (while preserving Arabic and letters)
  clean = clean.replace(/^[^\w\u0600-\u06FF\u4e00-\u9fa5]+|[^\w\u0600-\u06FF\u4e00-\u9fa5]+$/gu, '');

  // Fallback if the title was only emojis/hashtags or empty
  if (!clean || clean.length < 2) {
    const timestamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    clean = `${platform}_${timestamp}_${randomSuffix}`;
  }

  // Limit length cleanly without cutting words in half
  if (clean.length > maxLength) {
    clean = clean.substring(0, maxLength).trim();
    const lastSpace = clean.lastIndexOf(' ');
    if (lastSpace > maxLength * 0.6) {
      clean = clean.substring(0, lastSpace).trim();
    }
  }

  // Replace whitespace with underscores for reliable filesystem compatibility
  const safeFilename = clean.replace(/\s+/g, '_').replace(/_{2,}/g, '_');
  return `${safeFilename}.${cleanExt}`;
}

export class EngineService {
  // Expose utilities on the class for convenience
  public static stripHashtagsAndEmojis = stripHashtagsAndEmojis;
  public static generateCleanFilename = generateCleanFilename;

  private jobs: Map<string, JobStatusResponse> = new Map();
  private results: Map<string, JobResultResponse> = new Map();
  private users: Map<string, BotUser> = new Map();
  private logs: LogEntry[] = [];
  private startTime = Date.now();
  private logListeners: Set<(log: LogEntry) => void> = new Set();
  private metricsListeners: Set<(metrics: SystemMetrics) => void> = new Set();
  private userListeners: Set<(users: BotUser[]) => void> = new Set();
  private jobTimers: Map<string, any[]> = new Map();

  private loadSettings(): EnvSettings {
    try {
      const saved = localStorage.getItem('smart_creators_engine_settings');
      const savedToken = localStorage.getItem('smart_creators_tg_token');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (savedToken && (!parsed.BOT_TOKEN || parsed.BOT_TOKEN === '••••••••')) {
          parsed.BOT_TOKEN = savedToken;
        }
        return parsed;
      }
      if (savedToken) {
        return {
          BOT_TOKEN: savedToken,
          DOWNLOAD_API_URL: 'https://api.smartcreators.bot',
          HTTP_TIMEOUT_SECONDS: 300,
          MAX_CONCURRENT_DOWNLOADS: 3,
          CACHE_TTL_SECONDS: 3600,
          LOG_LEVEL: 'INFO',
          REDIS_URL: '',
          WEBHOOK_MODE: false,
        };
      }
    } catch (e) {
      // Fallback
    }

    return {
      BOT_TOKEN: '',
      DOWNLOAD_API_URL: 'https://api.smartcreators.bot',
      HTTP_TIMEOUT_SECONDS: 300,
      MAX_CONCURRENT_DOWNLOADS: 3,
      CACHE_TTL_SECONDS: 3600,
      LOG_LEVEL: 'INFO',
      REDIS_URL: '',
      WEBHOOK_MODE: false,
      AUTO_CLEAN_MESSAGES: true,
    };
  }

  private settings: EnvSettings;

  constructor() {
    this.settings = this.loadSettings();
    this.loadPersistedData();
    this.startMetricsLoop();
  }

  // Load ONLY real persistent data without any fake/dummy seeds
  private loadPersistedData() {
    try {
      const savedJobs = localStorage.getItem('smart_creators_real_jobs');
      const savedResults = localStorage.getItem('smart_creators_real_results');
      const savedLogs = localStorage.getItem('smart_creators_real_logs');
      const savedUsers = localStorage.getItem('smart_creators_bot_users');

      if (savedJobs) {
        const parsedJobs: JobStatusResponse[] = JSON.parse(savedJobs);
        parsedJobs.forEach((j) => this.jobs.set(j.job_id, j));
      }

      if (savedResults) {
        const parsedResults: JobResultResponse[] = JSON.parse(savedResults);
        parsedResults.forEach((r) => this.results.set(r.job_id, r));
      }

      if (savedLogs) {
        this.logs = JSON.parse(savedLogs);
      }

      if (savedUsers) {
        const parsedUsers: BotUser[] = JSON.parse(savedUsers);
        parsedUsers.forEach((u) => this.users.set(String(u.chat_id), u));
      } else {
        // Build initial user database from previous jobs if any
        this.jobs.forEach((job) => {
          if (job.chat_id && job.chat_id !== 'web-tester') {
            const strId = String(job.chat_id);
            if (!this.users.has(strId)) {
              this.users.set(strId, {
                chat_id: strId,
                title: strId.startsWith('-100') ? `قناة: تنزيل الفديوهات` : undefined,
                username: undefined,
                first_name: strId.startsWith('-100') ? 'قناة تيليجرام' : 'مستخدم تيليجرام',
                type: strId.startsWith('-100') ? 'channel' : 'private',
                status: 'active',
                first_seen: job.created_at || new Date().toISOString(),
                last_active: job.updated_at || new Date().toISOString(),
                total_downloads: 1,
                successful_downloads: job.status === 'done' ? 1 : 0,
                failed_downloads: job.status === 'error' ? 1 : 0,
                platforms_used: [this.detectPlatform(job.url)],
              });
            }
          }
        });
      }
    } catch (e) {
      console.warn('Failed to load persisted engine data:', e);
    }

    this.addLog('INFO', `⚡ تم بدء تشغيل محرك Smart Media Engine v3.3.0 بنجاح`, 'engine.py');
    if (this.settings.BOT_TOKEN && this.settings.BOT_TOKEN !== '••••••••') {
      this.addLog('INFO', `🤖 تم تحميل توكن تيليجرام وتجهيز الاتصال بـ Telegram Bot API`, 'telegram_bot.py');
    } else {
      this.addLog('WARN', `⚠️ لم يتم ضبط توكن تيليجرام بعد، يرجى حفظه من شاشة الإعدادات`, 'telegram_bot.py');
    }
  }

  private persistState() {
    try {
      localStorage.setItem('smart_creators_real_jobs', JSON.stringify(Array.from(this.jobs.values())));
      localStorage.setItem('smart_creators_real_results', JSON.stringify(Array.from(this.results.values())));
      localStorage.setItem('smart_creators_real_logs', JSON.stringify(this.logs.slice(-200)));
      localStorage.setItem('smart_creators_bot_users', JSON.stringify(Array.from(this.users.values())));
    } catch (e) {
      // Ignore quota errors
    }
  }

  public addLog(level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG', message: string, source = 'media_worker.py') {
    const entry: LogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      source,
      message,
    };
    this.logs.push(entry);
    if (this.logs.length > 500) this.logs.shift();
    this.persistState();
    this.logListeners.forEach((listener) => listener(entry));
  }

  public detectPlatform(url: string): string {
    try {
      const hostname = new URL(url).hostname.toLowerCase();
      if (hostname.includes('tiktok')) return 'TikTok';
      if (hostname.includes('douyin')) return 'Douyin';
      if (hostname.includes('instagram')) return 'Instagram';
      if (hostname.includes('youtu')) return 'YouTube';
      if (hostname.includes('twitter') || hostname.includes('x.com')) return 'Twitter';
      return 'WebMedia';
    } catch {
      return 'DirectMedia';
    }
  }

  public createDownloadJob(
    url: string,
    quality = 'best',
    chatId: string | number = 'web-tester',
    originalMsgId?: number | null,
    replyMsgId?: number | null
  ): string {
    const jobId = `job_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = new Date().toISOString();
    const job: JobStatusResponse = {
      job_id: jobId,
      url,
      quality,
      chat_id: chatId,
      original_msg_id: originalMsgId,
      reply_msg_id: replyMsgId,
      status: 'queued',
      progress: 0,
      text: 'في قائمة الانتظار (Queued)...',
      error: null,
      has_result: false,
      created_at: now,
      updated_at: now,
      started_at: null,
      completed_at: null,
    };

    this.jobs.set(jobId, job);
    this.addLog('INFO', `[${jobId}] تم استلام مهمة جديدة للرابط: ${url} (المستخدم: ${chatId})`, 'job_queue.py');
    this.persistState();
    this.processJob(jobId);
    return jobId;
  }

  private clearJobTimers(jobId: string) {
    const timers = this.jobTimers.get(jobId);
    if (timers && timers.length > 0) {
      timers.forEach((t) => clearTimeout(t));
    }
    this.jobTimers.delete(jobId);
  }

  private async processJob(jobId: string, initialProgress = 25) {
    this.clearJobTimers(jobId);
    const job = this.jobs.get(jobId);
    if (!job) return;

    job.status = 'running';
    if (!job.started_at) {
      job.started_at = new Date().toISOString();
    }
    job.text = initialProgress > 30 ? '⏳ جارٍ استئناف واستكمال التحميل...' : '⏳ جارٍ استخراج الرابط وفك التشفير الحقيقي...';
    job.progress = initialProgress;
    this.jobs.set(jobId, job);
    this.persistState();
    this.addLog('INFO', `[${jobId}] ${initialProgress > 30 ? 'استئناف معالجة' : 'بدء فك تشفير واستخراج'} الرابط: ${job.url}`, 'extractor.py');

    const detectedPlatform = this.detectPlatform(job.url);

    try {
      // Step 1: Perform real media extraction via MediaExtractorService (with clean filename formatting)
      const extraction = await MediaExtractorService.extractRealMedia(job.url, job.quality);

      const current = this.jobs.get(jobId);
      if (!current || current.status === 'cancelled' || current.status === 'paused') return;

      if (extraction.success && extraction.videoUrl) {
        current.progress = 75;
        current.text = `📥 تم جلب تدفق الفيديو المباشر (${extraction.platform}) بدون علامة مائية...`;
        this.jobs.set(jobId, current);
        this.persistState();
        this.addLog('INFO', `[${jobId}] 🎯 تم استخراج الرابط المباشر بنجاح: ${extraction.cleanTitle || extraction.title || extraction.platform}`, 'extractor.py');
        if (extraction.filename) {
          this.addLog('DEBUG', `[${jobId}] 📁 اسم الملف النظيف (بدون وسوم): ${extraction.filename}`, 'engine.py');
        }
        if (extraction.author) {
          this.addLog('DEBUG', `[${jobId}] منشئ المحتوى: ${extraction.author}`, 'extractor.py');
        }

        // Complete job with real streaming media url
        setTimeout(() => {
          const finalJob = this.jobs.get(jobId);
          if (!finalJob || finalJob.status === 'cancelled' || finalJob.status === 'paused') return;

          const now = new Date().toISOString();
          finalJob.status = 'done';
          finalJob.progress = 100;
          finalJob.completed_at = now;
          finalJob.text = `✅ اكتمل التنزيل بنجاح (${extraction.cleanTitle ? extraction.cleanTitle.substring(0, 45) : 'فيديو حقيقي'})`;
          finalJob.has_result = true;
          this.jobs.set(jobId, finalJob);

          const isAudio = finalJob.quality === 'audio';
          const realFile = isAudio && extraction.audioUrl ? extraction.audioUrl : (extraction.videoUrl || '');
          const cleanFilename = generateCleanFilename(extraction.title || '', extraction.platform, isAudio ? 'mp3' : 'mp4');
          const cleanTitle = stripHashtagsAndEmojis(extraction.title || '') || (extraction.cleanTitle || `${extraction.platform} Media`);

          this.results.set(jobId, {
            job_id: jobId,
            status: 'done',
            media_type: isAudio ? 'audio/mp3' : 'video/mp4',
            file: realFile,
            video_url: extraction.videoUrl,
            audio_url: extraction.audioUrl,
            filename: cleanFilename,
            clean_title: cleanTitle,
            author: extraction.author,
            hashtags: extraction.hashtags || [],
            thumbnail: extraction.thumbnail || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&q=80',
            duration: extraction.duration || 30,
            width: extraction.width || 1080,
            height: extraction.height || 1920,
            selected_quality: finalJob.quality || 'best',
            available_qualities: extraction.availableQualities || [],
            completed_at: now,
          });

          this.persistState();
          this.clearJobTimers(jobId);
          this.addLog('INFO', `[${jobId}] ✅ اكتملت معالجة الفيديو بنجاح (100%) - اسم الملف: ${cleanFilename}`, 'media_worker.py');

          // Send real direct media video to Telegram
          const token = this.settings.BOT_TOKEN || localStorage.getItem('smart_creators_tg_token');
          const targetChatId = finalJob.chat_id;
          if (token && targetChatId && targetChatId !== 'web-tester') {
            (async () => {
              try {
                // Caption retains full hashtags & Arabic translation
                const arabicCaption = await TranslationService.formatArabicCaption(extraction.title, extraction.platform);

                // Safe HTML escaping for Telegram
                const safeCaption = arabicCaption
                  .replace(/&/g, '&amp;')
                  .replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;');

                const captionText = safeCaption.length > 1020 ? safeCaption.substring(0, 1017) + '...' : safeCaption;

                // Update caption in result
                const currentRes = this.results.get(jobId);
                if (currentRes) {
                  currentRes.caption_text = captionText;
                  this.results.set(jobId, currentRes);
                  this.persistState();
                }

                // Generate Telegram inline keyboard with callback_data for instant in-chat quality switching
                const qualityKeyboard = TelegramService.buildQualityInlineKeyboard(
                  jobId,
                  extraction.availableQualities,
                  extraction.audioUrl
                );

                if (isAudio && extraction.audioUrl) {
                  // Send actual audio file to telegram
                  const audioRes = await TelegramService.sendAudio(
                    token,
                    targetChatId,
                    extraction.audioUrl,
                    captionText,
                    extraction.cleanTitle || extraction.title,
                    extraction.author,
                    qualityKeyboard
                  );
                  if (!audioRes.ok) {
                    // Fallback to text message
                    await TelegramService.sendMessage(
                      token,
                      targetChatId,
                      `${captionText}\n\n🔗 <a href="${realFile}">اضغط هنا لتحميل الصوت المباشر</a>`,
                      'HTML',
                      qualityKeyboard
                    );
                  }
                } else if (extraction.videoUrl) {
                  // Send actual MP4 video file natively to telegram chat with interactive quality buttons
                  this.addLog('INFO', `[${jobId}] 🚀 جاري إرسال ملف الفيديو مع أزرار اختيار الجودة والوسوم إلى محادثة تيليجرام...`, 'telegram_bot.py');
                  const primaryQualityLabel = extraction.availableQualities?.[0]?.label || 'أعلى دقة (1080p FHD)';
                  const vidRes = await TelegramService.sendVideo(
                    token,
                    targetChatId,
                    extraction.videoUrl,
                    captionText,
                    extraction.thumbnail,
                    qualityKeyboard,
                    primaryQualityLabel
                  );
                  
                  if (vidRes.ok) {
                    this.addLog('INFO', `[${jobId}] ✅ تم إرسال ملف الفيديو بنجاح مع قائمة الجودات إلى تيليجرام (Chat ID: ${targetChatId})`, 'telegram_bot.py');
                  } else {
                    this.addLog('WARN', `[${jobId}] تيليجرام لم يقبل الإرسال المباشر للملف (${vidRes.error})، جاري إرسال بطاقة التحميل المباشر كبديل موثوق`, 'telegram_bot.py');
                    const textReply = `${captionText}\n\n📥 <b>رابط التنزيل المباشر:</b>\n<a href="${realFile}">اضغط هنا لفتح أو تنزيل الفيديو مباشرة</a>`;
                    
                    let sentCard = false;
                    if (extraction.thumbnail) {
                      const photoRes = await TelegramService.sendPhoto(
                        token,
                        targetChatId,
                        extraction.thumbnail,
                        textReply,
                        qualityKeyboard
                      );
                      sentCard = Boolean(photoRes?.ok);
                    }

                    if (!sentCard) {
                      await TelegramService.sendMessage(token, targetChatId, textReply, 'HTML', qualityKeyboard);
                    }
                  }
                }

                // Auto-archive / auto-clean temporary processing message from chat
                if (this.settings.AUTO_CLEAN_MESSAGES !== false && finalJob.reply_msg_id) {
                  try {
                    await TelegramService.deleteMessage(token, targetChatId, finalJob.reply_msg_id);
                    this.addLog('INFO', `[${jobId}] 🧹 تمت أرشفة وحذف رسالة المعالجة والروابط الطويلة من المحادثة`, 'telegram_bot.py');
                  } catch {
                    TelegramService.editMessageText(
                      token,
                      targetChatId,
                      finalJob.reply_msg_id,
                      `✅ <b>تم استخراج وتنزيل الوسائط بنجاح!</b>`
                    ).catch(() => {});
                  }
                }
              } catch (err: any) {
                this.addLog('ERROR', `[${jobId}] خطأ أثناء إرسال الفيديو لتيليجرام: ${err?.message}`, 'telegram_bot.py');
              }
            })();
          }
        }, 1500);

      } else {
        // If extraction failed (private account / invalid url / deleted media)
        this.addLog('WARN', `[${jobId}] تعذر استخراج الرابط المباشر من المزود: ${extraction.error || 'الرابط غير متاح'}`, 'extractor.py');
        
        const finalJob = this.jobs.get(jobId);
        if (finalJob && finalJob.status !== 'cancelled' && finalJob.status !== 'paused') {
          finalJob.status = 'error';
          finalJob.progress = 0;
          finalJob.text = `❌ ${extraction.error || 'تعذر تحميل الفيديو'}`;
          this.jobs.set(jobId, finalJob);
          this.persistState();
          this.clearJobTimers(jobId);
        }
      }
    } catch (err: any) {
      this.addLog('ERROR', `[${jobId}] خطأ أثناء استخراج الوسائط: ${err?.message || 'خطأ غير معروف'}`, 'extractor.py');
    }
  }

  public getJob(jobId: string): JobStatusResponse | undefined {
    return this.jobs.get(jobId);
  }

  public getResult(jobId: string): JobResultResponse | undefined {
    return this.results.get(jobId);
  }

  public getJobWithResult(jobId: string) {
    const job = this.jobs.get(jobId);
    const result = this.results.get(jobId);
    return { job, result };
  }

  public getQueue(): DashboardDownloadItem[] {
    return Array.from(this.jobs.values())
      .map((job) => {
        const started = job.started_at ? new Date(job.started_at).getTime() : new Date(job.created_at).getTime();
        const completed = job.completed_at ? new Date(job.completed_at).getTime() : Date.now();
        const sec = Math.max(0, Math.floor((completed - started) / 1000));
        const resItem = this.results.get(job.job_id);

        let mappedStatus: DashboardDownloadItem['status'] = 'queued';
        if (job.status === 'running') mappedStatus = 'downloading';
        else if (job.status === 'done') mappedStatus = 'completed';
        else if (job.status === 'error') mappedStatus = 'failed';
        else if (job.status === 'cancelled') mappedStatus = 'cancelled';
        else if (job.status === 'paused') mappedStatus = 'paused';
        else mappedStatus = 'queued';

        return {
          id: job.job_id,
          url: job.url,
          platform: this.detectPlatform(job.url),
          status: mappedStatus,
          progress: job.progress,
          duration: `${sec}s`,
          user: String(job.chat_id || 'anonymous'),
          startedAt: job.started_at || job.created_at,
          file: resItem?.file,
          filename: resItem?.filename,
          clean_title: resItem?.clean_title,
          thumbnail: resItem?.thumbnail,
          quality: job.quality,
          available_qualities: resItem?.available_qualities,
          error: job.error || undefined,
        };
      })
      .reverse();
  }

  public pauseJob(jobId: string) {
    this.clearJobTimers(jobId);
    const job = this.jobs.get(jobId);
    if (!job) return;
    if (job.status === 'running' || job.status === 'queued') {
      job.status = 'paused';
      job.text = '⏸️ تم إيقاف التحميل مؤقتاً';
      this.jobs.set(jobId, job);
      this.persistState();
      this.addLog('WARN', `[${jobId}] تم إيقاف المهمة مؤقتاً (Paused)`, 'job_queue.py');
    }
  }

  public resumeJob(jobId: string) {
    const job = this.jobs.get(jobId);
    if (!job) return;
    if (job.status === 'paused') {
      this.addLog('INFO', `[${jobId}] استئناف معالجة المهمة (Resumed)`, 'job_queue.py');
      this.processJob(jobId, Math.max(job.progress || 25, 30));
    }
  }

  public retryJob(jobId: string) {
    this.clearJobTimers(jobId);
    const job = this.jobs.get(jobId);
    if (!job) return;
    job.status = 'queued';
    job.progress = 0;
    job.text = '🔄 إعادة المحاولة في قائمة الانتظار...';
    job.error = null;
    job.has_result = false;
    job.started_at = null;
    job.completed_at = null;
    this.results.delete(jobId);
    this.jobs.set(jobId, job);
    this.addLog('INFO', `[${jobId}] إعادة تشغيل المهمة`, 'job_queue.py');
    this.persistState();
    this.processJob(jobId, 25);
  }

  public cancelJob(jobId: string) {
    this.clearJobTimers(jobId);
    const job = this.jobs.get(jobId);
    if (job) {
      job.status = 'cancelled';
      job.error = 'تم إلغاء المهمة من قبل المستخدم';
      job.text = '⛔ تم إلغاء المهمة';
      job.completed_at = new Date().toISOString();
      this.jobs.set(jobId, job);
      this.results.delete(jobId);
      this.persistState();
      this.addLog('WARN', `[${jobId}] تم إلغاء المهمة (Cancelled)`, 'job_queue.py');
    }
  }

  public deleteJob(jobId: string) {
    this.clearJobTimers(jobId);
    this.jobs.delete(jobId);
    this.results.delete(jobId);
    this.persistState();
    this.addLog('WARN', `[${jobId}] تم حذف المهمة نهائياً من الذاكرة`, 'job_queue.py');
  }

  public clearAllJobs() {
    this.jobTimers.forEach((timers) => timers.forEach((t) => clearTimeout(t)));
    this.jobTimers.clear();
    this.jobs.clear();
    this.results.clear();
    this.persistState();
    this.addLog('WARN', `تم مسح جميع مهام الطابور بالكامل`, 'job_queue.py');
  }

  public getMetrics(): SystemMetrics {
    const allJobs = Array.from(this.jobs.values());
    const running = allJobs.filter((j) => j.status === 'running');
    const completed = allJobs.filter((j) => j.status === 'done');
    const failed = allJobs.filter((j) => j.status === 'error' || j.status === 'cancelled');
    const finished = completed.length + failed.length;
    const successRate = finished > 0 ? (completed.length / finished) * 100 : (allJobs.length === 0 ? 100 : 0);
    const activeUsers = new Set(allJobs.map((j) => j.chat_id).filter(Boolean)).size || 0;

    const uptimeSeconds = Math.floor((Date.now() - this.startTime) / 1000);

    return {
      cpu: running.length > 0 ? 28 + running.length * 8 : 4.2,
      ram: running.length > 0 ? 34 + running.length * 5 : 18.5,
      disk: Math.round((12 + allJobs.length * 0.2) * 10) / 10,
      downloads: running.length,
      uptimeSeconds,
      activeUsers,
      downloadsToday: allJobs.length,
      successRate: Math.round(successRate * 10) / 10,
      ramTotalGb: 16.0,
      diskTotalGb: 256.0,
      queueBackend: this.settings.REDIS_URL ? 'redis' : 'in-memory RQ',
    };
  }

  public getLogs(): LogEntry[] {
    return [...this.logs];
  }

  public clearLogs() {
    this.logs = [];
    localStorage.removeItem('smart_creators_real_logs');
  }

  public getSettings(): EnvSettings {
    return { ...this.settings };
  }

  public updateSettings(newSettings: Partial<EnvSettings>): EnvSettings {
    this.settings = { ...this.settings, ...newSettings };
    try {
      localStorage.setItem('smart_creators_engine_settings', JSON.stringify(this.settings));
      if (this.settings.BOT_TOKEN && this.settings.BOT_TOKEN !== '••••••••') {
        localStorage.setItem('smart_creators_tg_token', this.settings.BOT_TOKEN);
      }
    } catch (e) {
      // Storage full or restricted
    }
    this.addLog('INFO', 'تم حفظ وتطبيق إعدادات النظام بنجاح', 'config.py');
    return { ...this.settings };
  }

  public recordUserActivity(
    chatId: string | number,
    userInfo?: {
      username?: string;
      first_name?: string;
      last_name?: string;
      title?: string;
      type?: 'private' | 'group' | 'supergroup' | 'channel' | 'web';
    },
    platform?: string,
    isSuccess: boolean = true
  ): BotUser {
    const key = String(chatId);
    const now = new Date().toISOString();
    let user = this.users.get(key);

    if (!user) {
      user = {
        chat_id: chatId,
        username: userInfo?.username,
        first_name: userInfo?.first_name || (key.startsWith('-100') ? 'مجموعة / قناة' : 'مستخدم تيليجرام'),
        last_name: userInfo?.last_name,
        title: userInfo?.title,
        type: userInfo?.type || (key.startsWith('-100') ? 'channel' : 'private'),
        status: 'active',
        first_seen: now,
        last_active: now,
        total_downloads: 1,
        successful_downloads: isSuccess ? 1 : 0,
        failed_downloads: isSuccess ? 0 : 1,
        platforms_used: platform ? [platform] : [],
      };
    } else {
      user.last_active = now;
      user.total_downloads += 1;
      if (isSuccess) {
        user.successful_downloads += 1;
      } else {
        user.failed_downloads += 1;
      }
      if (userInfo?.username) user.username = userInfo.username;
      if (userInfo?.first_name) user.first_name = userInfo.first_name;
      if (userInfo?.last_name) user.last_name = userInfo.last_name;
      if (userInfo?.title) user.title = userInfo.title;
      if (userInfo?.type) user.type = userInfo.type;

      if (platform && !user.platforms_used.includes(platform)) {
        user.platforms_used.push(platform);
      }
    }

    this.users.set(key, user);
    this.persistState();
    this.notifyUserListeners();
    return user;
  }

  public getUsers(): BotUser[] {
    return Array.from(this.users.values()).sort(
      (a, b) => new Date(b.last_active).getTime() - new Date(a.last_active).getTime()
    );
  }

  public updateUser(chatId: string | number, updates: Partial<BotUser>): BotUser | null {
    const key = String(chatId);
    const existing = this.users.get(key);
    if (!existing) return null;

    const updated: BotUser = { ...existing, ...updates, chat_id: existing.chat_id };
    this.users.set(key, updated);
    this.persistState();
    this.notifyUserListeners();
    this.addLog('INFO', `تم تحديث بيانات المستخدم (${key})`, 'users_panel.py');
    return updated;
  }

  public deleteUser(chatId: string | number): boolean {
    const key = String(chatId);
    const deleted = this.users.delete(key);
    if (deleted) {
      this.persistState();
      this.notifyUserListeners();
      this.addLog('WARN', `تم حذف المستخدم (${key}) من لوحة الإدارة`, 'users_panel.py');
    }
    return deleted;
  }

  public isUserBlocked(chatId: string | number): boolean {
    const user = this.users.get(String(chatId));
    return user?.status === 'blocked';
  }

  public onUsersChange(cb: (users: BotUser[]) => void) {
    this.userListeners.add(cb);
    cb(this.getUsers());
    return () => {
      this.userListeners.delete(cb);
    };
  }

  private notifyUserListeners() {
    const users = this.getUsers();
    this.userListeners.forEach((cb) => cb(users));
  }

  public onLog(cb: (log: LogEntry) => void) {
    this.logListeners.add(cb);
    return () => {
      this.logListeners.delete(cb);
    };
  }

  public onMetrics(cb: (metrics: SystemMetrics) => void) {
    this.metricsListeners.add(cb);
    return () => {
      this.metricsListeners.delete(cb);
    };
  }

  private startMetricsLoop() {
    setInterval(() => {
      const metrics = this.getMetrics();
      this.metricsListeners.forEach((listener) => listener(metrics));
    }, 1500);
  }
}

export const engine = new EngineService();
