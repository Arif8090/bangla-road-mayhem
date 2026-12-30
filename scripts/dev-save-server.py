#!/usr/bin/env python3
"""Tiny dev receiver: POST /save?name=<file> -> writes into the rickshaw asset dirs.

Used by the in-game GLB exporter hook (window.__mamarExportRickshaw) when the
in-app WebView swallows blob downloads. Dev-only, not part of the game build.
"""
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
TARGETS = [
    os.path.join(ROOT, "assets", "vehicles", "auto_rickshaw"),
    os.path.join(ROOT, "public", "assets", "vehicles", "auto_rickshaw"),
]


class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/save":
            self.send_response(404)
            self._cors()
            self.end_headers()
            return
        name = os.path.basename(parse_qs(parsed.query).get("name", ["auto_rickshaw.glb"])[0])
        if not name.endswith(".glb"):
            self.send_response(400)
            self._cors()
            self.end_headers()
            return
        length = int(self.headers.get("Content-Length", "0"))
        data = self.rfile.read(length)
        for target_dir in TARGETS:
            os.makedirs(target_dir, exist_ok=True)
            with open(os.path.join(target_dir, name), "wb") as fh:
                fh.write(data)
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(f'{{"saved":"{name}","bytes":{len(data)}}}'.encode())
        print(f"saved {name} ({len(data)} bytes)", flush=True)

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    HTTPServer(("0.0.0.0", 5199), Handler).serve_forever()
