# ClipEdit Android — Web-to-App APK Build Guide

> Build a standalone installable APK directly on your Android tablet,
> no PC or Android Studio required.

## Install Web-to-App

1. Open Chrome on your tablet
2. Download the latest APK from:
   **https://github.com/shiahonb777/web-to-app/releases**
3. Install it (Settings → enable "Install unknown apps" for Chrome)

## Configure the APK build

### Open Web-to-App and create a new project:

| Setting | Value |
|---------|-------|
| **App Name** | ClipEdit AI Editor |
| **Package Name** | `com.clipedit.android` |
| **Version** | `1.0.0` |
| **Start URL** | `http://localhost:8000` |
| **App Icon** | Use `clipedit-android/android/icon.png` (or skip) |
| **Orientation** | `unspecified` (auto-rotate) |
| **Fullscreen** | ✅ Yes (hides Chrome address bar) |

### Python runtime setup:

| Setting | Value |
|---------|-------|
| **Runtime Engine** | Python |
| **Server Type** | FastAPI (uvicorn) |
| **Entry Point** | `app.py` |
| **Host** | `0.0.0.0` |
| **Port** | `8000` |
| **Static Dir** | `static/` |
| **Template Dir** | `templates/` |

### Required permissions:
- `INTERNET` — for the WebView to reach localhost
- `READ_EXTERNAL_STORAGE` — for accessing video files (Android 12-)
- `READ_MEDIA_VIDEO` — for Android 13+ video access

## Build

1. Load the `clipedit-android/` folder into Web-to-App
2. Tap **Build APK**
3. Wait ~2–3 minutes for the build
4. Tap **Install** to install the APK

## Export for Google Play

1. In Web-to-App, use **Export AAB** instead of APK
2. Generate a keystore or use an existing one
3. Upload the `.aab` to [Google Play Console](https://play.google.com/console)

## Notes

- Web-to-App downloads Python and dependencies on first launch (needs Wi-Fi)
- FFmpeg must already be installed via Termux (`pkg install ffmpeg`)
- The first app launch will be slower as it unpacks the runtime
