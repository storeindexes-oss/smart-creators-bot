import { FilenameUtils } from '../utils/filenameUtils';

// Translation helper service to automatically translate foreign video titles and descriptions into Arabic
export class TranslationService {
  public static containsArabic(text: string): boolean {
    return /[\u0600-\u06FF]/.test(text);
  }

  public static async translateToArabic(text: string): Promise<string> {
    const trimmed = (text || '').trim();
    if (!trimmed) return '';

    // If it's already completely Arabic, return directly
    if (/^[\u0600-\u06FF\s\d\p{P}]+$/u.test(trimmed)) {
      return trimmed;
    }

    // Method 1: Internal dev server middleware (no CORS issues)
    try {
      const res = await fetch(`/api/translate?text=${encodeURIComponent(trimmed)}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.translated && data.translated.trim()) {
          return data.translated.trim();
        }
      }
    } catch (e) {
      console.warn('API route translation fallback:', e);
    }

    // Method 2: Direct Google Translate Endpoint
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ar&dt=t&q=${encodeURIComponent(trimmed)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && Array.isArray(data[0])) {
          const translatedParts = data[0]
            .map((item: any) => (Array.isArray(item) && item[0] ? item[0] : ''))
            .filter(Boolean);
          const result = translatedParts.join('').trim();
          if (result) return result;
        }
      }
    } catch (e) {
      console.warn('Direct Google translate fallback:', e);
    }

    // Method 3: MyMemory API with autodetect to Arabic
    try {
      const memUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=autodetect|ar`;
      const res = await fetch(memUrl);
      if (res.ok) {
        const data = await res.json();
        if (data?.responseData?.translatedText) {
          const trans = data.responseData.translatedText.trim();
          if (trans && trans !== trimmed) {
            return trans;
          }
        }
      }
    } catch (e) {
      console.warn('MyMemory fallback:', e);
    }

    return trimmed;
  }

  public static async formatArabicCaption(rawTitle: string = '', platform: string = 'TikTok'): Promise<string> {
    const raw = (rawTitle || '').trim();
    if (!raw) {
      return `مقطع فيديو رائع من ${platform}\n\n#اكسبلور #ترند #فيديو`;
    }

    // Strip hashtags from main title text using FilenameUtils
    const cleanMainText = FilenameUtils.stripHashtags(raw);
    const existingHashtags = FilenameUtils.extractHashtags(raw);

    let arabicTitle = '';
    if (cleanMainText) {
      arabicTitle = await this.translateToArabic(cleanMainText);
    } else {
      arabicTitle = `مقطع مميز من ${platform}`;
    }

    // Arabic virality hashtags to append to caption
    const defaultArabicTags = ['#اكسبلور', '#ترند', '#فيديو', '#تيك_توك'];
    
    // Filter existing hashtags: keep Arabic ones or viral common ones like #fyp, #viral, #shorts
    const relevantExistingTags = existingHashtags.filter(tag => 
      this.containsArabic(tag) || /^(#fyp|#viral|#shorts|#reels|#trending)$/i.test(tag)
    );

    const combinedTags = Array.from(new Set([...relevantExistingTags, ...defaultArabicTags])).slice(0, 6);

    let finalCaption = `${arabicTitle}\n\n${combinedTags.join(' ')}`;
    return finalCaption.trim();
  }
}

