#!/usr/bin/env python3
"""
TexRFT AI Edge Agent — Datacolor / X-Rite Spectrophotometer Auto-Watcher.
Run on the dye-lab Windows/Linux PC to automatically push every new .qtx or .csv
spectrophotometer export to TexRFT AI without manual browser uploads.

Usage:
  TEXRFT_API_URL=http://localhost:3000 TEXRFT_API_KEY=texrft_live_... \
    python3 edge/spectro_watcher.py --watch-dir /path/to/datacolor_exports
"""
from __future__ import annotations

import argparse
import os
import time
import urllib.request
from pathlib import Path


def upload_file(api_url: str, api_key: str, file_path: Path) -> int:
    boundary = "----TexRftEdgeBoundary"
    content = file_path.read_bytes()
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{file_path.name}"\r\n'
        f"Content-Type: text/plain\r\n\r\n"
    ).encode() + content + f"\r\n--{boundary}--\r\n".encode()

    req = urllib.request.Request(
        f"{api_url.rstrip('/')}/api/v1/dyeing/upload-spectro",
        data=body,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.status


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--watch-dir", required=True)
    parser.add_argument("--poll-sec", type=float, default=3.0)
    args = parser.parse_args()

    api_url = os.environ.get("TEXRFT_API_URL", "http://127.0.0.1:3000")
    api_key = os.environ.get("TEXRFT_API_KEY", "texrft_live_demo_rft_key_2026")
    watch_dir = Path(args.watch_dir)
    seen: set[str] = set()
    print(f"[TexRFT Spectro Watcher] Watching {watch_dir} -> {api_url}")

    while True:
        for f in sorted(watch_dir.glob("*")):
            if f.suffix.lower() in {".qtx", ".csv"} and f.name not in seen:
                try:
                    code = upload_file(api_url, api_key, f)
                    print(f"[OK] Uploaded {f.name} (HTTP {code})")
                    seen.add(f.name)
                except Exception as exc:
                    print(f"[ERR] Failed {f.name}: {exc}")
        time.sleep(args.poll_sec)


if __name__ == "__main__":
    main()
