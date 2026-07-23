#!/data/data/com.termux/files/usr/bin/bash
# ==============================================================
# ClipEdit Android — Launcher Script
# Start the AI Video Editor server on your Android tablet.
# Usage:  bash termux_launcher.sh
# ==============================================================
set -e

APP_DIR="$HOME/clipedit-android"
PORT="${PORT:-8000}"

echo "┌────────────────────────────────────────────┐"
echo "│  Starting ClipEdit AI Video Editor         │"
echo "│  Port: $PORT                               │"
echo "└────────────────────────────────────────────┘"
echo ""

# Verify Python and FFmpeg are installed
if ! command -v python3 &> /dev/null; then
    echo "ERROR: Python 3 not found. Run termux_setup.sh first."
    exit 1
fi
if ! command -v ffmpeg &> /dev/null; then
    echo "ERROR: FFmpeg not found. Run termux_setup.sh first."
    exit 1
fi

cd "$APP_DIR"

# Check if another instance is already running
if lsof -i :$PORT &>/dev/null 2>&1; then
    echo "⚠️  Port $PORT is already in use — is ClipEdit already running?"
    echo "   Try: http://localhost:$PORT"
    exit 0
fi

echo "Starting FastAPI server (uvicorn)..."
echo "Open Chrome → http://localhost:$PORT"
echo ""
echo "Press Ctrl+C to stop the server."
echo ""

# Launch — the host=0.0.0.0 is set in app.py already
PORT=$PORT python3 app.py
