"""Throwaway test: speech -> English text (Parakeet, on this machine) -> Burmese / Indonesian (OpenRouter).

/        talk (needs localhost or https for the microphone)
/read    read on another device, ?lang=my or ?lang=id
Audio is never written to disk. Set FAKE=1 to run without OpenRouter.
"""
import asyncio, json, os, statistics, sys, time
from pathlib import Path

import numpy as np
import sherpa_onnx
from aiohttp import ClientSession, ClientTimeout, WSMsgType, web

HERE = Path(__file__).parent
MODEL_DIR = Path(os.environ["PARAKEET_DIR"])
MODEL = os.environ.get("TRANSLATE_MODEL", "google/gemini-3.5-flash-lite")
KEY = os.environ.get("OPENROUTER_API_KEY", "")
FAKE = os.environ.get("FAKE") == "1"
PORT = int(os.environ.get("PORT", "8790"))
LANGS = {"my": "Burmese (Myanmar language, မြန်မာဘာသာ, never Malay)", "id": "Indonesian (Bahasa Indonesia)"}
MIN_GAP = 0.7  # seconds between translations of a sentence still being spoken
MAX_SENTENCES = 200

recognizer = sherpa_onnx.OnlineRecognizer.from_transducer(
    tokens=str(MODEL_DIR / "tokens.txt"),
    encoder=str(MODEL_DIR / "encoder.int8.onnx"),
    decoder=str(MODEL_DIR / "decoder.int8.onnx"),
    joiner=str(MODEL_DIR / "joiner.int8.onnx"),
    num_threads=4,
    enable_endpoint_detection=True,
    rule1_min_trailing_silence=2.4,
    rule2_min_trailing_silence=0.9,
    rule3_min_utterance_length=15,
)


class Talk:
    def __init__(self):
        self.sentences, self.readers, self.listening = [], set(), False
        self.ms = {k: [] for k in LANGS}
        self.errors, self.tokens_in, self.tokens_out, self.cost = 0, 0, 0, 0.0

    async def send(self, msg, only=None):
        text = json.dumps(msg, ensure_ascii=False)
        for ws in [only] if only else list(self.readers):
            try:
                await ws.send_str(text)
            except (ConnectionError, RuntimeError):
                self.readers.discard(ws)


talk = Talk()


def prompt(lang):
    return (
        f"Translate live speech from a parent to their household helper into {LANGS[lang]}. "
        "Use simple, polite, everyday spoken words. The text comes from speech recognition, so fix an obvious mishearing. "
        "Translate only the CURRENT text; earlier lines are context. If it is unfinished, translate what is there and do not guess the rest. "
        "Keep names, numbers, times and every 'not' exactly. Reply with the translation only."
    )


async def translate(session, lang, text, before):
    if FAKE:
        await asyncio.sleep(0.4)
        return f"[{lang}] {text}"
    body = {
        "model": MODEL,
        "temperature": 0.1,
        "max_tokens": 400,
        "reasoning": {"enabled": False},
        "provider": {"data_collection": "deny", "sort": "latency"},
        "messages": [
            {"role": "system", "content": prompt(lang)},
            {"role": "user", "content": "EARLIER:\n" + "\n".join(before) + "\n\nCURRENT:\n" + text},
        ],
    }
    async with session.post(
        "https://openrouter.ai/api/v1/chat/completions", json=body, headers={"Authorization": f"Bearer {KEY}"}
    ) as r:
        data = await r.json()
        if r.status != 200:
            raise RuntimeError(f"HTTP {r.status}")
    usage = data.get("usage") or {}
    talk.tokens_in += usage.get("prompt_tokens", 0)
    talk.tokens_out += usage.get("completion_tokens", 0)
    talk.cost += usage.get("cost") or 0
    return (data["choices"][0]["message"]["content"] or "").strip()


