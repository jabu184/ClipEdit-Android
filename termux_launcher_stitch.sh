#!/data/data/com.termux/files/usr/bin/bash
# ==============================================================
# ClipStitch Android — Launcher Script
# Usage:  bash termux_launcher_stitch.sh
# ==============================================================
set -e

APP_DIR="$HOME/clipedit-android"
PORT="${PORT:-8001}"

cd "$APP_DIR"
echo "Starting ClipStitch server on port $PORT..."
echo "Open Chrome → http://localhost:$PORT"
NO_BROWSER=1 PORT=$PORT python3 stitcher_app.py
