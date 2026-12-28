"""Which company may run each model.

The app names these companies to the people whose text is sent, so a model that
isn't here is refused. Before adding a host, update the consent screen and the
privacy policy. The API keeps the same list in `api/src/lib/openrouter.ts`.
"""

from __future__ import annotations

from typing import Any

HOSTS = {
    "google/gemini-3.6-flash": "google-vertex/global",
    "deepseek/deepseek-v4.1-flash-1214": "deepinfra/fp8",
    "openai/whisper-large-v3-turbo": "deepinfra/us",
}

# Reads pictures when the vision model fails.
FALLBACK_MODEL = "deepseek/deepseek-v4.1-flash-1214"

# Google opens a YouTube link itself only at this address; Vertex refuses one.
YOUTUBE_HOST = "google-ai-studio"


# Gemini refuses "none"; the others spend their reply budget on thinking.
REASONING = {"google/gemini-3.6-flash": "minimal"}


def reasoning_for(model: str) -> dict[str, str]:
    return {"effort": REASONING.get(model, "none")}


def provider_for(model: str) -> dict[str, Any] | None:
    """OpenRouter's provider setting for this model, or None when it has no known host."""
    host = HOSTS.get(model)
    if host is None:
        return None
    return only_host(host)


def only_host(host: str) -> dict[str, Any]:
    return {"only": [host], "allow_fallbacks": False, "data_collection": "deny"}
