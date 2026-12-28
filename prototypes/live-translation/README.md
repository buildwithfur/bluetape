# Live translation test (throwaway)

Speech becomes English text on this machine with NVIDIA Parakeet, then OpenRouter
translates it into Burmese and Indonesian. Not part of the app.

```sh
python3 -m venv .venv && .venv/bin/pip install sherpa-onnx numpy aiohttp
B=https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models
curl -L "$B/sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-streaming-560ms.tar.bz2" | tar xj
PARAKEET_DIR=$PWD/sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-streaming-560ms \
  OPENROUTER_API_KEY=... .venv/bin/python server.py
```

- Talk: http://localhost:8790 on this machine. Browsers allow the microphone only on localhost or https.
- Read: `http://<this machine's address>:8790/read?lang=my` (or `lang=id`) on a phone on the same Wi-Fi.
- Numbers: http://localhost:8790/stats
- `FAKE=1` runs it without OpenRouter.

Audio is not saved. The text goes to OpenRouter, and anyone on the same Wi-Fi can open the pages while it runs.
