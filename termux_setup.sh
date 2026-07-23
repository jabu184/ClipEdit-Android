#!/data/data/com.termux/files/usr/bin/bash
# ==============================================================
# ClipEdit Android — Termux Setup Script
# Run ONCE in Termux to install everything needed.
# Usage:  bash termux_setup.sh
# ==============================================================
set -e

echo "┌────────────────────────────────────────────┐"
echo "│  ClipEdit AI Video Editor — Android Setup  │"
echo "└────────────────────────────────────────────┘"
echo ""

# 1. Update Termux packages
echo "[1/4] Updating Termux package lists..."
pkg update -y && pkg upgrade -y

# 2. Install Python, FFmpeg, and helpers
echo "[2/4] Installing Python 3, FFmpeg, and build tools..."
pkg install -y python ffmpeg openssl-tool binutils

# 3. Install Python dependencies
echo "[3/4] Installing Python packages (this takes a while)..."
pip install --upgrade pip
pip install fastapi uvicorn python-multipart jinja2 requests opencv-python numpy librosa

# 4. Create the ClipEdit directory and copy files
echo "[4/4] Setting up ClipEdit project..."
mkdir -p ~/clipedit-android

echo ""
echo "✅ Setup complete!"
echo ""
echo "Next steps:"
echo "  1. Copy all files from the clipedit-android folder to ~/clipedit-android/"
echo "     (use a USB cable, SD card, or download from GitHub)"
echo ""
echo "  2. Start ClipEdit with:"
echo "     bash ~/clipedit-android/termux_launcher.sh"
echo ""
echo "  3. Open Chrome on this tablet and go to:"
echo "     http://localhost:8000"
echo ""
echo "  ClipStitch (stitcher app) starts on port 8001 if ClipEdit is busy."
