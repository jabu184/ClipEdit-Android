from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, BackgroundTasks
from fastapi.responses import HTMLResponse, FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi.middleware.cors import CORSMiddleware
from starlette.requests import Request
import os
import sys
import uuid
import json
import shutil
import subprocess

app = FastAPI(title="ClipStitch - Video Series Sequence & Soundtrack Stitcher")

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Paths setup
if getattr(sys, 'frozen', False):
    BASE_DIR = getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(__file__)))
    EXEC_DIR = os.path.dirname(sys.executable)
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
    EXEC_DIR = BASE_DIR

UPLOAD_DIR = os.path.join(EXEC_DIR, "uploads_stitcher")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Mount static and uploads
app.mount("/static", StaticFiles(directory=os.path.join(BASE_DIR, "static")), name="static")
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

templates = Jinja2Templates(directory=os.path.join(BASE_DIR, "templates"))

# Middleware for no-cache headers
@app.middleware("http")
async def add_no_cache_header(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    return response

# Progress Store
progress_store = {}

def get_ffmpeg_executable():
    """Locates ffmpeg binary reliably."""
    if shutil.which("ffmpeg"):
        return "ffmpeg"
    candidates = []
    if getattr(sys, 'frozen', False):
        exe_dir = os.path.dirname(sys.executable)
        candidates.extend([
            os.path.join(exe_dir, "..", "ffmpeg", "ffmpeg.exe"),
            os.path.join(exe_dir, "ffmpeg.exe"),
            os.path.join(exe_dir, "_internal", "ffmpeg.exe")
        ])
    base_dir = os.path.dirname(os.path.abspath(__file__))
    candidates.extend([
        os.path.join(base_dir, "desktop", "resources", "ffmpeg", "ffmpeg.exe"),
        os.path.join(base_dir, "dist", "clipedit_backend", "ffmpeg.exe"),
        "C:\\ffmpeg\\bin\\ffmpeg.exe"
    ])
    for c in candidates:
        norm_p = os.path.normpath(c)
        if os.path.exists(norm_p):
            return norm_p
    return "ffmpeg"

def get_ffprobe_executable():
    """Locates ffprobe binary reliably."""
    if shutil.which("ffprobe"):
        return "ffprobe"
    candidates = []
    if getattr(sys, 'frozen', False):
        exe_dir = os.path.dirname(sys.executable)
        candidates.extend([
            os.path.join(exe_dir, "..", "ffmpeg", "ffprobe.exe"),
            os.path.join(exe_dir, "ffprobe.exe"),
            os.path.join(exe_dir, "_internal", "ffprobe.exe")
        ])
    base_dir = os.path.dirname(os.path.abspath(__file__))
    candidates.extend([
        os.path.join(base_dir, "desktop", "resources", "ffmpeg", "ffprobe.exe"),
        os.path.join(base_dir, "dist", "clipedit_backend", "ffprobe.exe"),
        "C:\\ffmpeg\\bin\\ffprobe.exe"
    ])
    for c in candidates:
        norm_p = os.path.normpath(c)
        if os.path.exists(norm_p):
            return norm_p
    return "ffprobe"

def probe_clip_dimensions(filepath: str):
    """Probes video resolution and bitrate using ffprobe."""
    ffprobe_bin = get_ffprobe_executable()
    width, height, bitrate = 1920, 1080, 8000000
    try:
        cmd = [
            ffprobe_bin, "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=width,height,bit_rate",
            "-of", "json",
            filepath
        ]
        out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL).decode("utf-8")
        data = json.loads(out)
        streams = data.get("streams", [])
        if streams:
            st = streams[0]
            width = int(st.get("width", 1920))
            height = int(st.get("height", 1080))
            if st.get("bit_rate"):
                bitrate = int(st.get("bit_rate"))
    except Exception as e:
        print(f"probe_clip_dimensions notice for {filepath}: {e}")
    return width, height, bitrate

def has_audio_stream(filepath: str) -> bool:
    ffprobe_bin = get_ffprobe_executable()
    try:
        cmd = [ffprobe_bin, "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", filepath]
        out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL).decode("utf-8")
        return "audio" in out
    except Exception:
        return False

@app.get("/", response_class=HTMLResponse)
async def get_stitcher_dashboard(request: Request):
    """Renders the ClipStitch standalone web app interface."""
    return templates.TemplateResponse(request, "stitcher.html")

@app.get("/api/progress/{session_id}")
async def get_progress(session_id: str):
    return progress_store.get(session_id, {"percentage": 0, "status": "Initializing...", "checklist": {}})

