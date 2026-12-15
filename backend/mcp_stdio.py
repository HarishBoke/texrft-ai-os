#!/usr/bin/env python3
"""Standalone stdio Model Context Protocol (MCP) server for TexRFT AI.

Usage:
    python3 -m backend.mcp_stdio
"""
from __future__ import annotations

import json
import sys

from backend.db import get_conn, init_db
from backend.mcp_server import handle_mcp_jsonrpc


def main() -> None:
    init_db()
    conn = get_conn()
    try:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                req = json.loads(line)
                resp = handle_mcp_jsonrpc(req, conn)
                if req.get("id") is not None:
                    sys.stdout.write(json.dumps(resp) + "\n")
                    sys.stdout.flush()
            except Exception as exc:
                sys.stdout.write(
                    json.dumps(
                        {
                            "jsonrpc": "2.0",
                            "id": None,
                            "error": {"code": -32700, "message": str(exc)},
                        }
                    )
                    + "\n"
                )
                sys.stdout.flush()
    finally:
        conn.close()


if __name__ == "__main__":
    main()
