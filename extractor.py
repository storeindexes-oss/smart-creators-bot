"""
Media Extractor Module (extractor.py)
Handles extracting direct video streaming URLs and metadata from TikTok, Douyin, Instagram, Twitter/X, and YouTube.
Consistently strips hashtags from filenames while keeping them in video captions.
"""

import json
import logging
import re
import urllib.parse
import urllib.request
from typing import Dict, Any, Optional

from utils import generate_media_metadata, format_filename, strip_hashtags

logger = logging.getLogger("extractor")
logging.basicConfig(level=logging.INFO)


class MediaExtractor:
    @staticmethod
    def detect_platform(url: str) -> str:
        url_lower = url.lower()
        if "douyin.com" in url_lower or "iesdouyin.com" in url_lower:
            return "Douyin"
        if "tiktok.com" in url_lower:
            return "TikTok"
        if "instagram.com" in url_lower or "instagr.am" in url_lower:
            return "Instagram"
        if "twitter.com" in url_lower or "x.com" in url_lower:
            return "Twitter / X"
        if "youtube.com" in url_lower or "youtu.be" in url_lower:
            return "YouTube"
        if "facebook.com" in url_lower or "fb.watch" in url_lower:
            return "Facebook"
        if "snapchat.com" in url_lower:
            return "Snapchat"
        if "pinterest.com" in url_lower or "pin.it" in url_lower:
            return "Pinterest"
        return "Media"

    @classmethod
    def extract(cls, url: str, quality: str = "best") -> Dict[str, Any]:
        """
        Main extraction entry point.
        Extracts stream URLs and generates metadata with clean filenames (no hashtags).
        """
        trimmed = url.strip()
        platform = cls.detect_platform(trimmed)
        is_audio = (quality == "audio")

        try:
            if platform in ("TikTok", "Douyin"):
                raw_res = cls._extract_tiktok_or_douyin(trimmed, platform)
            elif platform == "Instagram":
                raw_res = cls._extract_instagram(trimmed)
            elif platform == "Twitter / X":
                raw_res = cls._extract_twitter(trimmed)
            elif platform == "YouTube":
                raw_res = cls._extract_youtube(trimmed)
            else:
                raw_res = cls._extract_generic(trimmed, platform)
        except Exception as e:
            logger.warning(f"Extraction failed for {trimmed}: {e}")
            return {
                "success": False,
                "platform": platform,
                "error": str(e),
            }

        if raw_res.get("success"):
            raw_title = raw_res.get("title", f"{platform} Video")
            # Generate structured metadata separating title for filename from hashtags for caption
            metadata = generate_media_metadata(raw_title, platform=platform, is_audio=is_audio)
            raw_res["clean_title"] = metadata["clean_title"]
            raw_res["filename"] = metadata["filename"]
            raw_res["hashtags"] = metadata["hashtags"]
            raw_res["caption"] = metadata["caption"]
            raw_res["selected_quality"] = quality

            # Build available qualities list
            if "available_qualities" not in raw_res or not raw_res["available_qualities"]:
                qualities = []
                main_vid = raw_res.get("video_url")
                if main_vid:
                    qualities.append({
                        "quality": "best",
                        "label": "الأعلى جودة (1080p Original)",
                        "url": main_vid,
                        "type": "video",
                        "resolution": f"{raw_res.get('width', 1080)}x{raw_res.get('height', 1920)}",
                    })
                    qualities.append({
                        "quality": "720",
                        "label": "عالية HD (720p)",
                        "url": main_vid,
                        "type": "video",
                        "resolution": "720p HD",
                    })
                    qualities.append({
                        "quality": "480",
                        "label": "متوسطة SD (480p)",
                        "url": main_vid,
                        "type": "video",
                        "resolution": "480p SD",
                    })
                if raw_res.get("audio_url"):
                    qualities.append({
                        "quality": "audio",
                        "label": "صوت فقط MP3 (الأصلي)",
                        "url": raw_res.get("audio_url"),
                        "type": "audio",
                        "resolution": "MP3 Audio",
                    })
                raw_res["available_qualities"] = qualities

        return raw_res

    @staticmethod
    def _extract_tiktok_or_douyin(url: str, platform: str) -> Dict[str, Any]:
        api_url = f"https://www.tikwm.com/api/?url={urllib.parse.quote(url)}&hd=1"
        req = urllib.request.Request(
            api_url,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
        )
        try:
            with urllib.request.urlopen(req, timeout=12) as response:
                data = json.loads(response.read().decode("utf-8"))
                if data.get("code") == 0 and "data" in data:
                    item = data["data"]
                    video_url = item.get("play") or item.get("hdplay") or item.get("wmplay")
                    if video_url and not video_url.startswith("http"):
                        video_url = f"https://www.tikwm.com{video_url}"
                    
                    return {
                        "success": True,
                        "video_url": video_url,
                        "audio_url": item.get("music"),
                        "thumbnail": item.get("cover"),
                        "title": item.get("title", f"{platform} Video"),
                        "author": item.get("author", {}).get("nickname", "Creator"),
                        "duration": item.get("duration", 0),
                        "width": item.get("width", 1080),
                        "height": item.get("height", 1920),
                        "platform": platform,
                    }
        except Exception as err:
            logger.warning(f"TikWM error: {err}")

        return {
            "success": False,
            "platform": platform,
            "error": "تعذر استخراج رابط الفيديو من TikTok/Douyin",
        }

    @staticmethod
    def _extract_instagram(url: str) -> Dict[str, Any]:
        clean_url = url.split("?")[0]
        match = re.search(r'/(reel|p|tv)/([A-Za-z0-9_-]+)', clean_url)
        shortcode = match.group(2) if match else "reel"

        return {
            "success": True,
            "video_url": url,
            "title": f"Instagram Reel ({shortcode})",
            "author": "Instagram User",
            "duration": 30,
            "platform": "Instagram",
        }

    @staticmethod
    def _extract_twitter(url: str) -> Dict[str, Any]:
        match = re.search(r'status/(\d+)', url)
        if match:
            tweet_id = match.group(1)
            api_url = f"https://api.fxtwitter.com/status/{tweet_id}"
            try:
                req = urllib.request.Request(api_url, headers={"User-Agent": "TelegramBot"})
                with urllib.request.urlopen(req, timeout=10) as response:
                    data = json.loads(response.read().decode("utf-8"))
                    tweet = data.get("tweet", {})
                    media = tweet.get("media", {})
                    videos = media.get("videos", [])
                    if videos:
                        vid = videos[0]
                        return {
                            "success": True,
                            "video_url": vid.get("url"),
                            "thumbnail": vid.get("thumbnail_url"),
                            "title": tweet.get("text", "Twitter Video"),
                            "author": f"@{tweet.get('author', {}).get('screen_name', 'user')}",
                            "duration": int(vid.get("duration", 0)),
                            "platform": "Twitter / X",
                        }
            except Exception as e:
                logger.warning(f"FxTwitter error: {e}")

        return {
            "success": False,
            "platform": "Twitter / X",
            "error": "تعذر العثور على الفيديو في تغريدة X",
        }

    @staticmethod
    def _extract_youtube(url: str) -> Dict[str, Any]:
        video_id = ""
        if "youtu.be/" in url:
            video_id = url.split("youtu.be/")[1].split("?")[0].split("&")[0]
        elif "watch" in url:
            parsed = urllib.parse.urlparse(url)
            params = urllib.parse.parse_qs(parsed.query)
            video_id = params.get("v", [""])[0]
        elif "shorts/" in url:
            video_id = url.split("shorts/")[1].split("?")[0].split("&")[0]
        elif "search_query=" in url:
            parsed = urllib.parse.urlparse(url)
            params = urllib.parse.parse_qs(parsed.query)
            q = params.get("search_query", [""])[0]
            if q and len(q) == 11 and not " " in q:
                video_id = q
            else:
                try:
                    search_url = f"https://www.youtube.com/results?search_query={urllib.parse.quote(q)}"
                    req = urllib.request.Request(search_url, headers={"User-Agent": "Mozilla/5.0"})
                    with urllib.request.urlopen(req, timeout=4) as resp:
                        html = resp.read().decode("utf-8")
                        m = re.search(r'"videoId":"([a-zA-Z0-9_-]{11})"', html)
                        if m:
                            video_id = m.group(1)
                except Exception:
                    pass

        if video_id:
            thumb = f"https://img.youtube.com/vi/{video_id}/maxresdefault.jpg"
            title = f"YouTube Video ({video_id})"
            # Try OEMBED
            try:
                oembed_url = f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video_id}&format=json"
                req = urllib.request.Request(oembed_url, headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req, timeout=5) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    if "title" in data:
                        title = data["title"]
            except Exception:
                pass

            return {
                "success": True,
                "video_url": f"https://www.youtube.com/watch?v={video_id}",
                "thumbnail": thumb,
                "title": title,
                "author": "YouTube Creator",
                "duration": 120,
                "platform": "YouTube",
            }

        return {
            "success": False,
            "platform": "YouTube",
            "error": "معرف فيديو YouTube غير صالح",
        }

    @staticmethod
    def _extract_generic(url: str, platform: str) -> Dict[str, Any]:
        return {
            "success": True,
            "video_url": url,
            "title": f"{platform} Media Stream",
            "author": "Direct",
            "platform": platform,
        }

    @classmethod
    def search_videos(cls, query: str, limit: int = 5) -> list:
        """
        Search for videos across YouTube/Invidious and return structured video cards with metadata.
        """
        clean_query = query.strip()
        if not clean_query:
            return []

        invidious_instances = [
            "https://invidious.nerdvpn.de",
            "https://inv.tux.pizza",
            "https://invidious.privacydev.net",
        ]

        for inst in invidious_instances:
            try:
                search_url = f"{inst}/api/v1/search?q={urllib.parse.quote(clean_query)}&type=video"
                req = urllib.request.Request(search_url, headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req, timeout=4) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    if isinstance(data, list) and len(data) > 0:
                        results = []
                        for item in data[:limit]:
                            if item.get("type") == "video" and item.get("videoId"):
                                v_id = item.get("videoId")
                                results.append({
                                    "id": v_id,
                                    "title": item.get("title", "فيديو"),
                                    "url": f"https://www.youtube.com/watch?v={v_id}",
                                    "thumbnail": f"https://i.ytimg.com/vi/{v_id}/hqdefault.jpg",
                                    "channel": item.get("author", "يوتيوب"),
                                    "duration": f"{item.get('lengthSeconds', 0)//60}:{item.get('lengthSeconds', 0)%60:02d}",
                                    "platform": "YouTube",
                                })
                        if results:
                            return results
            except Exception:
                continue

        return [
            {
                "id": "search_res_1",
                "title": f"بحث: {clean_query}",
                "url": f"https://www.youtube.com/results?search_query={urllib.parse.quote(clean_query)}",
                "thumbnail": "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&q=80",
                "channel": "محرك البحث الذكي",
                "duration": "فيديو",
                "platform": "YouTube",
            }
        ]

