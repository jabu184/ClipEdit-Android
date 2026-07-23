# ClipEdit AI Video Editor — Android Tablet Edition

> A port of the [ClipEdit](https://github.com/jabu184/ClipEdit) desktop app for Android tablets.
> AI-powered video highlights reel editor — beat-syncs video clips to music using Google Gemini.

---

## 📋 Overview

This version adapts ClipEdit to run on **Android tablets** (and phones). The original app uses a Python
FastAPI backend with FFmpeg + OpenCV for video processing, and a pure HTML/CSS/JS frontend served
over HTTP. The frontend is already web-based, so it works in any mobile browser with minimal changes.

The adaptation is split into two phases:

| Phase | Approach | What you get | Dev tools needed |
|-------|----------|-------------|-----------------|
| **1** | Termux + Chrome | Running app in ~15 minutes | None (install 2 apps) |
| **2** | Web-to-App APK | Installable .apk with app icon | None (APK built on-device) |

---

## 🚀 Phase 1: Run ClipEdit on your tablet via Termux (Recommended to start)

> This gets the app working TODAY without any development tools.

### What you need

| Item | Where to get it |
|------|----------------|
| **Android tablet** (8"+, 3GB+ RAM recommended) | Any recent tablet |
| **Termux** app (v0.119+) | [F-Droid](https://f-droid.org/en/packages/com.termux/) — **only this version, NOT the Play Store version** |
| **Chrome** or any browser | Pre-installed on most tablets |
| **Wi-Fi** (for downloading packages) | Your home network |

### Step-by-step instructions

#### Step 1: Install Termux from F-Droid
1. Open Chrome on your tablet and go to: **https://f-droid.org**
2. Tap the "Download F-Droid" button and install the F-Droid APK
3. Open F-Droid, search for **Termux**, and install it
4. Open Termux once — it will run an initial setup. Wait for the `$` prompt.

> ⚠️ **Important:** Do NOT install Termux from Google Play Store — that version is outdated.
> Always use F-Droid for Termux.

#### Step 2: Get the ClipEdit files onto your tablet

**Option A — Download zip from GitHub (easiest)**
1. Open Chrome, go to the releases page and download the `clipedit-android.zip`
2. Unzip it into your tablet's **Downloads** folder
3. In Termux, copy it to your home directory:
   ```bash
   cp -r /sdcard/Download/clipedit-android ~/clipedit-android
   ```

**Option B — Transfer via USB**
1. Connect your tablet to a computer with a USB cable
2. Copy the `clipedit-android` folder to your tablet's storage
3. In Termux, copy from storage:
   ```bash
   cp -r /sdcard/clipedit-android ~/clipedit-android
   ```

**Option C — Clone from GitHub**
```bash
pkg install git -y
git clone --depth 1 https://github.com/jabu184/ClipEdit-Android ~/clipedit-android
```

#### Step 3: Run the setup script

In Termux, run:
```bash
cd ~/clipedit-android
bash termux_setup.sh
```

This will:
- Update Termux packages
- Install **Python 3**, **FFmpeg**, and build tools
- Install all Python packages (fastapi, uvicorn, opencv-python, librosa, etc.)
- Create the project directory

⏱️ **Takes ~5–10 minutes** depending on your internet speed. The OpenCV + librosa install is the longest part.

#### Step 4: Start ClipEdit

```bash
cd ~/clipedit-android
bash termux_launcher.sh
```

You'll see output like:
```
┌────────────────────────────────────────────┐
│  Starting ClipEdit AI Video Editor         │
│  Port: 8000                               │
└────────────────────────────────────────────┘
Starting FastAPI server (uvicorn)...
Open Chrome → http://localhost:8000
```

#### Step 5: Open the app

1. Open **Chrome** on your tablet
2. Go to **http://localhost:8000**
3. 🎉 ClipEdit is now running! Upload your video and music, then start editing.

### Using ClipEdit on your tablet

- **Upload videos**: Tap the upload zone to select video from your gallery/files
- **Upload music**: Same — tap to select an MP3
- **Analyze**: Tap "Analyze" to beat-track + detect scenes (optional Gemini AI)
- **Edit**: The clip timeline is scrollable — swipe left/right
- **Generate**: Tap "Generate Highlights" to render the final reel

> 💡 **Tip:** On tablet, the sidebar stacks below the main content. Scroll down for uploads and settings.

### Keeping Termux running

- **Don't close Termux** — if you close it, the server stops
- You can **minimize** Termux (press Home button) and Chrome stays connected
- Use the **Recent Apps** switcher to jump between Termux and Chrome
- When done, go back to Termux and press **Ctrl+C** to stop the server

---

## 📦 Phase 2: Build a Standalone APK (Web-to-App)

> Once you've confirmed ClipEdit works via Termux, you can wrap it into a real Android app
> with an icon, splash screen, and fullscreen experience — no PC required.

### What is Web-to-App?

[Web-to-App](https://github.com/shiahonb777/web-to-app) is an Android app that builds other APKs
directly on your phone or tablet. It wraps web projects (HTML apps, local servers, media files)
into installable Android apps. It supports Python/FastAPI runtimes and can sign APKs for Google Play.

### Step-by-step

#### 1. Install Web-to-App
1. Open Chrome, go to: **https://github.com/shiahonb777/web-to-app/releases**
2. Download the latest `WebToApp-*.apk`
3. Install it (you may need to enable "Install from unknown sources" in Settings)

#### 2. Prepare the project for Web-to-App
1. Make sure ClipEdit works via Termux first (Phase 1, Step 4)
2. Web-to-App can point to a local folder or URL
3. Configure it with these settings:
   - **App Name**: ClipEdit AI Editor
   - **Package Name**: com.clipedit.android
   - **Start URL**: http://localhost:8000
   - **Runtime Engine**: Python → FastAPI (uvicorn)
   - **Python Entry Point**: app.py
   - **Icon**: Use the included `android/icon.png` (or generate your own)

#### 3. Build the APK
1. In Web-to-App, tap **Build APK**
2. It will bundle the files and Python runtime
3. FFmpeg is available through Termux — Web-to-App will access it from the system
4. Once built, tap **Install** to install the APK

> 🔧 **Troubleshooting:** If Web-to-App can't find FFmpeg, install it via Termux first
> (`pkg install ffmpeg`) and restart the Web-to-App build.

#### 4. Signing for Google Play (optional)
Web-to-App includes an APK signer. To publish on Google Play:
1. In Web-to-App, use **Export AAB** instead of APK
2. Sign with your keystore (create one in Web-to-App)
3. Upload the `.aab` file to [Google Play Console](https://play.google.com/console)

---

## 🔧 Technical Details

### What changed from the desktop version?

| File | Change | Reason |
|------|--------|--------|
| `app.py` | Host binding: `127.0.0.1` → `0.0.0.0` | So Chrome on the tablet can reach the server |
| `stitcher_app.py` | Same host binding + port finder | Same reason |
| `templates/index.html` | Added `android-tablet.css` | Tablet-responsive layout |
| `templates/stitcher.html` | Added `android-tablet.css` | Tablet-responsive layout |
| `static/css/android-tablet.css` | **New file** | Media queries for ≤1024px screens, touch targets, safe areas |
| FFmpeg locator functions | **Already portable** | `shutil.which("ffmpeg")` works on Termux — the `.exe` fallbacks are harmless |

### How it works on Android

```
┌─────────────────────────────────────────────────┐
│  Chrome (or WebView APK)                        │
│  http://localhost:8000                          │
│  ┌───────────────────────────────────────────┐  │
│  │  HTML/CSS/JS Frontend                     │  │
│  │  (templates, static assets)               │  │
│  └──────────────┬────────────────────────────┘  │
│                 │ HTTP                          │
│  ┌──────────────▼────────────────────────────┐  │
│  │  Python FastAPI Server (uvicorn)          │  │
│  │  File upload / analysis / generation API  │  │
│  │  ←→ core/video_analyzer.py               │  │
│  │  ←→ core/video_editor.py (FFmpeg)        │  │
│  │  ←→ core/audio.py (librosa beats)        │  │
│  │  ←→ Google Gemini API (optional)         │  │
│  └──────────────┬────────────────────────────┘  │
│                 │ subprocess                     │
│  ┌──────────────▼────────────────────────────┐  │
│  │  FFmpeg (installed via Termux pkg)        │  │
│  │  Video/audio processing, encoding         │  │
│  └─────────────────────────────────────────────┘  │
│                                                    │
│  Running inside Termux environment                 │
└─────────────────────────────────────────────────────┘
```

### Key battery & performance tips

| Setting | Recommended |
|---------|-------------|
| **Preview quality** | Use "Preview" mode (not High Res) for faster processing |
| **Video length** | Keep under 5 minutes for best performance |
| **Gemini AI** | Use the **Local Analysis** option first; Gemini is optional for better clip scoring |
| **Tablet cooling** | Long renders heat the tablet — take breaks between exports |
| **Battery** | Keep charging during FFmpeg rendering |

---

## ❓ Troubleshooting

| Problem | Solution |
|---------|----------|
| **`pip install` fails / out of space** | Run `pkg clean` then `pkg upgrade -y` first; you need ~2GB free |
| **OpenCV import error** | Try `pip install opencv-python-headless` instead (smaller, no GUI deps) |
| **"Address already in use"** | Change port: `PORT=8001 bash termux_launcher.sh` then use http://localhost:8001 |
| **Chrome can't connect** | Make sure Termux is running and the launcher shows no errors. Try `http://127.0.0.1:8000` |
| **FFmpeg not found** | Run `pkg install ffmpeg` manually. The `which ffmpeg` should return a path |
| **Upload fails / large files** | Chrome on Android has file size limits. Keep videos under 500MB |
| **Termux is killed by Android** | Some OEMs kill background apps. Go to Settings → Apps → Termux → "Disable battery optimization" |
| **Gemini API key not working** | You need a [Google AI Studio](https://aistudio.google.com/) API key. Set it in the ClipEdit UI |

---

## 📁 Project Structure

```
clipedit-android/
├── app.py                    # Main ClipEdit FastAPI backend
├── stitcher_app.py           # ClipStitch FastAPI backend
├── requirements.txt          # Python dependencies
├── termux_setup.sh           # One-command Termux setup
├── termux_launcher.sh        # Start ClipEdit server
├── termux_launcher_stitch.sh # Start ClipStitch server
├── ANDROID_README.md         # This file
├── core/
│   ├── audio.py              # Beat detection (librosa)
│   ├── video_analyzer.py     # Scene detection + Gemini AI analysis
│   └── video_editor.py       # FFmpeg highlights assembly
├── static/
│   ├── css/
│   │   ├── style_v3.css      # Main styles
│   │   ├── style.css         # Legacy styles
│   │   ├── stitcher.css      # ClipStitch styles
│   │   └── android-tablet.css # 📱 NEW — Tablet responsive overrides
│   └── js/
│       ├── main_v3.js        # Main ClipEdit frontend
│       ├── main.js           # Legacy frontend
│       └── stitcher.js       # ClipStitch frontend
└── templates/
    ├── index.html            # Main ClipEdit UI
    └── stitcher.html         # ClipStitch UI
```

---

## 🗺️ Roadmap

- [x] **Phase 1**: Termux deployment + tablet responsive UI
- [ ] **Phase 2**: Web-to-App standalone APK
- [ ] **Phase 3**: Native Android app with Chaquopy (full Play Store release)

Phase 3 would use [Chaquopy](https://chaquo.com/chaquopy/) to embed Python natively and
[mobile-ffmpeg](https://github.com/tanersener/mobile-ffmpeg) for bundled FFmpeg — giving
the most polished experience, but requiring Android Studio to build.

---

## 📝 License

Same as the original ClipEdit project.

---

*Built with ❤️ for Android tablets*
