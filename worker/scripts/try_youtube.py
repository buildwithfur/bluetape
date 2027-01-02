"""Has the real Gemini watch a YouTube video. One or two paid calls.

    cd worker
    OPENROUTER_API_KEY=... uv run python -m scripts.try_youtube URL
"""

from __future__ import annotations

import os
import sys
import time
from types import SimpleNamespace

from bluetape_recipe_worker.client import ClaimedJob
from bluetape_recipe_worker.extract import _youtube_watch_url, extract_watched_youtube

settings = SimpleNamespace(
    openrouter_api_key=os.environ["OPENROUTER_API_KEY"],
    openrouter_vision_model=os.environ.get("OPENROUTER_VISION_MODEL", "google/gemini-3.6-flash"),
    openrouter_model=os.environ.get("OPENROUTER_RECIPE_MODEL", "deepseek/deepseek-v4.1-flash-1214"),
)
url = _youtube_watch_url(sys.argv[1])
if not url:
    sys.exit("Not a YouTube video link")
job = ClaimedJob("try", "try", url, "youtube", "en", "")
started = time.monotonic()
recipe = extract_watched_youtube(settings, SimpleNamespace(stage=lambda *_: None), job, url)
print(f"{time.monotonic() - started:.1f} s")
print(recipe.model_dump_json(indent=2))