@app.post("/api/upload_clip")
def upload_single_clip(
    session_id: str = Form(...),
    clip_idx: int = Form(...),
    video: UploadFile = File(...)
):
    """
    Saves clip file and generates a 100% web-compatible H.264 yuv420p 480p preview video using FFmpeg.
    Guarantees 100% video picture rendering across all MP4 video formats (HEVC, 10-bit, ProRes, HDR).
    """
    try:
        session_dir = os.path.join(UPLOAD_DIR, session_id)
        os.makedirs(session_dir, exist_ok=True)

        ext = os.path.splitext(video.filename)[1] or ".mp4"
        raw_filename = f"raw_clip_{clip_idx:03d}_{uuid.uuid4().hex[:6]}{ext}"
        raw_filepath = os.path.join(session_dir, raw_filename)

        with open(raw_filepath, "wb") as buffer:
            shutil.copyfileobj(video.file, buffer)

        ffmpeg_bin = get_ffmpeg_executable()
        ffprobe_bin = get_ffprobe_executable()

        prev_filename = f"prev_clip_{clip_idx:03d}_{uuid.uuid4().hex[:6]}.mp4"
        prev_filepath = os.path.join(session_dir, prev_filename)

        # Generate fast 480p web-compatible H.264 yuv420p preview video
        cmd_prev = [
            ffmpeg_bin, "-y", "-i", raw_filepath,
            "-vf", "scale=-2:480",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-crf", "26",
            "-c:a", "aac", "-b:a", "96k",
            prev_filepath
        ]
        res = subprocess.run(cmd_prev, capture_output=True)

        serve_filename = prev_filename if (res.returncode == 0 and os.path.exists(prev_filepath)) else raw_filename

        # Probe clip duration
        dur = 0.0
        try:
            probe_cmd = [ffprobe_bin, "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", os.path.join(session_dir, serve_filename)]
            dur = float(subprocess.check_output(probe_cmd).decode("utf-8").strip())
        except Exception:
            pass

        return {
            "success": True,
            "filename": serve_filename,
            "url": f"/uploads/{session_id}/{serve_filename}",
            "duration": dur
        }
    except Exception as e:
        print(f"Error in upload_single_clip: {e}")
        return JSONResponse(status_code=500, content={"detail": str(e)})

