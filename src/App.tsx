import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { MetricsOverview } from './components/MetricsOverview';
import { MediaDownloader } from './components/MediaDownloader';
import { QueueManager } from './components/QueueManager';
import { LogsConsole } from './components/LogsConsole';
import { ConfigSettings } from './components/ConfigSettings';
import { ApiDocumentation } from './components/ApiDocumentation';
import { UsersManagement } from './components/UsersManagement';
import { SystemMetrics, DashboardDownloadItem, LogEntry, EnvSettings } from './types';
import { engine } from './services/engineService';
import { TelegramService } from './services/telegramService';
import { useToast } from './context/ToastContext';

export function App() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<string>('downloader');
  const [metrics, setMetrics] = useState<SystemMetrics | null>(() => engine.getMetrics());
  const [queue, setQueue] = useState<DashboardDownloadItem[]>(() => engine.getQueue());
  const [logs, setLogs] = useState<LogEntry[]>(() => engine.getLogs());
  const [settings, setSettings] = useState<EnvSettings | null>(() => engine.getSettings());
  const [online, setOnline] = useState<boolean>(true);

  // Fetch / Sync state
  const syncState = () => {
    setMetrics(engine.getMetrics());
    setQueue(engine.getQueue());
    setSettings(engine.getSettings());
    setLogs(engine.getLogs());
    setOnline(true);
  };

  const fetchQueue = () => {
    setQueue(engine.getQueue());
  };

  const handleClearLogs = () => {
    engine.clearLogs();
    setLogs([]);
    toast.info('تم مسح سجلات الطرفية');
  };

  // Save settings handler
  const handleSaveSettings = async (updated: Partial<EnvSettings>) => {
    const newSettings = engine.updateSettings(updated);
    setSettings(newSettings);

    // Restart Telegram background polling with new token if provided
    if (newSettings.BOT_TOKEN && newSettings.BOT_TOKEN !== '••••••••') {
      startTelegramListener(newSettings.BOT_TOKEN);
    }
  };

  const startTelegramListener = (token: string) => {
    TelegramService.startPolling(
      token,
      (url, user, chatId, userInfo, originalMsgId, replyMsgId, preferredQuality) => {
        // Check if user is blocked in dashboard
        if (engine.isUserBlocked(chatId)) {
          engine.addLog('WARN', `🚫 تم رفض طلب من مستخدم محظور (${user} - ${chatId})`, 'users_panel.py');
          TelegramService.sendMessage(
            token,
            chatId,
            `⛔ <b>عذراً، حسابك محظور من استخدام هذا البوت!</b>\n\nتواصل مع إدارة البوت إذا كنت تعتقد أن هذا حدث بالخطأ.`
          ).catch(() => {});
          return;
        }

        const platform = url ? engine.detectPlatform(url) : undefined;
        // Record user activity in database
        engine.recordUserActivity(chatId, userInfo, platform, true);

        if (!url) return; // Command like /start without media url

        const { shortDisplay } = TelegramService.cleanDisplayUrl(url);
        engine.addLog('INFO', `📥 تم استلام رابط حقيقي من تيليجرام (${user}): ${shortDisplay}`, 'telegram_bot.py');
        const jobId = engine.createDownloadJob(url, preferredQuality || 'best', chatId, originalMsgId, replyMsgId);
        setQueue(engine.getQueue());

        toast.info(
          `رابط جديد من تيليجرام (${user}) 🤖`,
          `تمت إضافة الرابط إلى طابور المعالجة (معرف: ${jobId})`,
          {
            duration: 6000,
            action: {
              label: 'عرض في الطابور',
              onClick: () => setActiveTab('queue'),
            },
          }
        );
      },
      (msg, level = 'INFO') => {
        engine.addLog(level, msg, 'telegram_bot.py');
      },
      async (cbId, quality, jobId, chatId, messageId, fromUser) => {
        // Handle in-chat quality button clicks without opening external browser
        let label = quality === 'audio' ? 'MP3 الأصلي' : `${quality}p`;
        if (quality === '1080') label = '1080p FHD';
        else if (quality === '720') label = '720p HD';
        else if (quality === '480') label = '480p SD';

        // 1. Instant Telegram popup notification
        await TelegramService.answerCallbackQuery(token, cbId, `⏳ جاري التحضير بجودة ${label}...`).catch(() => {});

        const res = engine.getResult(jobId);
        if (!res) {
          await TelegramService.answerCallbackQuery(
            token,
            cbId,
            '⚠️ عذراً، انتهت صلاحية هذا الرابط. يرجى إرسال الرابط مجدداً.',
            true
          ).catch(() => {});
          return;
        }

        const qualityKeyboard = TelegramService.buildQualityInlineKeyboard(
          jobId,
          res.available_qualities,
          res.audio_url
        );

        if (quality === 'audio') {
          const audioUrl = res.audio_url || res.available_qualities?.find((q) => q.type === 'audio')?.url;
          if (audioUrl) {
            engine.addLog('INFO', `🎵 طلب المستخدم (${fromUser}) تحميل الصوت MP3 للمهمة [${jobId}]`, 'telegram_bot.py');
            await TelegramService.sendAudio(
              token,
              chatId,
              audioUrl,
              res.caption_text,
              res.clean_title,
              res.author,
              qualityKeyboard,
              messageId
            );
          }
        } else {
          // Find specific video quality
          const matchedQuality = res.available_qualities?.find(
            (q) => q.type === 'video' && (q.quality === quality || q.resolution?.includes(quality))
          );
          const videoTargetUrl = matchedQuality?.url || res.video_url || res.file;
          if (videoTargetUrl) {
            engine.addLog('INFO', `🎬 طلب المستخدم (${fromUser}) الفيديو بجودة (${label}) للمهمة [${jobId}]`, 'telegram_bot.py');
            await TelegramService.sendVideo(
              token,
              chatId,
              videoTargetUrl,
              res.caption_text,
              res.thumbnail,
              qualityKeyboard,
              label,
              messageId
            );
          }
        }
      }
    );
  };

  useEffect(() => {
    syncState();

    // Auto boot Telegram listener if token is stored in localStorage or settings
    const activeToken = settings?.BOT_TOKEN || TelegramService.getSavedToken();
    if (activeToken && activeToken !== '••••••••') {
      startTelegramListener(activeToken);
    }

    // Subscribe to real-time engine metrics & logs
    const unsubMetrics = engine.onMetrics((m) => {
      setMetrics(m);
      setQueue(engine.getQueue());
      setOnline(true);
    });

    const unsubLogs = engine.onLog((newLog) => {
      setLogs((prev) => {
        const next = [...prev, newLog];
        if (next.length > 300) next.shift();
        return next;
      });
    });

    const timer = setInterval(() => {
      setQueue(engine.getQueue());
    }, 1000);

    return () => {
      unsubMetrics();
      unsubLogs();
      clearInterval(timer);
      TelegramService.stopPolling();
    };
  }, []);

  const activeDownloads = queue.filter((q) => q.status === 'downloading' || q.status === 'queued').length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white" dir="rtl">
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        online={online}
        activeDownloads={activeDownloads}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'downloader' && (
          <div className="space-y-8">
            <MediaDownloader
              onJobCreated={fetchQueue}
              onNavigateToQueue={() => setActiveTab('queue')}
            />
            <MetricsOverview metrics={metrics} />
          </div>
        )}

        {activeTab === 'users' && (
          <UsersManagement />
        )}

        {activeTab === 'queue' && (
          <QueueManager queue={queue} onRefresh={fetchQueue} />
        )}

        {activeTab === 'metrics' && (
          <MetricsOverview metrics={metrics} />
        )}

        {activeTab === 'logs' && (
          <LogsConsole logs={logs} onClear={handleClearLogs} />
        )}

        {activeTab === 'settings' && (
          <ConfigSettings settings={settings} onSave={handleSaveSettings} />
        )}

        {activeTab === 'api' && (
          <ApiDocumentation />
        )}
      </main>

      <footer className="border-t border-slate-900 bg-slate-950/80 py-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Smart Creators Bot & Media Engine — v3.3.0 Production Ready</span>
          <span>FastAPI + RQ Architecture • Express + Vite Fullstack Bridge</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
