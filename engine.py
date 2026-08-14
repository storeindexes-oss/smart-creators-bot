"""
Media Download and Queue Processing Engine (engine.py)
Manages job queue, video processing, metadata formatting, and Telegram delivery.
Uses utils.py to format filenames consistently using only the title (stripping hashtags)
while retaining all hashtags in the video caption.
"""

import asyncio
import logging
import os
import time
from datetime import datetime
from typing import Dict, Any, Optional

from extractor import MediaExtractor
from utils import generate_media_metadata, format_filename, strip_hashtags, format_caption

logger = logging.getLogger("engine")
logging.basicConfig(level=logging.INFO)


class DownloadEngine:
    def __init__(self, download_dir: str = "downloads"):
        self.download_dir = download_dir
        self.jobs: Dict[str, Dict[str, Any]] = {}
        self.results: Dict[str, Dict[str, Any]] = {}
        os.makedirs(self.download_dir, exist_ok=True)

    def create_job(self, url: str, quality: str = "best", chat_id: Optional[str] = None) -> str:
        job_id = f"job_{int(time.time() * 1000)}"
        self.jobs[job_id] = {
            "job_id": job_id,
            "url": url.strip(),
            "quality": quality,
            "chat_id": chat_id,
            "status": "queued",
            "progress": 0,
            "text": "قيد الانتظار في طابور المعالجة...",
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
        }
        logger.info(f"[{job_id}] Created download job for {url}")
        return job_id

    async def process_job(self, job_id: str) -> Dict[str, Any]:
        """
        Executes media extraction, cleans filename, preserves caption hashtags, and finishes job.
        """
        job = self.jobs.get(job_id)
        if not job:
            return {"error": "Job not found"}

        job["status"] = "running"
        job["progress"] = 25
        job["text"] = "⏳ جارٍ فك تشفير واستخراج الوسائط..."
        job["started_at"] = datetime.now().isoformat()
        
        url = job["url"]
        quality = job["quality"]
        is_audio = (quality == "audio")

        # Step 1: Extract real stream & metadata
        extraction = MediaExtractor.extract(url, quality=quality)

        if not extraction.get("success"):
            job["status"] = "error"
            job["error"] = extraction.get("error", "Extraction failed")
            job["text"] = "❌ فشل استخراج الوسائط من الرابط"
            logger.error(f"[{job_id}] Extraction error: {job['error']}")
            return job

        job["progress"] = 75
        job["text"] = "📥 تم جلب البيانات... جاري تجهيز الملف وحفظ التنسيق الموحد"

        raw_title = extraction.get("title", "Media Video")
        platform = extraction.get("platform", "Media")

        # Step 2: Format clean filename without hashtags and full caption with hashtags
        metadata = generate_media_metadata(raw_title, platform=platform, is_audio=is_audio)
        clean_filename = metadata["filename"]
        caption = metadata["caption"]
        clean_title = metadata["clean_title"]

        job["status"] = "done"
        job["progress"] = 100
        job["text"] = f"✅ اكتمل التجهيز: {clean_filename}"
        job["completed_at"] = datetime.now().isoformat()

        result = {
            "job_id": job_id,
            "status": "done",
            "media_type": "audio/mp3" if is_audio else "video/mp4",
            "file": extraction.get("video_url") if not is_audio else extraction.get("audio_url", extraction.get("video_url")),
            "filename": clean_filename,
            "clean_title": clean_title,
            "raw_title": raw_title,
            "hashtags": metadata["hashtags"],
            "caption": caption,
            "thumbnail": extraction.get("thumbnail"),
            "duration": extraction.get("duration", 0),
            "available_qualities": extraction.get("available_qualities", []),
            "completed_at": datetime.now().isoformat(),
        }

        self.results[job_id] = result
        logger.info(f"[{job_id}] ✅ Successfully processed media -> Filename: {clean_filename}")
        return result

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        return self.jobs.get(job_id)

    def get_result(self, job_id: str) -> Optional[Dict[str, Any]]:
        return self.results.get(job_id)


# Global singleton instance
engine = DownloadEngine()
