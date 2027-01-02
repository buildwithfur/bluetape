"""Reads a recipe off pictures with the real vision model. One paid call.

    cd worker
    OPENROUTER_API_KEY=... uv run python -m scripts.try_image [picture...]

Without a picture it reads tests/recipe-card.png, which says: Tomato egg soup,
3 tomatoes, 2 eggs, 500 ml stock, and three steps.
"""

from __future__ import annotations

import os
import sys
import time
from pathlib import Path
from types import SimpleNamespace

from bluetape_recipe_worker.extract import _parse_llm

CARD = Path(__file__).parent.parent / "tests" / "recipe-card.png"

model = os.environ.get("OPENROUTER_VISION_MODEL", "google/gemini-3.6-flash")
settings = SimpleNamespace(
    openrouter_api_key=os.environ["OPENROUTER_API_KEY"],
    openrouter_vision_model=model,
    openrouter_model=model,
)
started = time.monotonic()
recipe = _parse_llm(
    settings,
    source="TITLE:\n\nCAPTION OR DESCRIPTION:\nDinner!",
    images=[Path(name) for name in sys.argv[1:]] or [CARD],
)
print(model, f"{time.monotonic() - started:.1f} s")
print(recipe.model_dump_json(indent=2))
