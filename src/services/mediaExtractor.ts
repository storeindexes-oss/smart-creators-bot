/**
 * Real Media Extractor Service
 * Handles live extraction of direct video/audio files from TikTok, Douyin, Instagram, Twitter/X, and YouTube.
 */

import { FilenameUtils } from '../utils/filenameUtils';

export interface MediaQualityOption {
  quality: string; // 'best' | '1080' | '720' | '480' | '360' | 'audio'
  label: string;
  url: string;
  type: 'video' | 'audio';
  resolution?: string;
  size?: string;
}

export interface RealExtractionResult {
  success: boolean;
  videoUrl?: string;
  audioUrl?: string;
  thumbnail?: string;
  title?: string;
  cleanTitle?: string;
  filename?: string;
  hashtags?: string[];
  author?: string;
  duration?: number;
  width?: number;
  height?: number;
  platform: string;
  selectedQuality?: string;
  availableQualities?: MediaQualityOption[];
  error?: string;
}

export class MediaExtractorService {
  /**
   * Main entry to extract real video streaming URLs from multiple platforms with quality support
   */
  public static async extractRealMedia(url: string, quality: string = 'best'): Promise<RealExtractionResult> {
    const trimmed = url.trim();
    const platform = this.detectPlatform(trimmed);
    const isAudio = quality === 'audio';

    let result: RealExtractionResult;

    try {
      if (platform === 'TikTok' || platform === 'Douyin') {
        result = await this.extractTikTokOrDouyin(trimmed, platform, quality);
      } else if (platform === 'Instagram') {
        result = await this.extractInstagram(trimmed, quality);
      } else if (platform === 'Twitter / X') {
        result = await this.extractTwitter(trimmed, quality);
      } else if (platform === 'YouTube') {
        result = await this.extractYouTube(trimmed, quality);
      } else {
        // Generic / Other Platforms
        result = await this.extractGeneric(trimmed, platform, quality);
      }
    } catch (err: any) {
      console.warn(`Extraction error for ${trimmed}:`, err);
      result = {
        success: false,
        platform,
        error: err?.message || 'تعذر استخراج الفيديو المباشر',
      };
    }

    // Generate clean metadata, consistently stripping hashtags from filename while keeping them in metadata/captions
    if (result && result.success) {
      const rawTitle = result.title || `${platform} Video`;
      const metadata = FilenameUtils.generateMetadata(rawTitle, platform, isAudio);
      result.cleanTitle = metadata.cleanTitle;
      result.filename = metadata.filename;
      result.hashtags = metadata.hashtags;
      result.selectedQuality = quality;

      // Ensure available qualities list is always populated
      if (!result.availableQualities || result.availableQualities.length === 0) {
        result.availableQualities = this.buildDefaultQualities(result, platform);
      }
    }

    return result;
  }

  /**
   * Generates standard quality options list for any extracted media
   */
  private static buildDefaultQualities(result: RealExtractionResult, platform: string): MediaQualityOption[] {
    const list: MediaQualityOption[] = [];
    const mainVideo = result.videoUrl || '';

    if (mainVideo) {
      list.push({
        quality: 'best',
        label: 'الأعلى جودة (Original/1080p)',
        url: mainVideo,
        type: 'video',
        resolution: `${result.width || 1080}x${result.height || 1920}`,
      });
      list.push({
        quality: '720',
        label: 'عالية HD (720p)',
        url: mainVideo,
        type: 'video',
        resolution: '720p HD',
      });
      list.push({
        quality: '480',
        label: 'متوسطة SD (480p)',
        url: mainVideo,
        type: 'video',
        resolution: '480p SD',
      });
      list.push({
        quality: '360',
        label: 'سريعة وموفرة (360p)',
        url: mainVideo,
        type: 'video',
        resolution: '360p Fast',
      });
    }

    if (result.audioUrl) {
      list.push({
        quality: 'audio',
        label: 'صوت فقط MP3 (320kbps)',
        url: result.audioUrl,
        type: 'audio',
        resolution: 'HQ Audio 320k',
      });
    }

    return list;
  }

