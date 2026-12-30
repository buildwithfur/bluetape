# Live translation test (throwaway)

ElevenLabs Scribe v3 Live turns speech into English text, then a language model translates it
into Burmese and Indonesian. Both go through OpenRouter. Not part of the app.

```sh
python3 -m venv .venv && .venv/bin/pip install aiohttp
OPENROUTER_API_KEY=... .venv/bin/python server.py
```

- Talk: http://localhost:8790 on this machine. Browsers allow the microphone only on localhost or https.
- Read: `http://<this machine's address>:8790/read?lang=my` (or `lang=id`) on a phone on the same Wi-Fi.
- Numbers: http://localhost:8790/stats
- `play.py a.wav b.wav` plays 16 kHz mono files as if spoken and prints the delays.
- `TRANSLATE_MODEL` changes the translation model, `compare_models.py` compares two.

Audio is not saved here. It goes to OpenRouter and ElevenLabs. Anyone on the same Wi-Fi can open
the pages while it runs.

Parakeet, running on the machine itself, was tried first (commit c4519a8). Furqaan chose ElevenLabs.
