import React, { useState } from 'react';
import { DownloadCloud, Play, Sparkles, AlertCircle, CheckCircle2, ArrowRight, Music, Film, ExternalLink, RefreshCw, Code, Layers, FileDown, Search, Unlock, ShieldCheck } from 'lucide-react';
import { JobStatusResponse, JobResultResponse, MediaQualityOption } from '../types';
import { engine } from '../services/engineService';
import { VideoSearchService, VideoSearchResult } from '../services/videoSearchService';
import { JobJsonModal } from './JobJsonModal';
import { useToast } from '../context/ToastContext';

interface MediaDownloaderProps {
  onJobCreated?: () => void;
  onNavigateToQueue?: () => void;
}

export const MediaDownloader: React.FC<MediaDownloaderProps> = ({ onJobCreated, onNavigateToQueue }) => {
  const toast = useToast();
  const [mode, setMode] = useState<'url' | 'search'>('url');
  const [url, setUrl] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<VideoSearchResult[]>([]);
  const [quality, setQuality] = useState('best');
  const [loading, setLoading] = useState(false);
  const [currentJob, setCurrentJob] = useState<JobStatusResponse | null>(null);
  const [jobResult, setJobResult] = useState<JobResultResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [selectedDownloadQuality, setSelectedDownloadQuality] = useState<MediaQualityOption | null>(null);

  const presetUrls = [
    { label: 'TikTok فيديو (الرابط الفعلي)', url: 'https://vt.tiktok.com/ZS4Mt14m4/' },
    { label: 'Douyin تيك توك الصيني', url: 'https://v.douyin.com/iLqN99x/' },
    { label: 'YouTube Shorts', url: 'https://youtube.com/shorts/dQw4w9WgXcQ' },
    { label: 'Instagram Reel', url: 'https://www.instagram.com/reel/C8qN192v/' },
    { label: 'Twitter / X Video', url: 'https://x.com/tech_creators/status/1802941' },
  ];

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    setError(null);
    try {
      const results = await VideoSearchService.searchVideos(searchQuery.trim(), 6);
      setSearchResults(results);
      if (results.length === 0) {
        toast.info('نتائج البحث', 'لم يتم العثور على مقاطع مطابقة. جرب كلمات بحث أخرى.');
      } else {
        toast.success(`تم العثور على ${results.length} مقطع`, 'اضغط على أي مقطع لتحميله فوراً.');
      }
    } catch (err: any) {
      toast.error('خطأ في البحث', err?.message || 'تعذر جلب نتائج البحث');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectSearchResult = (targetUrl: string, selectedQual: string = 'best') => {
    setUrl(targetUrl);
    setQuality(selectedQual);
    setMode('url');
    // Auto trigger download
    startDownload(targetUrl, selectedQual);
  };

  const startDownload = (targetUrl: string, selectedQual: string) => {
    setLoading(true);
    setError(null);
    setCurrentJob(null);
    setJobResult(null);

    try {
      const platform = engine.detectPlatform(targetUrl.trim());
      const jobId = engine.createDownloadJob(targetUrl.trim(), selectedQual, 'web_tester_01');

      toast.success(
        'تم إرسال طلب التحميل بنجاح! 🚀',
        `تمت إضافة رابط [${platform}] إلى طابور المعالجة (معرف: ${jobId})`,
        onNavigateToQueue
          ? {
              action: {
                label: 'عرض في الطابور',
                onClick: onNavigateToQueue,
              },
            }
          : undefined
      );

      trackJob(jobId);
      if (onJobCreated) onJobCreated();
    } catch (err: any) {
      const errMsg = err?.message || 'حدث خطأ أثناء معالجة الطلب';
      setError(errMsg);
      toast.error('فشل إرسال طلب التحميل', errMsg);
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    startDownload(url.trim(), quality);
  };

  const trackJob = (jobId: string) => {
    let notifiedDone = false;
    const checkState = () => {
      const { job, result } = engine.getJobWithResult(jobId);
      if (job) {
        setCurrentJob({ ...job });
      }
      if (result) {
        setJobResult({ ...result });
      }
      if (job && ['done', 'error', 'cancelled'].includes(job.status)) {
        setLoading(false);
        if (onJobCreated) onJobCreated();

        if (job.status === 'done' && !notifiedDone) {
          notifiedDone = true;
          toast.success(
            'اكتمل تجهيز وتحميل الوسائط بنجاح! 🎉',
            'تمت معالجة الفيديو بنسبة 100% وهو جاهز الآن للتشغيل والتحميل المباشر.'
          );
        } else if (job.status === 'error' && !notifiedDone) {
          notifiedDone = true;
          toast.error('فشلت معالجة الرابط', job.error || 'تعذر استخراج الفيديو من الرابط المحدد');
        }

        return true;
      }
      return false;
    };

    checkState();
    const interval = setInterval(() => {
      const finished = checkState();
      if (finished) {
        clearInterval(interval);
      }
    }, 400);
  };


  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left / Input form & Search Engine */}
      <div className="lg:col-span-7 space-y-6">
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-sm">
          {/* Header & Mode Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                {mode === 'url' ? <DownloadCloud className="w-5 h-5" /> : <Search className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {mode === 'url' ? 'محرك استخراج وتحميل الوسائط' : 'محرك البحث الذكي عن الفيديو'}
                </h3>
                <p className="text-xs text-slate-400">
                  {mode === 'url'
                    ? 'يدعم TikTok, Douyin, YouTube, Instagram, X بدون علامة مائية'
                    : 'ابحث في ملايين المقاطع وحملها مباشرة بكافة الجودات والصوت'}
                </p>
              </div>
            </div>

            {/* Mode Switch Pills */}
            <div className="flex items-center bg-slate-950 p-1 rounded-lg border border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setMode('url')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  mode === 'url'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <DownloadCloud className="w-3.5 h-3.5" />
                <span>رابط مباشر</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('search')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  mode === 'search'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>بحث عن فيديو</span>
              </button>
            </div>
          </div>

          {mode === 'url' ? (
            /* Direct URL Form */
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  رابط الفيديو أو المنشور (URL)
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://v.douyin.com/... أو https://www.tiktok.com/@..."
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              {/* Quality selector */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  الجودة المطلوبة
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[
                    { id: 'best', label: 'الأعلى تلقائياً', icon: Sparkles },
                    { id: '1080', label: '1080p FHD', icon: Film },
                    { id: '720', label: '720p HD', icon: Film },
                    { id: '480', label: '480p SD', icon: Film },
                    { id: '360', label: '360p', icon: Film },
                    { id: 'audio', label: 'صوت فقط MP3', icon: Music },
                  ].map((q) => (
                    <button
                      type="button"
                      key={q.id}
                      onClick={() => setQuality(q.id)}
                      className={`flex flex-col items-center justify-center py-2 px-2 rounded-lg border text-xs font-medium transition-all ${
                        quality === q.id
                          ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-300'
                      }`}
                    >
                      <q.icon className="w-3.5 h-3.5 mb-1" />
                      <span>{q.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Submit and Decrypt button group */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="submit"
                  disabled={loading || !url.trim()}
                  className="flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-md shadow-indigo-600/25 transition-all"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>جارٍ المعالجة...</span>
                    </>
                  ) : (
                    <>
                      <DownloadCloud className="w-4 h-4" />
                      <span>بدء الاستخراج والتحميل</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (url.trim()) {
                      toast.info('فك تشفير الفيديو', 'جاري فك تشفير وتجاوز الحماية واستخراج الرابط المباشر...');
                      startDownload(url.trim(), '1080');
                    }
                  }}
                  disabled={loading || !url.trim()}
                  className="flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-md shadow-emerald-600/25 transition-all"
                >
                  <Unlock className="w-4 h-4" />
                  <span>فك تشفير الفيديو</span>
                </button>
              </div>
            </form>
          ) : (
            /* Video Search Engine Form */
            <div className="space-y-4">
              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    placeholder="ابحث عن أي فيديو، تلاوة، أهداف، شروحات..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg pr-10 pl-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching || !searchQuery.trim()}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-semibold shadow-md transition-all shrink-0"
                >
                  {isSearching ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>جاري البحث...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      <span>بحث</span>
                    </>
                  )}
                </button>
              </form>

              {/* Search Suggestions */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs text-slate-400 ml-1">اقتراحات:</span>
                {['تلاوة سورة الكهف', 'أهداف ميسي 2024', 'طريقة عمل الباستا', 'موسيقى هادئة للدراسة', 'شرح React باللغة العربية'].map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setSearchQuery(s);
                      VideoSearchService.searchVideos(s, 6).then((res) => setSearchResults(res));
                    }}
                    className="text-xs bg-slate-800/80 hover:bg-slate-700 text-slate-300 px-2.5 py-1 rounded-md border border-slate-700/60 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>

              {/* Search Results Cards Grid */}
              {searchResults.length > 0 && (
                <div className="mt-4 space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  <div className="text-xs font-semibold text-slate-400 flex items-center justify-between">
                    <span>نتائج البحث ({searchResults.length}):</span>
                    <span>اضغط على أي زر للتحميل الفوري</span>
                  </div>
                  {searchResults.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-3 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-slate-700 transition-all group"
                    >
                      <img
                        src={item.thumbnail}
                        alt={item.title}
                        className="w-full sm:w-28 h-18 object-cover rounded-lg bg-slate-900 border border-slate-800 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <h4 className="text-xs font-bold text-white line-clamp-2 leading-relaxed group-hover:text-indigo-300 transition-colors">
                          {item.title}
                        </h4>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-400">
                          <span className="text-slate-300 font-medium">{item.channel}</span>
                          {item.duration && <span>• ⏱ {item.duration}</span>}
                          {item.views && <span>• 👁‍🗨 {item.views}</span>}
                        </div>
                      </div>
                      <div className="flex sm:flex-col gap-1.5 w-full sm:w-auto shrink-0 mt-2 sm:mt-0">
                        <button
                          type="button"
                          onClick={() => handleSelectSearchResult(item.url, '1080')}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-2.5 py-1 rounded bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-[11px] font-semibold transition-all"
                        >
                          <Film className="w-3 h-3" />
                          <span>1080p FHD</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectSearchResult(item.url, '720')}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-medium transition-all"
                        >
                          <Film className="w-3 h-3" />
                          <span>720p HD</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelectSearchResult(item.url, 'audio')}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-2.5 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[11px] font-medium transition-all"
                        >
                          <Music className="w-3 h-3" />
                          <span>صوت MP3</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            toast.info('فك تشفير الفيديو', `جاري فك تشفير وتجاوز الحماية لـ "${item.title}"...`);
                            handleSelectSearchResult(item.url, '1080');
                          }}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium transition-all"
                          title="فك تشفير وتجاوز الحماية"
                        >
                          <Unlock className="w-3 h-3" />
                          <span>فك التشفير</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Quick presets for URL Mode */}
          {mode === 'url' && (
            <div className="mt-5 pt-4 border-t border-slate-800">
              <span className="text-xs font-medium text-slate-400 block mb-2">روابط تجريبية سريعة:</span>
              <div className="flex flex-wrap gap-2">
                {presetUrls.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setUrl(preset.url)}
                    className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 px-2.5 py-1 rounded-md border border-slate-700/80 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-rose-950/60 border border-rose-800 text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>

      {/* Right / Live Job Status & Media Player */}
      <div className="lg:col-span-5 space-y-6">
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-sm h-full flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-white mb-3 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span>حالة المهمة الحالية (Live Status)</span>
            </h3>

            {!currentJob && !loading && (
              <div className="p-8 text-center border border-dashed border-slate-800 rounded-xl bg-slate-950/40">
                <DownloadCloud className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                <p className="text-xs text-slate-400 font-medium">
                  أدخل رابطاً واضغط &quot;بدء الاستخراج&quot; لمشاهدة مسار المعالجة المباشر
                </p>
              </div>
            )}

            {currentJob && (
              <div className="space-y-4">
                <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-800">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="text-slate-400">معرف المهمة:</span>
                    <code className="text-indigo-400 font-mono">{currentJob.job_id}</code>
                  </div>

                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="text-slate-400">الحالة:</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        currentJob.status === 'done'
                          ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-500/50 shadow-xs'
                          : currentJob.status === 'running'
                          ? 'bg-amber-950/90 text-amber-300 border border-amber-500/50 shadow-xs animate-pulse'
                          : currentJob.status === 'error' || currentJob.status === 'cancelled'
                          ? 'bg-rose-950/90 text-rose-300 border border-rose-500/50 shadow-xs'
                          : 'bg-sky-950/90 text-sky-300 border border-sky-500/50'
                      }`}
                    >
                      {currentJob.status === 'done' && 'مكتمل (DONE)'}
                      {currentJob.status === 'running' && 'جارٍ المعالجة (RUNNING)'}
                      {currentJob.status === 'error' && 'فشل (ERROR)'}
                      {currentJob.status === 'cancelled' && 'أُلغي (CANCELLED)'}
                      {currentJob.status === 'queued' && 'في الانتظار (QUEUED)'}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="mt-3">
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>التقدم</span>
                      <span>{currentJob.progress}%</span>
                    </div>
                    <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-indigo-500 to-cyan-400 h-full transition-all duration-300 rounded-full"
                        style={{ width: `${currentJob.progress}%` }}
                      />
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 mt-3 bg-slate-900/90 p-2.5 rounded-lg border border-slate-800 font-mono">
                    {currentJob.text || 'جارٍ التنفيذ...'}
                  </p>
                </div>

                {/* Media Preview & Download Action */}
                {jobResult && (
                  <div className="bg-slate-950 p-4 rounded-xl border border-emerald-900/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>جاهز للتحميل والتشغيل</span>
                      </span>
                      <span className="text-[11px] text-slate-400">
                        المدة: {jobResult.duration}s | {jobResult.media_type}
                      </span>
                    </div>

                    {jobResult.clean_title && (
                      <div className="text-xs font-medium text-slate-200 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-800">
                        <span className="text-slate-400 text-[11px] ml-1">العنوان:</span>
                        <span>{jobResult.clean_title}</span>
                      </div>
                    )}

                    {jobResult.filename && (
                      <div className="text-[11px] font-mono text-emerald-400/90 bg-emerald-950/30 px-3 py-1.5 rounded-lg border border-emerald-900/40 flex items-center gap-1.5">
                        <span>📁 اسم الملف الموحد:</span>
                        <span className="truncate">{jobResult.filename}</span>
                      </div>
                    )}

                    {jobResult.media_type?.includes('audio') ? (
                      <audio controls className="w-full mt-2" src={jobResult.file} />
                    ) : (
                      <div className="relative rounded-lg overflow-hidden bg-black border border-slate-800 aspect-video flex items-center justify-center">
                        {jobResult.file ? (
                          <video
                            controls
                            className="w-full h-full object-contain"
                            poster={jobResult.thumbnail}
                            src={jobResult.file}
                          />
                        ) : (
                          <img
                            src={jobResult.thumbnail}
                            alt="thumbnail"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                    )}

                    {/* Multi-Quality Download Section */}
                    {jobResult.available_qualities && jobResult.available_qualities.length > 0 && (
                      <div className="bg-slate-900/90 rounded-lg p-3 border border-slate-800 space-y-2">
                        <div className="flex items-center justify-between text-xs text-slate-300 font-semibold">
                          <span className="flex items-center gap-1.5 text-indigo-400">
                            <Layers className="w-3.5 h-3.5" />
                            <span>خيارات الجودة المتاحة للتحميل:</span>
                          </span>
                          <span className="text-[11px] text-slate-400 font-normal">
                            ({jobResult.available_qualities.length} جودات متوفرة)
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {jobResult.available_qualities.map((qOpt, idx) => {
                            const isAudioType = qOpt.type === 'audio' || qOpt.quality === 'audio';
                            const activeDownloadUrl = qOpt.url || jobResult.file;
                            const customFilename = jobResult.clean_title
                              ? `${jobResult.clean_title.replace(/\s+/g, '_')}_${qOpt.quality}.${isAudioType ? 'mp3' : 'mp4'}`
                              : (jobResult.filename || 'media.mp4');

                            return (
                              <div
                                key={idx}
                                className="flex items-center justify-between p-2 rounded-lg bg-slate-950/80 border border-slate-800/90 hover:border-slate-700 transition-colors gap-2"
                              >
                                <div className="min-w-0 flex items-center gap-2">
                                  {isAudioType ? (
                                    <Music className="w-4 h-4 text-pink-400 shrink-0" />
                                  ) : (
                                    <Film className="w-4 h-4 text-cyan-400 shrink-0" />
                                  )}
                                  <div className="truncate">
                                    <div className="text-xs font-medium text-slate-200 truncate">
                                      {qOpt.label}
                                    </div>
                                    <div className="text-[10px] text-slate-400 font-mono">
                                      {qOpt.resolution || qOpt.quality} {qOpt.size ? `• ${qOpt.size}` : ''}
                                    </div>
                                  </div>
                                </div>

                                {activeDownloadUrl ? (
                                  <a
                                    href={activeDownloadUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    download={customFilename}
                                    className="shrink-0 py-1.5 px-2.5 rounded-md bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/40 text-[11px] font-semibold flex items-center gap-1 transition-all"
                                    title={`تحميل بجودة ${qOpt.label}`}
                                  >
                                    <FileDown className="w-3.5 h-3.5" />
                                    <span>تحميل</span>
                                  </a>
                                ) : (
                                  <span className="text-[10px] text-slate-500">غير متوفر</span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      {jobResult.file && (
                        <a
                          href={jobResult.file}
                          target="_blank"
                          rel="noreferrer"
                          download={jobResult.filename || 'video.mp4'}
                          className="flex-1 py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-md min-w-[140px]"
                        >
                          <DownloadCloud className="w-3.5 h-3.5" />
                          <span>تحميل الملف الرئيسي</span>
                        </a>
                      )}
                      {jobResult.file && (
                        <a
                          href={jobResult.file}
                          target="_blank"
                          rel="noreferrer"
                          className="py-2 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 text-xs font-semibold flex items-center gap-1.5 transition-all"
                          title="فتح البث المباشر بدون قيود"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>فتح الفيديو المفكوك</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setJsonModalOpen(true)}
                        className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium flex items-center gap-1 border border-slate-700 transition-colors"
                      >
                        <Code className="w-3.5 h-3.5" />
                        <span>JSON</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800/80 text-[11px] text-slate-500">
            * يتم حفظ وتدفق كافة الملفات عبر خط أنابيب FastAPI و yt-dlp المتزامن.
          </div>
        </div>
      </div>

      {currentJob && (
        <JobJsonModal
          isOpen={jsonModalOpen}
          onClose={() => setJsonModalOpen(false)}
          title={`بيانات المهمة: ${currentJob.job_id}`}
          data={{ job: currentJob, result: jobResult }}
        />
      )}
    </div>
  );
};