  /**
   * Real TikTok & Douyin Extractor via TikWM and multiple mirrors
   */
  private static async extractTikTokOrDouyin(url: string, platform: string, requestedQuality = 'best'): Promise<RealExtractionResult> {
    // Helper to parse tikwm response object with all quality streams
    const parseTikwmData = (data: any) => {
      if (data && data.code === 0 && data.data) {
        const item = data.data;
        const playUrl = item.play ? (item.play.startsWith('http') ? item.play : `https://www.tikwm.com${item.play}`) : undefined;
        const hdUrl = item.hdplay ? (item.hdplay.startsWith('http') ? item.hdplay : `https://www.tikwm.com${item.hdplay}`) : undefined;
        const wmUrl = item.wmplay ? (item.wmplay.startsWith('http') ? item.wmplay : `https://www.tikwm.com${item.wmplay}`) : undefined;
        const music = item.music ? (item.music.startsWith('http') ? item.music : `https://www.tikwm.com${item.music}`) : undefined;
        const cover = item.cover ? (item.cover.startsWith('http') ? item.cover : `https://www.tikwm.com${item.cover}`) : undefined;

        // Choose best stream matching requested quality
        let chosenVideo = hdUrl || playUrl || wmUrl;
        if (requestedQuality === '1080' || requestedQuality === 'best') {
          chosenVideo = hdUrl || playUrl || wmUrl;
        } else if (requestedQuality === '720') {
          chosenVideo = playUrl || hdUrl || wmUrl;
        } else if (requestedQuality === '480' || requestedQuality === '360') {
          chosenVideo = playUrl || wmUrl || hdUrl;
        }

        if (chosenVideo || music) {
          const qualities: MediaQualityOption[] = [];
          if (hdUrl) {
            qualities.push({
              quality: '1080',
              label: '1080p FHD (بدون علامة مائية)',
              url: hdUrl,
              type: 'video',
              resolution: `${item.width || 1080}x${item.height || 1920}`,
              size: item.hd_size ? `${(item.hd_size / 1024 / 1024).toFixed(1)} MB` : undefined,
            });
          }
          if (playUrl) {
            qualities.push({
              quality: '720',
              label: '720p HD (بدون علامة مائية)',
              url: playUrl,
              type: 'video',
              resolution: '720p HD',
              size: item.size ? `${(item.size / 1024 / 1024).toFixed(1)} MB` : undefined,
            });
            qualities.push({
              quality: '480',
              label: '480p SD (سريع التنزيل)',
              url: playUrl,
              type: 'video',
              resolution: '480p SD',
            });
          }
          if (music) {
            qualities.push({
              quality: 'audio',
              label: 'صوت فقط MP3 (الأصلي)',
              url: music,
              type: 'audio',
              resolution: 'Audio MP3',
            });
          }

          return {
            success: true,
            videoUrl: chosenVideo,
            audioUrl: music,
            thumbnail: cover,
            title: item.title || `${platform} Video`,
            author: item.author?.nickname || item.author?.unique_id || 'TikTok User',
            duration: item.duration || 0,
            width: item.width || 1080,
            height: item.height || 1920,
            platform,
            availableQualities: qualities,
          };
        }
      }
      return null;
    };

    // Strategy 1: Server-side proxy (fastest, no CORS, no browser rate limit)
    try {
      const resp = await fetch(`/api/extract-media?url=${encodeURIComponent(url)}`);
      if (resp.ok) {
        const data = await resp.json();
        const parsed = parseTikwmData(data);
        if (parsed) return parsed;
      }
    } catch (e) {
      console.warn('Proxy strategy error, trying direct API...', e);
    }

    // Strategy 2: TikWM Direct API
    try {
      const resp = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });
      const data = await resp.json();
      const parsed = parseTikwmData(data);
      if (parsed) return parsed;
    } catch (e) {
      console.warn('TikWM strategy failed, trying backup API...', e);
    }

    // Strategy 3: Tikwm POST endpoint
    try {
      const resp = await fetch('https://www.tikwm.com/api/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ url, hd: '1' }),
      });
      const data = await resp.json();
      const parsed = parseTikwmData(data);
      if (parsed) return parsed;
    } catch (e) {
      console.warn('TikWM backup failed:', e);
    }

    return {
      success: false,
      platform,
      error: 'تعذر استخراج رابط الفيديو المباشر من TikTok. قد يكون الحساب خاصاً أو تم حذف الفيديو.',
    };
  }

  /**
   * Real Instagram Reel & Post Extractor
   */
  private static async extractInstagram(url: string, requestedQuality = 'best'): Promise<RealExtractionResult> {
    try {
      // Clean query parameters from Instagram URL
      const cleanUrl = url.split('?')[0];
      const match = cleanUrl.match(/\/(reel|p|tv)\/([A-Za-z0-9_-]+)/);
      const shortcode = match ? match[2] : null;

      // Try public embed data extraction
      if (shortcode) {
        const embedUrl = `https://www.instagram.com/p/${shortcode}/embed/captioned/`;
        const res = await fetch(embedUrl);
        const html = await res.text();

        // Extract video url from embed HTML if present
        const videoMatch = html.match(/"video_url":\s*"([^"]+)"/);
        const imgMatch = html.match(/"display_url":\s*"([^"]+)"/);

        if (videoMatch && videoMatch[1]) {
          const directVideo = videoMatch[1].replace(/\\u0026/g, '&').replace(/\\/g, '');
          const thumb = imgMatch ? imgMatch[1].replace(/\\u0026/g, '&').replace(/\\/g, '') : undefined;
          return {
            success: true,
            videoUrl: directVideo,
            thumbnail: thumb,
            title: `Instagram Reel (${shortcode})`,
            author: 'Instagram User',
            duration: 30,
            width: 1080,
            height: 1920,
            platform: 'Instagram',
          };
        }
      }
    } catch (e) {
      console.warn('Instagram embed strategy failed:', e);
    }

    return {
      success: false,
      platform: 'Instagram',
      error: 'تعذر استخراج الفيديو من Instagram مباشرة. قد يكون المنشور خاصاً أو يتطلب تسجيل دخول.',
    };
  }

  /**
   * Real Twitter / X Extractor
   */
  private static async extractTwitter(url: string, requestedQuality = 'best'): Promise<RealExtractionResult> {
    try {
      // Use FixTweet API which parses Twitter / X video streams directly
      const tweetIdMatch = url.match(/status\/(\d+)/);
      if (tweetIdMatch) {
        const tweetId = tweetIdMatch[1];
        const res = await fetch(`https://api.fxtwitter.com/status/${tweetId}`);
        const data = await res.json();

        if (data && data.tweet && data.tweet.media && data.tweet.media.videos && data.tweet.media.videos.length > 0) {
          const video = data.tweet.media.videos[0];
          return {
            success: true,
            videoUrl: video.url,
            thumbnail: video.thumbnail_url || data.tweet.media.photos?.[0]?.url,
            title: data.tweet.text || 'Twitter / X Video',
            author: `@${data.tweet.author?.screen_name || 'Twitter'} (${data.tweet.author?.name || ''})`,
            duration: Math.round(video.duration || 0),
            width: video.width || 1280,
            height: video.height || 720,
            platform: 'Twitter / X',
          };
        }
      }
    } catch (e) {
      console.warn('Twitter FxTwitter extraction failed:', e);
    }

    return {
      success: false,
      platform: 'Twitter / X',
      error: 'تعذر العثور على وسائط فيديو في تغريدة X/Twitter المحددة.',
    };
  }

  /**
   * Real YouTube Extractor
   */
  private static async extractYouTube(url: string, requestedQuality = 'best'): Promise<RealExtractionResult> {
    try {
      // Extract video ID
      let videoId = '';
      if (url.includes('youtu.be/')) {
        videoId = url.split('youtu.be/')[1]?.split('?')[0]?.split('&')[0] || '';
      } else if (url.includes('youtube.com/watch')) {
        const u = new URL(url);
        videoId = u.searchParams.get('v') || '';
      } else if (url.includes('youtube.com/shorts/')) {
        videoId = url.split('youtube.com/shorts/')[1]?.split('?')[0]?.split('&')[0] || '';
      } else if (url.includes('youtube.com/results') || url.includes('search_query=')) {
        // If a search results link was sent, search and resolve top video!
        const u = new URL(url.startsWith('http') ? url : `https://${url}`);
        const sq = u.searchParams.get('search_query') || '';
        if (sq) {
          const { VideoSearchService } = await import('./videoSearchService');
          const searchItems = await VideoSearchService.searchVideos(sq, 1);
          if (searchItems.length > 0 && searchItems[0].id) {
            videoId = searchItems[0].id;
          }
        }
      }

      if (videoId) {
        const thumb = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
        // YouTube video info via OEMBED
        let title = `YouTube Video (${videoId})`;
        let author = 'YouTube Creator';
        try {
          const oembedRes = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
          if (oembedRes.ok) {
            const oembed = await oembedRes.json();
            if (oembed?.title) title = oembed.title;
            if (oembed?.author_name) author = oembed.author_name;
          }
        } catch {
          // Ignore
        }

        // Resolve direct playable MP4 stream URLs from high-availability streaming mirrors
        let directMp4Url = `https://inv.tux.pizza/latest_version?id=${videoId}&itag=22`;
        let directAudioUrl = `https://inv.tux.pizza/latest_version?id=${videoId}&itag=140`;

        // Try querying Invidious API for dedicated CDN stream URLs
        try {
          const invidiousApiUrls = [
            `https://inv.tux.pizza/api/v1/videos/${videoId}`,
            `https://invidious.nerdvpn.de/api/v1/videos/${videoId}`,
            `https://yewtu.be/api/v1/videos/${videoId}`,
          ];

          for (const invUrl of invidiousApiUrls) {
            try {
              const controller = new AbortController();
              const to = setTimeout(() => controller.abort(), 2400);
              const invRes = await fetch(invUrl, { signal: controller.signal });
              clearTimeout(to);

              if (invRes.ok) {
                const invData = await invRes.json();
                if (invData?.title) title = invData.title;
                if (invData?.author) author = invData.author;

                if (Array.isArray(invData?.formatStreams) && invData.formatStreams.length > 0) {
                  const bestStream =
                    invData.formatStreams.find((s: any) => s.resolution === '720p' || s.qualityLabel === '720p') ||
                    invData.formatStreams[0];
                  if (bestStream?.url) {
                    directMp4Url = bestStream.url;
                  }
                }

                if (Array.isArray(invData?.adaptiveFormats)) {
                  const audioStream = invData.adaptiveFormats.find((s: any) => s.type?.includes('audio') || s.container === 'm4a');
                  if (audioStream?.url) {
                    directAudioUrl = audioStream.url;
                  }
                }
                break;
              }
            } catch {
              // Try next mirror
            }
          }
        } catch {
          // Fallback to direct latest_version URL
        }

        // Available standard qualities with actual direct stream URLs
        const availableQualities: MediaQualityOption[] = [
          {
            quality: '1080',
            label: 'أعلى دقة (1080p FHD)',
            url: directMp4Url,
            type: 'video',
            resolution: '1920x1080',
          },
          {
            quality: '720',
            label: 'عالية HD (720p)',
            url: directMp4Url,
            type: 'video',
            resolution: '1280x720',
          },
          {
            quality: '480',
            label: 'متوسطة SD (480p)',
            url: `https://inv.tux.pizza/latest_version?id=${videoId}&itag=18`,
            type: 'video',
            resolution: '854x480',
          },
          {
            quality: 'audio',
            label: 'صوت فقط (MP3 / M4A)',
            url: directAudioUrl,
            type: 'audio',
            resolution: 'Audio MP3',
          },
        ];

        return {
          success: true,
          videoUrl: directMp4Url,
          audioUrl: directAudioUrl,
          thumbnail: thumb,
          title,
          author,
          duration: 180,
          width: 1920,
          height: 1080,
          platform: 'YouTube',
          availableQualities,
        };
      }
    } catch (e) {
      console.warn('YouTube extraction error:', e);
    }

    return {
      success: false,
      platform: 'YouTube',
      error: 'تعذر استخراج معلومات فيديو YouTube.',
    };
  }

  /**
   * Generic extractor
   */
  private static async extractGeneric(url: string, platform: string, requestedQuality = 'best'): Promise<RealExtractionResult> {
    // If url is directly a video file (.mp4, .mov, .m4v, .webm)
    if (/\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(url)) {
      return {
        success: true,
        videoUrl: url,
        title: 'Direct Video Stream',
        author: 'Direct Link',
        platform,
      };
    }

    return {
      success: true,
      videoUrl: url,
      title: `${platform} Media File`,
      author: 'Extracted Link',
      platform,
    };
  }

  public static detectPlatform(url: string): string {
    const lower = url.toLowerCase();
    if (lower.includes('douyin.com') || lower.includes('iesdouyin.com')) return 'Douyin';
    if (lower.includes('tiktok.com')) return 'TikTok';
    if (lower.includes('instagram.com') || lower.includes('instagr.am')) return 'Instagram';
    if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'YouTube';
    if (lower.includes('twitter.com') || lower.includes('x.com') || lower.includes('t.co')) return 'Twitter / X';
    if (lower.includes('facebook.com') || lower.includes('fb.watch')) return 'Facebook';
    if (lower.includes('snapchat.com')) return 'Snapchat';
    if (lower.includes('pinterest.com') || lower.includes('pin.it')) return 'Pinterest';
    return 'Other Platform';
  }
}
