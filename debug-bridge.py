#!/usr/bin/env python3
"""Debug-chat bridge for the Star Zapper game (temporary developer aid).

Listens on 0.0.0.0:8098. The game's debug chat bubble POSTs JSON here:

    POST /api/chat  {"text": "...", "transcript": "...", "state": {...}, "image": "data:image/png;base64,..."}

The bridge saves the screenshot, then answers by running a one-shot Hermes turn for the
research-assistant profile (same assistant that maintains this repo) and returns its text:

    {"reply": "...", "took": 7.4}

Run:   python3 debug-bridge.py            (Ctrl-C to stop)
Port:  DEBUG_BRIDGE_PORT=8098 (env)
"""
import base64
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(ROOT, ".debug-chat")
PROFILE = os.environ.get("DEBUG_BRIDGE_PROFILE", "research-assistant")
PORT = int(os.environ.get("DEBUG_BRIDGE_PORT", "8098"))
TIMEOUT = int(os.environ.get("DEBUG_BRIDGE_TIMEOUT", "300"))

PROMPT = """You are the research-assistant answering one message sent from the in-game debug chat of the
Star Zapper multiplication game (repo: ~/dev/multiplication-sprint). Leon is on his phone; this is
his own assistant talking back into the game UI, so reply as yourself, briefly.

His message:
{text}

Earlier chat in this bubble (oldest first, may be empty):
{transcript}

Game state at the moment he pressed Send (JSON):
{state}

Screenshot attached: {shot}
It is the game canvas only (#scene.toDataURL) — the hero, enemies, bubbles and sky. The HUD, the
keypad and the chat panel are DOM elements; their text, numbers and bounding boxes are in the JSON
above (layout), so do not treat their absence from the picture as a missing UI.

Reply rules: plain text only, written for a small chat bubble. No markdown headings, tables, code
fences or long lists; 1-3 short sentences unless he asks for detail. If he reports a visual bug,
say what you see and the likely cause in the code. Only edit files when he explicitly asks you to
change something; otherwise describe the change and wait."""


def _save_image(data_url):
    if not data_url or "," not in data_url:
        return None
    header, b64 = data_url.split(",", 1)
    if "image/" not in header:
        return None
    os.makedirs(SHOTS, exist_ok=True)
    name = "shot-%s.png" % datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    path = os.path.join(SHOTS, name)
    with open(path, "wb") as f:
        f.write(base64.b64decode(b64))
    return path


class Handler(BaseHTTPRequestHandler):
    server_version = "debug-bridge/1.0"

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS, GET")

    def _json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if self.path.split("?")[0] in ("/api/chat/health", "/health"):
            self._json(200, {"ok": True, "profile": PROFILE})
        else:
            self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path.split("?")[0] != "/api/chat":
            return self._json(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > 12 * 1024 * 1024:
                return self._json(400, {"error": "bad body size"})
            body = json.loads(self.rfile.read(n).decode("utf-8"))
            text = str(body.get("text") or "").strip()[:4000]
            if not text:
                return self._json(400, {"error": "empty message"})
        except Exception as exc:  # noqa: BLE001
            return self._json(400, {"error": "bad json: %s" % exc})

        shot = None
        try:
            shot = _save_image(body.get("image"))
        except Exception as exc:  # noqa: BLE001
            print("image save failed: %s" % exc, flush=True)

        state = body.get("state") or {}
        prompt = PROMPT.format(
            text=text,
            transcript=(str(body.get("transcript") or "").strip()[:3000] or "(none)"),
            state=json.dumps(state, ensure_ascii=False)[:4000],
            shot=shot or "(not attached)",
        )

        started = time.time()
        print("[%s] message (%d chars, shot=%s)" % (datetime.now().strftime("%H:%M:%S"), len(text), bool(shot)), flush=True)
        try:
            proc = subprocess.run(
                ["hermes", "-p", PROFILE, "-z", prompt],
                cwd=ROOT, capture_output=True, text=True, timeout=TIMEOUT,
            )
            reply = (proc.stdout or "").strip()
            if proc.returncode != 0 and not reply:
                reply = ""
                err = (proc.stderr or "").strip()[-500:]
                self._json(502, {"error": "hermes exited %d: %s" % (proc.returncode, err)})
                return
        except subprocess.TimeoutExpired:
            return self._json(504, {"error": "assistant timed out after %ds" % TIMEOUT})
        except FileNotFoundError:
            return self._json(500, {"error": "'hermes' not on PATH for the bridge"})

        reply = reply[:4000] or "(no reply text)"
        took = time.time() - started
        print("[%s] replied in %.1fs" % (datetime.now().strftime("%H:%M:%S"), took), flush=True)
        self._json(200, {"reply": reply, "took": round(took, 1)})

    def log_message(self, fmt, *args):  # quieter logs
        pass


def main():
    os.makedirs(SHOTS, exist_ok=True)
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print("debug bridge on http://0.0.0.0:%d  (POST /api/chat, GET /api/chat/health) — profile %s" % (PORT, PROFILE), flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nbye", flush=True)


if __name__ == "__main__":
    main()
