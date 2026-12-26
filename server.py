#!/usr/bin/env python3
"""Static server with explicit JavaScript module MIME types for Animation Lab."""
from __future__ import annotations

import argparse
import mimetypes
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent

# Some Windows installations have outdated MIME databases. Browsers reject
# ES modules served as text/plain, so pin the correct JavaScript MIME types.
mimetypes.add_type("text/javascript", ".js", strict=True)
mimetypes.add_type("text/javascript", ".mjs", strict=True)
mimetypes.add_type("application/wasm", ".wasm", strict=True)
mimetypes.add_type("model/fbx", ".fbx", strict=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run THE LAST VESPERS Animation Lab")
    parser.add_argument("--host", default="127.0.0.1", help="Host interface (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="HTTP port (default: 8000)")
    args = parser.parse_args()

    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    server = ThreadingHTTPServer((args.host, args.port), handler)
    print(f"Animation Lab: http://{args.host}:{args.port}/animation-lab/")
    print("JavaScript modules are served as text/javascript.")
    print("Press Ctrl+C to stop the server.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
