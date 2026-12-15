"""Translate frontend/src/locales/source.json into en/ms/zh/ja via the Emergent LLM key.

Incremental: keeps existing translations, only sends missing strings.
Run: cd /app/backend && python scripts/translate_ui.py
"""

import asyncio
import json
import os
import re
import uuid
from pathlib import Path

from dotenv import load_dotenv
from emergentintegrations.llm.chat import LlmChat, StreamDone, TextDelta, UserMessage

load_dotenv(Path(__file__).parent.parent / ".env")
LOC = Path(__file__).parent.parent.parent / "frontend" / "src" / "locales"
LANGS = {"en": "English", "ms": "Bahasa Melayu (Malaysia)", "zh": "Simplified Chinese", "ja": "Japanese"}
BATCH = 120
SYSTEM = ("You are a professional software localizer for SIGAPRA, a warehouse & material inventory app of a power plant "
          "(PT PLN Nusantara Power). Translate Indonesian UI strings concisely and naturally for buttons, labels and messages.")


async def translate_batch(lang: str, items: list[str]) -> dict[str, str]:
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"i18n-{lang}-{uuid.uuid4()}", system_message=SYSTEM
                   ).with_model("anthropic", "claude-sonnet-4-5-20250929")
    prompt = (f"Translate each Indonesian string into {LANGS[lang]}.\nRules: keep placeholders like {{0}} {{1}} exactly; keep emojis, "
              "symbols (→ · • ✓ %), numbers, codes and acronyms (WO, SKU, SAP, PO, BSTB, PDF, Excel, CSV, QR, WA, WhatsApp, USB, NIP/NID, PCS) unchanged; "
              "keep brand names (SIGAPRA, PLN, ULPLTD Sei Raya). Return ONLY a JSON object mapping every original string (exact key) to its translation.\n\n"
              + json.dumps(items, ensure_ascii=False))
    text = ""
    async for ev in chat.stream_message(UserMessage(text=prompt)):
        if isinstance(ev, TextDelta):
            text += ev.content
        elif isinstance(ev, StreamDone):
            break
    m = re.search(r"\{.*\}", text, re.S)
    data = json.loads(m.group(0)) if m else {}
    return {k: v for k, v in data.items() if k in items and isinstance(v, str)}


async def run_lang(lang: str, source: list[str]) -> None:
    path = LOC / f"{lang}.json"
    cur: dict[str, str] = json.loads(path.read_text()) if path.exists() else {}
    cur = {k: v for k, v in cur.items() if k in source}
    missing = [s for s in source if s not in cur]
    for i in range(0, len(missing), BATCH):
        chunk = missing[i:i + BATCH]
        for attempt in range(2):
            try:
                cur.update(await translate_batch(lang, chunk))
                break
            except Exception as exc:  # retry once on malformed JSON / transient errors
                print(lang, "batch failed", attempt, exc)
        path.write_text(json.dumps(dict(sorted(cur.items())), ensure_ascii=False, indent=1))
        print(f"{lang}: {len(cur)}/{len(source)}")


async def main() -> None:
    source = json.loads((LOC / "source.json").read_text())
    await asyncio.gather(*(run_lang(lang, source) for lang in LANGS))


if __name__ == "__main__":
    asyncio.run(main())
