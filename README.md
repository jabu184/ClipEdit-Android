# ClipEdit — Android Tablet Edition

AI-powered video highlights reel editor, adapted for Android tablets.

[![Termux](https://img.shields.io/badge/Runs%20on-Termux-blue)](https://f-droid.org/packages/com.termux/)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-green)](https://fastapi.tiangolo.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

## Quick Start

**On your tablet:** Install [Termux from F-Droid](https://f-droid.org/packages/com.termux/),
then run:

```bash
cd ~
# Get the code (option 1 — direct download)
# or: git clone https://github.com/jabu184/ClipEdit-Android

# Copy from storage
cp -r /sdcard/Download/clipedit-android ~/clipedit-android

# Run setup
cd ~/clipedit-android
bash termux_setup.sh

# Launch
bash termux_launcher.sh
```

Open **Chrome** → `http://localhost:8000`

## Contents

| File | Description |
|------|-------------|
| `app.py` | Main ClipEdit FastAPI backend |
| `stitcher_app.py` | ClipStitch backend |
| `termux_setup.sh` | One-command Termux setup |
| `termux_launcher.sh` | Launch ClipEdit on tablet |
| `ANDROID_README.md` | Full documentation 📖 |
| `android/web_to_app_guide.md` | Building a standalone APK |

## Requirements

- Android tablet (8"+, 3GB+ RAM recommended)
- [Termux](https://f-droid.org/packages/com.termux/) (from F-Droid)
- 2GB free storage for Python + FFmpeg packages
- Google Gemini API key (optional, for AI clip scoring)

## Architecture

**Backend**: Python FastAPI on uvicorn — serves the web UI & processes video
**Frontend**: HTML/CSS/JS served by FastAPI — works in any mobile browser
**Video Engine**: FFmpeg + OpenCV + librosa for beat detection & scene analysis
**AI**: Google Gemini API for intelligent moment selection (optional)

## License

Same as the original [ClipEdit](https://github.com/jabu184/ClipEdit) project.
