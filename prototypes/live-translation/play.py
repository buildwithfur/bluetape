"""Throwaway: play 16 kHz mono 16-bit wav files into the test server in real time and print the delays."""
import asyncio, json, sys, time, wave

from aiohttp import ClientSession, WSMsgType

BASE = "http://localhost:8790"


async def main():
    clips = [wave.open(p).readframes(10**9) for p in sys.argv[1:]]
    seen, spoken = {}, []
    async with ClientSession() as http, http.ws_connect(BASE + "/watch") as watch, http.ws_connect(BASE + "/mic") as mic:

        async def listen():
            async for m in watch:
                d = json.loads(m.data) if m.type == WSMsgType.TEXT else {}
                if d.get("type") == "sentence":
                    s, now = d["s"], time.monotonic()
                    e = seen.setdefault(s["n"], {})
                    e.setdefault("first_en", now)
                    for lang in s["tr"]:
                        e.setdefault("first_" + lang, now)
                        if s["ready"].get(lang):
                            e.setdefault("final_" + lang, now)
                    e["s"] = s

        async def drain():
            async for _ in mic:
                pass

        first = await mic.receive()
        if first.type != WSMsgType.TEXT:
            sys.exit(f"could not start: {first.data} {first.extra}")
        jobs = [asyncio.create_task(listen()), asyncio.create_task(drain())]

        async def send(pcm):
            tick = time.monotonic()
            for i in range(0, len(pcm), 3200):
                await mic.send_bytes(pcm[i:i + 3200])
                tick += 0.1
                await asyncio.sleep(max(0, tick - time.monotonic()))

        await send(bytes(32000))
        for c in clips:
            start = time.monotonic()
            await send(c)
            spoken.append((start, time.monotonic()))
            await send(bytes(64000))
        await mic.close()
        await asyncio.sleep(3)
        for j in jobs:
            j.cancel()
    for n, e in sorted(seen.items()):
        s = e.pop("s")
        clip = max((c for c in spoken if c[0] <= e["first_en"]), key=lambda c: c[0], default=spoken[0])
        print(json.dumps({"n": n, "en": s["en"], "tr": s["tr"],
                          "after_start_s": {k: round(v - clip[0], 2) for k, v in e.items() if k.startswith("first")},
                          "after_end_s": {k: round(v - clip[1], 2) for k, v in e.items() if k.startswith("final")}}, ensure_ascii=False))


asyncio.run(main())
