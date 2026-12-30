"""Throwaway: compare translation models on whole and half-finished household sentences. Prints JSON."""
import asyncio, json, os, sys, time

from aiohttp import ClientSession, ClientTimeout

LANGS = {"my": "Burmese (Myanmar language, မြန်မာဘာသာ, never Malay)", "id": "Indonesian (Bahasa Indonesia)"}
MODELS = sys.argv[1:] or ["google/gemini-3.5-flash-lite", "deepseek/deepseek-v4.1-flash-1214"]
TEXTS = [
    "Please take the chicken out of the freezer before lunch.",
    "The kids finish school at 3:30, so please leave the house at 3.",
    "The kids finish school at",
    "Don't use the blue sponge on the pan because it scratches.",
    "Don't use the blue",
    "Milo has a fever. Give him the medicine after dinner, not before.",
    "Milo has a fever. Give him the",
    "We need more eggs, milk, fox toy, and garlic from the market.",
    "If it rains, bring the laundry in and close the balcony door.",
    "I will be home late tonight, so please feed the children first.",
    "Clean the blinds and the fans, but leave the windows for tomorrow.",
    "Boil the rice porridge for 40 minutes and stir it every 10 minutes.",
]


async def one(http, model, lang, text):
    body = {
        "model": model, "temperature": 0.1, "max_tokens": 400,
        "reasoning": {"effort": "minimal"} if "gemini" in model else {"enabled": False}, "provider": {"data_collection": "deny"},
        "messages": [
            {"role": "system", "content": f"Translate live speech from a parent to their household helper into {LANGS[lang]}. "
             "Use simple, polite, everyday spoken words. The text comes from speech recognition, so fix an obvious mishearing. "
             "If it is unfinished, translate what is there and do not guess the rest. "
             "Keep names, numbers, times and every 'not' exactly. Reply with the translation only."},
            {"role": "user", "content": text},
        ],
    }
    start = time.monotonic()
    try:
        async with http.post("https://openrouter.ai/api/v1/chat/completions", json=body,
                             headers={"Authorization": "Bearer " + os.environ["OPENROUTER_API_KEY"]}) as r:
            d = await r.json()
            ms = round((time.monotonic() - start) * 1000)
            if r.status != 200:
                return {"model": model, "lang": lang, "en": text, "error": r.status, "ms": ms}
    except Exception as e:
        return {"model": model, "lang": lang, "en": text, "error": type(e).__name__, "ms": round((time.monotonic() - start) * 1000)}
    return {"model": model, "lang": lang, "en": text, "out": d["choices"][0]["message"]["content"], "ms": ms,
            "host": d.get("provider"), "cost": (d.get("usage") or {}).get("cost")}


async def main():
    async with ClientSession(timeout=ClientTimeout(total=20)) as http:
        gate = asyncio.Semaphore(4)

        async def run(*a):
            async with gate:
                return await one(http, *a)

        rows = await asyncio.gather(*(run(m, l, t) for m in MODELS for l in LANGS for t in TEXTS))
    print(json.dumps(rows, ensure_ascii=False, indent=1))


asyncio.run(main())
