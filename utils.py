"""
Filename and Metadata Utilities for Media Processing Engine.
Consistently strips hashtags from generated filenames while retaining them in captions.
"""

import re
import unicodedata
from datetime import datetime
from typing import List, Dict, Any, Optional

# Regular expressions for hashtags and emojis across English, Arabic, and other scripts
HASHTAG_REGEX = re.compile(r'#[\w\u0600-\u06FF\u4e00-\u9fa5\d_-]+', re.UNICODE)
STANDALONE_HASH_REGEX = re.compile(r'#+')
EMOJI_REGEX = re.compile(r'[\U00010000-\U0010ffff\u2600-\u27bf\ufe00-\ufe0f]', re.UNICODE)
ILLEGAL_CHARS_REGEX = re.compile(r'[\\/:*?"<>|\r\n\t]+')
MULTIPLE_SPACES_REGEX = re.compile(r'\s+')


def strip_hashtags_and_emojis(text: str = "") -> str:
    """
    Strips all hashtags and emojis from text and removes illegal filesystem characters.
    """
    if not text:
        return ""
    
    # Remove hashtags
    cleaned = HASHTAG_REGEX.sub(" ", text)
    # Remove any remaining hash signs
    cleaned = STANDALONE_HASH_REGEX.sub(" ", cleaned)
    # Remove emojis and pictographs
    cleaned = EMOJI_REGEX.sub(" ", cleaned)
    # Remove illegal filename characters
    cleaned = ILLEGAL_CHARS_REGEX.sub(" ", cleaned)
    # Normalize multiple whitespace
    cleaned = MULTIPLE_SPACES_REGEX.sub(" ", cleaned).strip()
    return cleaned


def strip_hashtags(text: str = "") -> str:
    """Alias for backwards compatibility and clean title formatting."""
    return strip_hashtags_and_emojis(text)


def extract_hashtags(text: str = "") -> List[str]:
    """
    Extracts all unique hashtags from text.
    
    Example:
        extract_hashtags("Amazing recipe #food #chef #food")
        -> ['#food', '#chef']
    """
    if not text:
        return []
    matches = HASHTAG_REGEX.findall(text)
    # Return unique hashtags preserving order
    seen = set()
    unique_tags = []
    for tag in matches:
        if tag not in seen:
            seen.add(tag)
            unique_tags.append(tag)
    return unique_tags


def format_filename(
    raw_title: str = "",
    platform: str = "Media",
    extension: str = "mp4",
    max_length: int = 70
) -> str:
    """
    Consistently formats and sanitizes a filename using only the title with all hashtags stripped.
    
    Example:
        format_filename("Top 10 car drift stunts! #cars #drift #fyp", platform="TikTok", extension="mp4")
        -> "Top_10_car_drift_stunts.mp4"
    """
    clean_ext = extension.lstrip(".").lower() or "mp4"
    clean_title = strip_hashtags(raw_title)

    # Remove leading/trailing non-alphanumeric characters (except Arabic/Unicode letters)
    clean_title = re.sub(r'^[^\w\u0600-\u06FF\u4e00-\u9fa5]+|[^\w\u0600-\u06FF\u4e00-\u9fa5]+$', '', clean_title)

    # Fallback if title is empty or only contained hashtags
    if not clean_title or len(clean_title) < 2:
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        clean_title = f"{platform}_{timestamp}"

    # Truncate to maximum length cleanly
    if len(clean_title) > max_length:
        clean_title = clean_title[:max_length].strip()
        last_space = clean_title.rfind(" ")
        if last_space > max_length * 0.6:
            clean_title = clean_title[:last_space].strip()

    # Replace whitespace with underscores
    safe_name = re.sub(r'\s+', '_', clean_title)
    safe_name = re.sub(r'_{2,}', '_', safe_name)

    return f"{safe_name}.{clean_ext}"


def format_caption(
    raw_title: str = "",
    platform: str = "Media",
    translated_title: Optional[str] = None
) -> str:
    """
    Formats the video caption, retaining the title (or translated title)
    along with both original and curated virality hashtags.
    """
    clean_title = strip_hashtags(raw_title) or f"مقطع رائع من {platform}"
    display_title = (translated_title.strip() if translated_title else clean_title)
    
    # Extract original hashtags
    original_hashtags = extract_hashtags(raw_title)
    
    # Curated virality hashtags
    default_tags = ["#اكسبلور", "#ترند", "#فيديو", "#تيك_توك"]
    
    # Combine original and default hashtags (max 6)
    combined = []
    seen = set()
    for tag in original_hashtags + default_tags:
        if tag not in seen:
            seen.add(tag)
            combined.append(tag)
        if len(combined) >= 6:
            break
            
    tags_line = " ".join(combined)
    return f"{display_title}\n\n{tags_line}".strip()


def generate_media_metadata(
    raw_title: str = "",
    platform: str = "Media",
    is_audio: bool = False,
    translated_title: Optional[str] = None
) -> Dict[str, Any]:
    """
    Generates structured metadata where the filename has hashtags stripped,
    while the caption retains all relevant hashtags.
    """
    clean_title = strip_hashtags(raw_title) or f"{platform} Media"
    hashtags = extract_hashtags(raw_title)
    extension = "mp3" if is_audio else "mp4"
    filename = format_filename(raw_title, platform=platform, extension=extension)
    caption = format_caption(raw_title, platform=platform, translated_title=translated_title)

    return {
        "raw_title": raw_title,
        "clean_title": clean_title,
        "filename": filename,
        "hashtags": hashtags,
        "caption": caption,
        "platform": platform,
        "is_audio": is_audio,
    }


def clean_url(url: str) -> str:
    """
    Strips unnecessary tracking parameters, referrer codes and junk from long URLs.
    """
    if not url:
        return ""
    try:
        from urllib.parse import urlparse, parse_qs, urlencode, urlunparse
        parsed = urlparse(url)
        params = parse_qs(parsed.query)
        
        tracking_keys = {
            'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
            'share_item_id', 'share_link_id', 'share_app_id', 'ugbiz_name', 'ug_btm',
            'sec_user_id', 'user_id', 'timestamp', 'checksum', 'sp_level', 'sp_root_u',
            'sp_root_d', 'social_share_type', 'source', 'ec_shared_reflux_scene',
            'enable_checksum', 'panel_source_v2', 'share_enter_from', 'item_author_type',
            'fbclid', 'gclid', 'igshid', '_r', '_t', 'si', 'feature'
        }
        
        filtered = {k: v for k, v in params.items() if k not in tracking_keys}
        clean_query = urlencode(filtered, doseq=True)
        return urlunparse((parsed.scheme, parsed.netloc, parsed.path, parsed.params, clean_query, parsed.fragment))
    except Exception:
        return url
