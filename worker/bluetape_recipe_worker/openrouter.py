"""The settings every OpenRouter call shares.

OpenRouter picks which company runs a model, and moves to another when one is
down. `data_collection: deny` leaves out companies that keep or train on the text.
Google AI Studio is left out too: its terms rule out apps that people under 18 use.
Vertex, Google's other host, stays.
"""

from __future__ import annotations

PROVIDER = {"data_collection": "deny", "ignore": ["google-ai-studio"]}

# Only this host opens a YouTube link.
YOUTUBE_PROVIDER = {
    "data_collection": "deny",
    "only": ["google-ai-studio"],
    "allow_fallbacks": False,
}

# Reads pictures when the vision model fails.
FALLBACK_MODEL = "deepseek/deepseek-v4.1-flash-1214"

# Gemini refuses "none"; the others spend their reply budget on thinking.
REASONING = {"google/gemini-3.6-flash": "minimal"}


def reasoning_for(model: str) -> dict[str, str]:
    return {"effort": REASONING.get(model, "none")}
