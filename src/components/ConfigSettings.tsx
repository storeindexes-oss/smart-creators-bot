import React, { useState, useEffect } from 'react';
import {
  Settings,
  Save,
  CheckCircle2,
  KeyRound,
  Server,
  Zap,
  RefreshCw,
  Send,
  Bot,
  Radio,
  ExternalLink,
  AlertCircle,
  ShieldCheck,
  MessageSquare,
  Sparkles,
  Layers,
  Inbox,
} from 'lucide-react';
import { EnvSettings } from '../types';
import { TelegramService, TelegramBotInfo, TelegramWebhookInfo, TelegramUpdate } from '../services/telegramService';
import { engine } from '../services/engineService';
import { useToast } from '../context/ToastContext';

interface ConfigSettingsProps {
  settings: EnvSettings | null;
  onSave: (updated: Partial<EnvSettings>) => Promise<void>;
}

export const ConfigSettings: React.FC<ConfigSettingsProps> = ({ settings, onSave }) => {
  const toast = useToast();
  const [formData, setFormData] = useState<Partial<EnvSettings>>({
    BOT_TOKEN: settings?.BOT_TOKEN || TelegramService.getSavedToken() || '',
    DOWNLOAD_API_URL: settings?.DOWNLOAD_API_URL || 'https://api.smartcreators.bot',
    HTTP_TIMEOUT_SECONDS: settings?.HTTP_TIMEOUT_SECONDS || 300,
    MAX_CONCURRENT_DOWNLOADS: settings?.MAX_CONCURRENT_DOWNLOADS || 3,
    CACHE_TTL_SECONDS: settings?.CACHE_TTL_SECONDS || 3600,
    LOG_LEVEL: settings?.LOG_LEVEL || 'INFO',
    REDIS_URL: settings?.REDIS_URL || '',
    WEBHOOK_MODE: settings?.WEBHOOK_MODE || false,
  });

  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);

  // Telegram Live Testing State
  const [testingToken, setTestingToken] = useState(false);
  const [botInfo, setBotInfo] = useState<TelegramBotInfo | null>(null);
  const [webhookInfo, setWebhookInfo] = useState<TelegramWebhookInfo | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // Test Message Sender
  const [testChatId, setTestChatId] = useState('');
  const [testMessageText, setTestMessageText] = useState('⚡ مرحباً! تم ربط البوت بلوحة تحكم Smart Creators بنجاح 🚀');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [sendMessageStatus, setSendMessageStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Live Updates / Incoming Messages
  const [fetchingUpdates, setFetchingUpdates] = useState(false);
  const [recentUpdates, setRecentUpdates] = useState<TelegramUpdate[]>([]);
  const [isLiveListening, setIsLiveListening] = useState(false);

  // Auto test if token already exists on load
  useEffect(() => {
    const activeToken = formData.BOT_TOKEN || TelegramService.getSavedToken();
    if (activeToken && activeToken !== '••••••••') {
      runBotTest(activeToken, false);
    }
  }, []);

  const runBotTest = async (tokenToTest?: string, showSuccessToast = true) => {
    const token = tokenToTest || formData.BOT_TOKEN || '';
    if (!token.trim() || token === '••••••••') {
      setTestError('يرجى إدخال التوكن أولاً في الحقل أعلاه');
      toast.warning('يرجى إدخال التوكن أولاً', 'اكتب أو الصق توكن البوت ثم اضغط فحص.');
      return;
    }

    setTestingToken(true);
    setTestError(null);

    const res = await TelegramService.testToken(token);
    if (res.ok && res.bot) {
      setBotInfo(res.bot);
      engine.addLog('INFO', `✅ تم التحقق من البوت بنجاح: @${res.bot.username || res.bot.first_name} (ID: ${res.bot.id})`, 'telegram_bot.py');

      if (showSuccessToast) {
        toast.success(
          'تم التحقق من البوت بنجاح! 🤖',
          `البوت: @${res.bot.username || res.bot.first_name} (معرف: ${res.bot.id}) متصل الآن بخوادم تيليجرام.`
        );
      }

      // Also get webhook info
      const whRes = await TelegramService.getWebhookInfo(token);
      if (whRes.ok && whRes.info) {
        setWebhookInfo(whRes.info);
      }
    } else {
      setBotInfo(null);
      setTestError(res.error || 'فشل التحقق من التوكن');
      toast.error('فشل التحقق من توكن تيليجرام', res.error || 'تأكد من صحة التوكن المأخوذ من @BotFather');
      engine.addLog('ERROR', `فشل التحقق من توكن تيليجرام: ${res.error}`, 'telegram_bot.py');
    }
    setTestingToken(false);
  };

  const handleSendTestMessage = async () => {
    if (!formData.BOT_TOKEN) {
      setSendMessageStatus({ ok: false, msg: 'يرجى حفظ أو إدخال التوكن أولاً' });
      toast.warning('التوكن غير متوفر', 'يرجى حفظ أو إدخال التوكن أولاً.');
      return;
    }
    if (!testChatId.trim()) {
      setSendMessageStatus({ ok: false, msg: 'يرجى إدخال Chat ID للمستلم (مثلاً معرف حسابك في تيليجرام)' });
      toast.warning('يرجى إدخال Chat ID للمستلم');
      return;
    }

    setSendingMessage(true);
    setSendMessageStatus(null);

    const res = await TelegramService.sendMessage(formData.BOT_TOKEN, testChatId.trim(), testMessageText);
    if (res.ok) {
      setSendMessageStatus({ ok: true, msg: 'تم إرسال الرسالة بنجاح إلى المستلم في تيليجرام!' });
      toast.success(
        'تم إرسال الرسالة الحية بنجاح! ✉️',
        `تم تسليم الرسالة التجريبية إلى Chat ID: ${testChatId}`
      );
      engine.addLog('INFO', `تم إرسال رسالة تجريبية إلى Chat ID: ${testChatId}`, 'telegram_bot.py');
    } else {
      const errMsg = res.error || 'فشل إرسال الرسالة';
      setSendMessageStatus({ ok: false, msg: errMsg });
      toast.error('فشل إرسال الرسالة', errMsg);
    }
    setSendingMessage(false);
  };

  const handleFetchUpdates = async () => {
    if (!formData.BOT_TOKEN) return;
    setFetchingUpdates(true);
    const res = await TelegramService.getUpdates(formData.BOT_TOKEN);
    if (res.ok && res.updates) {
      setRecentUpdates(res.updates);
      toast.info(
        'تم جلب تحديثات تيليجرام 📥',
        `تم استلام ${res.updates.length} رسالة أو تحديث من المستخدمين.`
      );
      engine.addLog('INFO', `تم جلب ${res.updates.length} رسالة/تحديث من خوادم تيليجرام`, 'telegram_bot.py');
    } else {
      const errMsg = res.error || 'فشل جلب الرسائل الأخيرة';
      setTestError(errMsg);
      toast.error('خطأ في جلب الرسائل', errMsg);
    }
    setFetchingUpdates(false);
  };

  const toggleLiveListening = () => {
    if (!formData.BOT_TOKEN) return;

    if (isLiveListening) {
      TelegramService.stopPolling();
      setIsLiveListening(false);
      toast.warning('تم إيقاف الاستماع الحي لبوت تيليجرام');
      engine.addLog('WARN', 'تم إيقاف الاستماع الحي لبوت تيليجرام', 'telegram_bot.py');
    } else {
      setIsLiveListening(true);
      toast.info(
        'بدء الاستماع الحي للروابط 📡',
        'يقوم البوت الآن بسحب أي رابط يُرسل له في تيليجرام وإضافته لطابور المعالجة تلقائياً.'
      );
      TelegramService.startPolling(
        formData.BOT_TOKEN,
        (url, sender, chatId) => {
          engine.addLog('INFO', `📥 تم استلام رابط من تيليجرام: ${url} من ${sender}`, 'telegram_bot.py');
          engine.createDownloadJob(url, 'best', chatId);
        },
        (log) => engine.addLog('INFO', log, 'telegram_bot.py')
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSuccess(false);
    try {
      if (formData.BOT_TOKEN) {
        TelegramService.saveToken(formData.BOT_TOKEN);
      }
      await onSave(formData);
      setSuccess(true);
      toast.success(
        'تم حفظ وتطبيق الإعدادات بنجاح! 💾',
        'تم حفظ كافة متغيرات البيئة وتوكن البوت في النظام الدائم.'
      );
      if (formData.BOT_TOKEN) {
        runBotTest(formData.BOT_TOKEN, false);
      }
      setTimeout(() => setSuccess(false), 3500);
    } catch (err: any) {
      console.error('Failed to save settings:', err);
      toast.error('فشل حفظ الإعدادات', err?.message || 'حدث خطأ أثناء حفظ التغييرات');
    } finally {
      setSaving(false);
    }
  };


  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Telegram Live Status Card if Bot is Connected */}
      {botInfo && (
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-indigo-500/40 rounded-xl p-5 shadow-lg shadow-indigo-500/5">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-indigo-600 flex items-center justify-center text-white text-xl font-bold shadow-md shadow-indigo-600/30">
                🤖
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">{botInfo.first_name}</h3>
                  {botInfo.username && (
                    <a
                      href={`https://t.me/${botInfo.username}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-indigo-400 hover:text-indigo-300 font-mono flex items-center gap-0.5 hover:underline"
                    >
                      <span>@{botInfo.username}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>متصل وحقيقي (Verified)</span>
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  معرف البوت: <span className="font-mono text-slate-300">{botInfo.id}</span> • يمكنه الانضمام للمجموعات:{' '}
                  <span className="text-slate-300">{botInfo.can_join_groups ? 'نعم' : 'لا'}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLiveListening}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-all whitespace-nowrap ${
                  isLiveListening
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-600 animate-pulse'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }`}
              >
                <Radio className={`w-3.5 h-3.5 ${isLiveListening ? 'text-emerald-400 animate-spin' : ''}`} />
                <span>{isLiveListening ? 'الاستماع الحي نشط (Listening)' : 'بدء الاستماع الحي للروابط'}</span>
              </button>

              <button
                type="button"
                onClick={() => runBotTest()}
                disabled={testingToken}
                className="flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testingToken ? 'animate-spin' : ''}`} />
                <span>إعادة الفحص</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Settings Form */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-800">
          <div className="w-10 h-10 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">إعدادات النظام والبوت (Environment & Engine Config)</h2>
            <p className="text-xs text-slate-400">
              تعديل متغيرات البيئة وتوكن البوت الحقيقي والتحكم في طابور التحميل والتخزين المؤقت
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Bot Token with Test Action */}
            <div className="md:col-span-2 bg-slate-950/60 p-4 rounded-xl border border-slate-800/90 space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  <span>توكن بوت تيليجرام الحقيقي (BOT_TOKEN)</span>
                </label>

                <button
                  type="button"
                  onClick={() => runBotTest()}
                  disabled={testingToken || !formData.BOT_TOKEN}
                  className="flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-all shadow-sm shadow-indigo-600/30 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingToken ? 'animate-spin' : ''}`} />
                  <span>{testingToken ? 'جارٍ فحص التوكن...' : 'فحص واختبار التوكن الآن'}</span>
                </button>
              </div>

              <div className="relative">
                <input
                  type="text"
                  placeholder="مثال: 123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ"
                  value={formData.BOT_TOKEN || ''}
                  onChange={(e) => setFormData({ ...formData, BOT_TOKEN: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>

              {testError && (
                <div className="p-3 rounded-lg bg-rose-950/70 border border-rose-800 text-xs text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{testError}</span>
                </div>
              )}

              {botInfo && (
                <div className="p-3 rounded-lg bg-emerald-950/70 border border-emerald-800 text-xs text-emerald-300 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      البوت متصل بنجاح: <strong>{botInfo.first_name}</strong> (@{botInfo.username || 'بدون يوزر'})
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-400">ID: {botInfo.id}</span>
                </div>
              )}
            </div>

            {/* API URL */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-cyan-400" />
                <span>عنوان خادم المعالجة (DOWNLOAD_API_URL)</span>
              </label>
              <input
                type="text"
                value={formData.DOWNLOAD_API_URL || ''}
                onChange={(e) => setFormData({ ...formData, DOWNLOAD_API_URL: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
              />
            </div>

            {/* Max Concurrent */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-indigo-400" />
                <span>أقصى عدد تنزيلات متزامنة (MAX_CONCURRENT_DOWNLOADS)</span>
              </label>
              <input
                type="number"
                min="1"
                max="20"
                value={formData.MAX_CONCURRENT_DOWNLOADS || 3}
                onChange={(e) => setFormData({ ...formData, MAX_CONCURRENT_DOWNLOADS: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Cache TTL */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                مدة بقاء الكاش بالثواني (CACHE_TTL_SECONDS)
              </label>
              <input
                type="number"
                min="60"
                max="86400"
                value={formData.CACHE_TTL_SECONDS || 3600}
                onChange={(e) => setFormData({ ...formData, CACHE_TTL_SECONDS: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Log Level */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                مستوى تفصيل السجلات (LOG_LEVEL)
              </label>
              <select
                value={formData.LOG_LEVEL || 'INFO'}
                onChange={(e) => setFormData({ ...formData, LOG_LEVEL: e.target.value })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3.5 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="DEBUG">DEBUG (تفصيلي بالكامل)</option>
                <option value="INFO">INFO (افتراضي موصى به)</option>
                <option value="WARNING">WARNING (التحذيرات والأخطاء فقط)</option>
                <option value="ERROR">ERROR (الأخطاء الحرجة فقط)</option>
              </select>
            </div>

            {/* Auto-Clean & Archive Long Links in Telegram */}
            <div className="md:col-span-2 p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-slate-200 flex items-center gap-2">
                  <span>🧹 أرشفة وتنظيف الروابط الطويلة ورسائل المعالجة المؤقتة</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-indigo-900/60 text-indigo-300 font-mono">مفعل افتراضياً</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  يقوم البوت تلقائياً بحذف رسائل المعالجة المؤقتة واختصار روابط التتبع الضخمة بعد تسليم الفيديو مباشرة لمنع امتلاء المحادثة بنصوص عشوائية.
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.AUTO_CLEAN_MESSAGES !== false}
                  onChange={(e) => setFormData({ ...formData, AUTO_CLEAN_MESSAGES: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>
          </div>

          {/* Save status message */}
          {success && (
            <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-800 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>تم حفظ الإعدادات والتوكن بنجاح في البيئة الدائمة!</span>
            </div>
          )}

          {/* Submit button */}
          <button
            type="submit"
            disabled={saving}
            className="flex items-center justify-center gap-2 py-2.5 px-6 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/30 disabled:opacity-50"
          >
            {saving ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>جارٍ حفظ الإعدادات...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>حفظ وتطبيق الإعدادات</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Live Telegram Tools: Send Test Message & Fetch Updates */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Send Live Test Message */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
            <Send className="w-4 h-4 text-indigo-400" />
            <h3 className="text-xs font-bold text-white">اختبار إرسال رسالة حية للمستخدم (Send Test Message)</h3>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                معرف المحادثة في تيليجرام (Chat ID):
              </label>
              <input
                type="text"
                placeholder="مثال: 123456789 أو معرف حسابك"
                value={testChatId}
                onChange={(e) => setTestChatId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
              />
              <span className="text-[10px] text-slate-500 mt-1 block">
                يمكنك معرفة Chat ID الخاص بك بإرسال رسالة إلى @userinfobot في تيليجرام.
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">نص الرسالة:</label>
              <textarea
                rows={2}
                value={testMessageText}
                onChange={(e) => setTestMessageText(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {sendMessageStatus && (
              <div
                className={`p-2.5 rounded-lg text-xs flex items-center gap-2 ${
                  sendMessageStatus.ok
                    ? 'bg-emerald-950 border border-emerald-800 text-emerald-300'
                    : 'bg-rose-950 border border-rose-800 text-rose-300'
                }`}
              >
                {sendMessageStatus.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{sendMessageStatus.msg}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleSendTestMessage}
              disabled={sendingMessage || !formData.BOT_TOKEN}
              className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700 transition-colors disabled:opacity-50"
            >
              <Send className={`w-3.5 h-3.5 ${sendingMessage ? 'animate-bounce' : ''}`} />
              <span>{sendingMessage ? 'جارٍ الإرسال إلى تيليجرام...' : 'إرسال الرسالة الآن'}</span>
            </button>
          </div>
        </div>

        {/* Fetch Recent Incoming Messages */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Inbox className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-bold text-white">آخر الرسائل الواردة للبوت (Recent Updates)</h3>
            </div>
            <button
              type="button"
              onClick={handleFetchUpdates}
              disabled={fetchingUpdates || !formData.BOT_TOKEN}
              className="flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300 font-medium"
            >
              <RefreshCw className={`w-3 h-3 ${fetchingUpdates ? 'animate-spin' : ''}`} />
              <span>جلب الآن</span>
            </button>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {recentUpdates.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-xs">
                <MessageSquare className="w-6 h-6 mx-auto mb-2 text-slate-600" />
                <p>لا توجد رسائل معروضة حالياً.</p>
                <p className="text-[10px] mt-1 text-slate-600">
                  اضغط "جلب الآن" لقراءة الرسائل والروابط المرسلة للبوت من المستخدمين.
                </p>
              </div>
            ) : (
              recentUpdates.map((u) => {
                const msg = u.message;
                return (
                  <div key={u.update_id} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span className="font-semibold text-slate-300">
                        {msg?.from?.first_name} {msg?.from?.username ? `(@${msg.from.username})` : ''}
                      </span>
                      <span className="font-mono text-slate-500">Chat ID: {msg?.chat.id}</span>
                    </div>
                    <p className="text-slate-200 font-mono text-[11px] break-all">{msg?.text || 'وسائط / ملف'}</p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
