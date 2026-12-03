#!/usr/bin/env python3
"""Zero-dependency HTTP server and release packager for NebulaForge."""

from __future__ import annotations

import argparse
import functools
import http.server
import json
import socketserver
import sys
import urllib.parse
import webbrowser
import zipfile
from pathlib import Path

VERSION = "1.0.0"
ROOT_DIR = Path(__file__).resolve().parent
WEB_DIR = ROOT_DIR / "web"
DIST_DIR = ROOT_DIR / "dist"

RELEASE_FILES = (
    "README.md",
    "LICENSE",
    "server.py",
    ".gitignore",
    "web/index.html",
    "web/styles.css",
    "web/physics.js",
    "web/audio.js",
    "web/app.js",
    "tests/test_nebulaforge.py",
)


class NebulaHandler(http.server.SimpleHTTPRequestHandler):
    """Serve static assets from `web/` and expose `/api/health`."""

    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/health":
            payload = json.dumps(
                {"status": "ok", "app": "NebulaForge", "version": VERSION}
            ).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(payload)
            return
        super().do_GET()

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format: str, *args: object) -> None:
        """Keep console output quiet unless explicitly needed."""
        return


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def create_server(host: str = "127.0.0.1", port: int = 8765) -> ReusableTCPServer:
    """Create and bind the NebulaForge HTTP server."""
    if not WEB_DIR.is_dir():
        raise FileNotFoundError(f"Web directory missing: {WEB_DIR}")
    handler = functools.partial(NebulaHandler, directory=str(WEB_DIR))
    return ReusableTCPServer((host, port), handler)


def build_release_zip(output_path: Path | None = None) -> Path:
    """Package project files into a clean downloadable release archive."""
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    archive_path = output_path or (DIST_DIR / f"nebulaforge-v{VERSION}.zip")
    archive_prefix = Path(f"nebulaforge-v{VERSION}")

    with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel_path in RELEASE_FILES:
            src = ROOT_DIR / rel_path
            if not src.is_file():
                raise FileNotFoundError(f"Expected release file missing: {src}")
            zf.write(src, arcname=str(archive_prefix / rel_path))

    return archive_path


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run the NebulaForge gravity sandbox server or build its release ZIP."
    )
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="Port to listen on (default: 8765)")
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Do not open the default web browser on startup",
    )
    parser.add_argument(
        "--build-zip",
        action="store_true",
        help="Build dist/nebulaforge-v<version>.zip and exit",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.build_zip:
        archive = build_release_zip()
        print(f"Built release archive: {archive}")
        return 0

    with create_server(host=args.host, port=args.port) as httpd:
        bound_port = httpd.server_address[1]
        url = f"http://{args.host}:{bound_port}"
        print(f"NebulaForge v{VERSION} running at {url} (Ctrl+C to stop)")
        if not args.no_browser:
            webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down NebulaForge.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