async def keep_translated(session, s, lang):
    """One translation at a time per sentence and language, always of the newest words."""
    done, failures = None, 0
    while True:
        text, final = s["en"], s["final"]
        if (text, final) != done and text:
            if done is None or text != done[0]:
                started = time.monotonic()
                try:
                    before = [x["en"] for x in talk.sentences if x["n"] < s["n"]][-2:]
                    out = await translate(session, lang, text, before)
                    talk.ms[lang].append((time.monotonic() - started) * 1000)
                    failures = 0
                except Exception as e:  # shown on the page and retried
                    talk.errors += 1
                    failures += 1
                    print("translate failed:", type(e).__name__, e, file=sys.stderr)
                    if failures >= 3 and s["final"]:
                        s["failed"] = True
                        await talk.send({"type": "sentence", "s": s})
                        return
                    await asyncio.sleep(0.5)
                    continue
                s["tr"][lang] = out
            done = (text, final)
            if final:
                s["ready"][lang] = True
            s["rev"] += 1
            await talk.send({"type": "sentence", "s": s})
        if final and done == (s["en"], True):
            return
        await asyncio.sleep(MIN_GAP if not s["final"] else 0.02)


def new_sentence(session, tasks):
    s = {"n": len(talk.sentences), "en": "", "final": False, "rev": 0, "tr": {}, "ready": {}}
    talk.sentences.append(s)
    for lang in LANGS:
        tasks.add(asyncio.create_task(keep_translated(session, s, lang)))
    return s


def decode(stream, samples):
    stream.accept_waveform(16000, samples)
    while recognizer.is_ready(stream):
        recognizer.decode_stream(stream)
    return recognizer.get_result(stream).strip(), recognizer.is_endpoint(stream)


async def mic(request):
    ws = web.WebSocketResponse(max_msg_size=1 << 20)
    await ws.prepare(request)
    if talk.listening:
        await ws.close(code=4000, message=b"already talking")
        return ws
    talk.listening = True
    await talk.send({"type": "listening", "on": True})
    session, tasks, s = request.app["http"], set(), None
    stream, loop = recognizer.create_stream(), asyncio.get_running_loop()
    try:
        async for m in ws:
            if m.type != WSMsgType.BINARY:
                break
            samples = np.frombuffer(m.data, dtype="<i2").astype("float32") / 32768
            text, end = await loop.run_in_executor(None, decode, stream, samples)
            if text and s is None and len(talk.sentences) < MAX_SENTENCES:
                s = new_sentence(session, tasks)
            if s and text and text != s["en"]:
                s["en"], s["rev"] = text, s["rev"] + 1
                await talk.send({"type": "sentence", "s": s})
            if end:
                recognizer.reset(stream)
                if s:
                    s["final"] = True
                s = None
    finally:
        text, _ = await loop.run_in_executor(None, decode, stream, np.zeros(16000, "float32"))
        if s:
            s["en"], s["final"] = text or s["en"], True
        talk.listening = False
        await talk.send({"type": "listening", "on": False})
        await asyncio.gather(*tasks, return_exceptions=True)
    return ws


async def watch(request):
    ws = web.WebSocketResponse(heartbeat=15)
    await ws.prepare(request)
    talk.readers.add(ws)
    await talk.send({"type": "all", "sentences": talk.sentences, "on": talk.listening}, only=ws)
    async for _ in ws:
        pass
    talk.readers.discard(ws)
    return ws


async def clear(_):
    if not talk.listening:
        talk.sentences.clear()
        await talk.send({"type": "all", "sentences": [], "on": False})
    return web.json_response({"ok": not talk.listening})


async def stats(_):
    out = {"model": "fake" if FAKE else MODEL, "errors": talk.errors, "tokens_in": talk.tokens_in,
           "tokens_out": talk.tokens_out, "cost_usd": round(talk.cost, 6)}
    for k, v in talk.ms.items():
        if v:
            out[k] = {"calls": len(v), "median_ms": round(statistics.median(v)), "slowest_ms": round(max(v))}
    return web.json_response(out)


def page(name):
    async def handler(_):
        return web.FileResponse(HERE / name, headers={"Cache-Control": "no-store"})
    return handler


async def http(app):
    app["http"] = ClientSession(timeout=ClientTimeout(total=8))
    yield
    await app["http"].close()


app = web.Application()
app.cleanup_ctx.append(http)
app.add_routes([web.get("/", page("talk.html")), web.get("/read", page("read.html")), web.get("/mic", mic),
                web.get("/watch", watch), web.post("/clear", clear), web.get("/stats", stats)])
if __name__ == "__main__":
    if not FAKE and not KEY:
        sys.exit("OPENROUTER_API_KEY is missing")
    web.run_app(app, host="0.0.0.0", port=PORT)
