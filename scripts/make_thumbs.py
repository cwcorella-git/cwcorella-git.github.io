#!/usr/bin/env python3
"""Make a small webp of every record's picture and keep it in static/resources/thumbs/.

The cards show these instead of the stores' full-size originals (0.3-1.5 MB each, no cache headers).
Existing files are skipped, so re-running only fetches what is new.

    python3 -I scripts/make_thumbs.py            # all records
    python3 -I scripts/make_thumbs.py --limit 20 # first 20 missing (to try it)
"""
import io, json, sys, threading, time, urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlparse
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "static" / "resources" / "thumbs"
WIDTH, QUALITY, MAX_BYTES = 480, 72, 20_000_000
UA = "Mozilla/5.0 (X11; Linux x86_64) asset-catalogue"


def fetch(url: str) -> bytes | None:
    for wait in (0, 20, 60, 120):  # the stores answer 429 when asked quickly; back off
        time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
                return r.read(MAX_BYTES)
        except HTTPError as e:
            if e.code != 429:
                return None
        except Exception:
            return None
    return None


def make(r: dict) -> bool:
    raw = fetch(r["image"])
    try:
        im = Image.open(io.BytesIO(raw))
        im.seek(0)
        im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
        if im.width > WIDTH:
            im = im.resize((WIDTH, round(im.height * WIDTH / im.width)), Image.LANCZOS)
        im.save(OUT / f"{r['id']}.webp", "WEBP", quality=QUALITY, method=4)
        return True
    except Exception:
        print("failed:", urlparse(r["image"]).netloc, r["id"][:40], flush=True)
        return False


def main() -> None:
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else 10**9
    items = json.loads((ROOT / "static/resources/assets-index.json").read_text())["items"]
    OUT.mkdir(parents=True, exist_ok=True)
    todo = [r for r in items if (r.get("image") or "").startswith("https://") and not (OUT / f"{r['id']}.webp").exists()][:limit]
    print(f"{len(todo)} to make", flush=True)
    by_host = defaultdict(list)
    for r in todo:
        by_host[urlparse(r["image"]).netloc].append(r)
    count = {"made": 0, "failed": 0}
    lock = threading.Lock()

    def worker(rows: list) -> None:  # one at a time per store (they throttle), all stores at once
        for r in rows:
            ok = make(r)
            with lock:
                count["made" if ok else "failed"] += 1
                n = count["made"] + count["failed"]
                if n % 50 == 0:
                    print(f"{n}/{len(todo)} made={count['made']} failed={count['failed']}", flush=True)
            time.sleep(0.25)

    with ThreadPoolExecutor(max_workers=max(1, len(by_host))) as ex:
        list(ex.map(worker, by_host.values()))
    print(f"done made={count['made']} failed={count['failed']}", flush=True)


main()
