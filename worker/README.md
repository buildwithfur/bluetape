# Recipe worker

Convex dispatches a specific recipe-import job to this authenticated Railway HTTP worker when it is created or retried. The worker claims only that job from Convex, so Railway can use Serverless sleep between imports rather than polling an empty queue. Websites use Recipe JSON-LD first and bounded readable HTML second. Social imports use a progressive evidence ladder: caption/description, a bounded set of non-social recipe links found in that text, original-language subtitles, audio transcription, then low-resolution video frames. A linked page is read only when the social text does not already contain a usable recipe, is accepted only when it yields a complete recipe on its own, and the saved source remains the original social post. Instagram carousel metadata tolerates still-image child errors; when its caption is incomplete, `gallery-dl` downloads a bounded set of carousel images for vision review. Each later stage runs only when the LLM judges the accumulated evidence incomplete. Audio transcription uses OpenRouter's `openai/whisper-large-v3-turbo` through its OpenAI-compatible transcription endpoint and reuses `OPENROUTER_API_KEY` by default.

Direct source access is always attempted first. To retry bot-detected or blocked requests through DataImpulse, set `DATAIMPULSE_PROXY_URL` to an HTTP proxy URL whose username includes `sessid.{session}`. The worker replaces `{session}` with a new value for each attempt and reuses that proxy session for the rest of it. The log line `proxy_retry` shows when it is used.

When YouTube also refuses the proxy, Gemini opens the video itself through Google AI Studio (`youtube_blocked` in the log). It reads public videos only, and the video's length isn't known beforehand, so `MAX_VIDEO_SECONDS` can't be checked. Try it with `scripts/try_youtube.py`. Google's terms for AI Studio rule out apps that people under 18 use; it was kept on purpose. `WATCH_BLOCKED_YOUTUBE=off` turns it off, and a blocked import then fails as it did before.

Proxy credentials are never sent to Convex or the browser.

Public-only is intentional. If a provider redirects `gallery-dl` to login, the worker reports `login_required`; it does not read browser cookies or accept user session uploads.

Copy `.env.example` to `.env`, set the same `RECIPE_WORKER_SECRET` in Convex and the worker, then run:

```sh
docker compose -f docker-compose.recipe.yml up --build
```

Downloaded audio, video, sampled frames, and other working media live only in a per-job temporary directory and are removed after each attempt. A source thumbnail, when available and no larger than `MAX_SOURCE_IMAGE_BYTES` (default 8 MiB), is uploaded to Convex file storage so recipe cards do not depend on expiring provider URLs.

OpenRouter chooses which company runs each model, without those that keep or train on the text and without Google AI Studio. Only a blocked YouTube video goes to a fixed one, Google AI Studio. After changing `OPENROUTER_VISION_MODEL`, run `scripts/try_image.py`.