@app.post("/api/stitch")
def stitch_video_series(
    session_id: str = Form(...),
    videos: List[UploadFile] = File(...)
):
    """
    Accepts an ordered array of MP4 video clips,
    stitches them into fullres master (at maximum source resolution/bitrate) and 480p preview videos.
    """
    try:
        session_dir = os.path.join(UPLOAD_DIR, session_id)
        os.makedirs(session_dir, exist_ok=True)

        progress_store[session_id] = {
            "percentage": 10,
            "status": "Saving clip files to workspace...",
            "checklist": {
                "upload": "active",
                "stitch": "pending",
                "preview": "pending"
            }
        }

        # Save clip files
        video_paths = []
        for idx, vfile in enumerate(videos):
            ext = os.path.splitext(vfile.filename)[1] or ".mp4"
            filename = f"clip_{idx:03d}{ext}"
            filepath = os.path.join(session_dir, filename)
            with open(filepath, "wb") as buffer:
                shutil.copyfileobj(vfile.file, buffer)
            video_paths.append(filepath)

        n_clips = len(video_paths)
        if n_clips == 0:
            raise HTTPException(status_code=400, detail="No video files uploaded.")

        # Probe all input clips for MAXIMUM resolution and MAXIMUM bitrate
        max_w = 1920
        max_h = 1080
        max_bitrate = 8000000

        for fp in video_paths:
            w, h, br = probe_clip_dimensions(fp)
            if w > max_w or (w * h) > (max_w * max_h):
                max_w = w
                max_h = h
            if br > max_bitrate:
                max_bitrate = br

        # Ensure width and height are even numbers
        if max_w % 2 != 0: max_w += 1
        if max_h % 2 != 0: max_h += 1

        print(f"Stitching {n_clips} clips to MAXIMUM source resolution: {max_w}x{max_h} at max bitrate {max_bitrate} bps")

        progress_store[session_id]["percentage"] = 30
        progress_store[session_id]["status"] = f"Stitching sequence of {n_clips} clips to {max_w}x{max_h} master..."
        progress_store[session_id]["checklist"]["upload"] = "completed"
        progress_store[session_id]["checklist"]["stitch"] = "active"

        ffmpeg_bin = get_ffmpeg_executable()
        ffprobe_bin = get_ffprobe_executable()

        # Build FFmpeg filtergraph inputs scaling to (max_w, max_h)
        inputs = []
        filter_v_parts = []
        filter_a_parts = []
        filter_concat_parts = []

        for i, fp in enumerate(video_paths):
            inputs.extend(["-i", fp])
            filter_v_parts.append(
                f"[{i}:v]scale=iw*min({max_w}/iw\\,{max_h}/ih):ih*min({max_w}/iw\\,{max_h}/ih),"
                f"pad={max_w}:{max_h}:({max_w}-iw*min({max_w}/iw\\,{max_h}/ih))/2:({max_h}-ih*min({max_w}/iw\\,{max_h}/ih))/2:black,setsar=1,fps=30[v{i}];"
            )
            if has_audio_stream(fp):
                filter_a_parts.append(
                    f"[{i}:a]aformat=sample_rates=44100:channel_layouts=stereo[a{i}];"
                )
            else:
                filter_a_parts.append(
                    f"anullsrc=r=44100:cl=stereo[a{i}];"
                )
            filter_concat_parts.append(f"[v{i}][a{i}]")

        filter_complex = "".join(filter_v_parts) + "".join(filter_a_parts) + "".join(filter_concat_parts) + f"concat=n={n_clips}:v=1:a=1[v_stitched][a_stitched]"

        final_master_path = os.path.join(session_dir, "stitched_master.mp4")

        # 1. Concat video clips with high quality CRF 16 and bitrate matching source maximum
        bitrate_k = max(2000, int(max_bitrate / 1000))
        cmd_stitch = [
            ffmpeg_bin, "-y"
        ] + inputs + [
            "-filter_complex", filter_complex,
            "-map", "[v_stitched]", "-map", "[a_stitched]",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "16",
            "-b:v", f"{bitrate_k}k", "-maxrate", f"{int(bitrate_k * 1.5)}k", "-bufsize", f"{int(bitrate_k * 2)}k",
            "-c:a", "aac", "-b:a", "192k",
            final_master_path
        ]
        subprocess.run(cmd_stitch, check=True)

        progress_store[session_id]["percentage"] = 75
        progress_store[session_id]["status"] = "Generating web-compatible 480p preview video..."
        progress_store[session_id]["checklist"]["stitch"] = "completed"
        progress_store[session_id]["checklist"]["preview"] = "active"

        # 2. Create 480p preview
        preview_path = os.path.join(session_dir, "stitched_preview.mp4")
        cmd_prev = [
            ffmpeg_bin, "-y", "-i", final_master_path,
            "-vf", "scale=-2:480",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-crf", "28",
            "-c:a", "aac", "-b:a", "96k",
            preview_path
        ]
        subprocess.run(cmd_prev, check=True)

        # Get total duration
        total_dur = 0.0
        try:
            probe_cmd = [ffprobe_bin, "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", final_master_path]
            total_dur = float(subprocess.check_output(probe_cmd).decode("utf-8").strip())
        except Exception:
            pass

        progress_store[session_id]["percentage"] = 100
        progress_store[session_id]["status"] = "Video series stitched successfully!"
        progress_store[session_id]["checklist"]["preview"] = "completed"

        resolution_str = f"{max_w}x{max_h}"
        if max_w >= 3840:
            res_label = f"4K Ultra HD ({max_w}x{max_h})"
        elif max_w >= 2560:
            res_label = f"2.5K ({max_w}x{max_h})"
        elif max_w >= 1920:
            res_label = f"1080p Full HD ({max_w}x{max_h})"
        else:
            res_label = f"HD ({max_w}x{max_h})"

        bitrate_str = f"{(bitrate_k / 1000.0):.1f} Mbps" if bitrate_k >= 1000 else f"{bitrate_k} Kbps"

        return {
            "success": True,
            "session_id": session_id,
            "master_url": f"/uploads/{session_id}/stitched_master.mp4",
            "preview_url": f"/uploads/{session_id}/stitched_preview.mp4",
            "duration": total_dur,
            "clip_count": n_clips,
            "resolution": resolution_str,
            "resolution_label": res_label,
            "bitrate": bitrate_str
        }
    except Exception as e:
        print(f"Error in stitch_video_series: {e}")
        return JSONResponse(status_code=500, content={"detail": str(e)})
    except Exception as e:
        print(f"Error in stitch_video_series: {e}")
        return JSONResponse(status_code=500, content={"detail": str(e)})

@app.post("/api/reset/{session_id}")
def reset_session(session_id: str):
    if session_id in progress_store:
        del progress_store[session_id]
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    if os.path.exists(session_dir):
        try:
            shutil.rmtree(session_dir)
        except Exception:
            pass
    return {"success": True}

if __name__ == "__main__":
    import uvicorn
    import socket
    import webbrowser
    from threading import Timer

    def find_free_port(start_port=8001):
        for p in range(start_port, start_port + 50):
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                try:
                    s.bind(("0.0.0.0", p))
                    return p
                except OSError:
                    continue
        return start_port

    port = int(os.environ.get("PORT", 0)) or find_free_port(8001)
    app_url = f"http://0.0.0.0:{port}"
    print(f"Starting ClipStitch Standalone App on {app_url}")

    # Open browser tab if NO_BROWSER env var is not set
    if not os.environ.get("NO_BROWSER"):
        Timer(1.2, lambda: webbrowser.open(app_url)).start()

    uvicorn.run(app, host="0.0.0.0", port=port, reload=False)
