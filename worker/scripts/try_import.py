"""Reads one recipe link with the real models and saves nothing. A few small paid calls.

    cd worker
    OPENROUTER_RECIPE_MODEL=... uv run python -m scripts.try_import URL [en|id|my]

It needs the worker's own environment variables.
"""

from __future__ import annotations

import logging
import sys
import tempfile
import time
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlparse

from bluetape_recipe_worker.client import ClaimedJob
from bluetape_recipe_worker.config import Settings
from bluetape_recipe_worker.extract import SOCIAL_SOURCE_HOSTS, extract_job

logging.basicConfig(level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)
url = sys.argv[1]
locale = sys.argv[2] if len(sys.argv) > 2 else "en"
host = (urlparse(url).hostname or "").removeprefix("www.").removeprefix("m.")
social = next((name for name in SOCIAL_SOURCE_HOSTS if host.endswith(name)), None)
source_type = {"youtu.be": "youtube"}.get(social or "", (social or "website").removesuffix(".com"))
settings = Settings.from_env()
job = ClaimedJob("try", "try", url, source_type, locale, "")
started = time.monotonic()
with tempfile.TemporaryDirectory() as directory:
    recipe = extract_job(settings, SimpleNamespace(stage=lambda *_: None), job, Path(directory))
print(settings.openrouter_model, f"{time.monotonic() - started:.1f} s")
print(recipe.model_dump_json(indent=2))
