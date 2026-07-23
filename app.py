from typing import List, Optional, Dict, Any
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
import requests

# Import core modules
from core.audio import analyze_audio_beats
from core.video_analyzer import analyze_video_clips, generate_moments_json_file
from core.video_editor import assemble_highlights

app = FastAPI(title="ClipEdit2 - AI Video Highlights Reel Editor")

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Set up paths
if getattr(sys, 'frozen', False):
    BASE_DIR = getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(__file__)))
    EXEC_DIR = os.path.dirname(sys.executable)
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
    EXEC_DIR = BASE_DIR

UPLOAD_DIR = os.path.join(EXEC_DIR, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Mount static and uploads folders
app.mount("/static", StaticFiles(directory=os.path.join(BASE_DIR, "static")), name="static")
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# Set up templates
templates = Jinja2Templates(directory=os.path.join(BASE_DIR, "templates"))

# Middleware to prevent static files, HTML, and API caching
@app.middleware("http")
async def add_no_cache_header(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0, post-check=0, pre-check=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return response

# Global progress database
progress_store = {}  # {session_id: {"percentage": int, "status": str, "checklist": dict}}

@app.get("/", response_class=HTMLResponse)
async def get_index(request: Request):
    """
    Renders the main dashboard page.
    """
    return templates.TemplateResponse(request, "index.html")

@app.get("/api/models")
def get_available_models(key: str = None):
    """
    Queries Google to return the exact list of available models authorized
    for the provided key, filtering for Gemini 3.5 Flash and Gemini 3.1 Flash Lite.
    """
    default_list = ["gemini-3.1-flash-lite", "auto", "local_only", "gemini-3.5-flash"]
    if not key or not key.strip() or key.strip() == "null" or key.strip() == "undefined":
        return {"models": default_list}
    try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models?key={key.strip()}"
        res = requests.get(url, timeout=5.0)
        if res.status_code == 200:
            data = res.json()
            model_list = []
            allowed = ["gemini-3.5-flash", "gemini-3.1-flash-lite"]
            for m in data.get("models", []):
                name = m.get("name", "").replace("models/", "")
                if name in allowed:
                    model_list.append(name)
            if model_list:
                deduped = sorted(list(set(model_list)))
                return {"models": ["gemini-3.1-flash-lite", "auto", "local_only"] + deduped}
    except Exception as e:
        print(f"Warning: Failed to fetch models from API: {e}")
    return {"models": default_list}

@app.get("/api/progress/{session_id}")
async def get_progress(session_id: str):
    """
    Returns the real-time progress for a given session.
    """
    return progress_store.get(session_id, {"percentage": 0, "status": "Initializing...", "checklist": {}})

def cleanup_old_sessions():
    """
    Cleans up session directories in UPLOAD_DIR older than 6 hours.
    """
    try:
        import time
        now = time.time()
        max_age = 6 * 3600 # 6 hours
        if os.path.exists(UPLOAD_DIR):
            for folder in os.listdir(UPLOAD_DIR):
                folder_path = os.path.join(UPLOAD_DIR, folder)
                if os.path.isdir(folder_path):
                    mtime = os.path.getmtime(folder_path)
                    if now - mtime > max_age:
                        print(f"Cleaning up old session folder: {folder_path}")
                        shutil.rmtree(folder_path, ignore_errors=True)
    except Exception as e:
        print(f"Warning: Failed to cleanup old sessions: {e}")

@app.post("/api/upload/video_preview")
def upload_video_preview(
    session_id: str = Form(...),
    video: UploadFile = File(...)
):
    """
    Accepts video MP4 upload, saves file into session, and extracts the video file's
    embedded audio track waveform via librosa for display on the video waveform track.
    """
    try:
        session_dir = os.path.join(UPLOAD_DIR, session_id)
        os.makedirs(session_dir, exist_ok=True)
        
        video_ext = os.path.splitext(video.filename)[1] or ".mp4"
        video_filename = f"source_video{video_ext}"
        video_path = os.path.join(session_dir, video_filename)
        
        with open(video_path, "wb") as buffer:
            shutil.copyfileobj(video.file, buffer)
            
        from core.audio import extract_video_audio_waveform
        video_wf = extract_video_audio_waveform(video_path)
        
        return {
            "success": True,
            "session_id": session_id,
            "video_filename": video_filename,
            "video_waveform": video_wf
        }
    except Exception as e:
        print(f"Error processing video preview upload: {e}")
        return JSONResponse(status_code=500, content={"detail": str(e)})

def perform_video_series_stitching(session_dir: str, filepaths: List[str]):
    ffmpeg_bin = get_ffmpeg_executable()
    ffprobe_bin = get_ffprobe_executable()
    n_clips = len(filepaths)
    if n_clips == 0:
        raise ValueError("No video clip files provided for stitching.")
        
    inputs = []
    filter_v_parts = []
    filter_a_parts = []
    filter_concat_parts = []

    for i, fp in enumerate(filepaths):
        inputs.extend(["-i", fp])
        filter_v_parts.append(
            f"[{i}:v]scale=iw*min(1920/iw\\,1080/ih):ih*min(1920/iw\\,1080/ih),"
            f"pad=1920:1080:(1920-iw*min(1920/iw\\,1080/ih))/2:(1080-ih*min(1920/iw\\,1080/ih))/2,setsar=1[v{i}];"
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
        
    filter_complex = "".join(filter_v_parts) + "".join(filter_a_parts) + "".join(filter_concat_parts) + f"concat=n={n_clips}:v=1:a=1[v_out][a_out]"
    
    fullres_path = os.path.join(session_dir, "source_video.mp4")
    preview_path = os.path.join(session_dir, "preview_video.mp4")
    
    # 1. Full Resolution Master (1080p)
    cmd_full = [
        ffmpeg_bin, "-y"
    ] + inputs + [
        "-filter_complex", filter_complex,
        "-map", "[v_out]", "-map", "[a_out]",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "18",
        "-c:a", "aac", "-b:a", "192k",
        fullres_path
    ]
    subprocess.run(cmd_full, check=True)
    
    # 2. Low Resolution Web Preview (480p)
    cmd_prev = [
        ffmpeg_bin, "-y", "-i", fullres_path,
        "-vf", "scale=-2:480",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-crf", "28",
        "-c:a", "aac", "-b:a", "96k",
        preview_path
    ]
    subprocess.run(cmd_prev, check=True)
    
    # 3. Waveform & duration
    from core.audio import extract_video_audio_waveform
    video_wf = extract_video_audio_waveform(fullres_path)
    
    total_dur = 0.0
    try:
        probe_cmd = [ffprobe_bin, "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", fullres_path]
        total_dur = float(subprocess.check_output(probe_cmd).decode("utf-8").strip())
    except Exception:
        pass
        
    return {
        "video_filename": "source_video.mp4",
        "preview_filename": "preview_video.mp4",
        "duration": total_dur,
        "video_waveform": video_wf
    }

@app.post("/api/upload_and_stitch_series")
def upload_and_stitch_series(
    session_id: str = Form(...),
    videos: List[UploadFile] = File(...)
):
    """
    Uploads an ordered series of video MP4 files, stitches them via FFmpeg into:
    1. Full resolution master source video (source_video.mp4)
    2. 480p low resolution preview video (preview_video.mp4)
    """
    try:
        session_dir = os.path.join(UPLOAD_DIR, session_id)
        os.makedirs(session_dir, exist_ok=True)
        
        filepaths = []
        for idx, vfile in enumerate(videos):
            ext = os.path.splitext(vfile.filename)[1] or ".mp4"
            filename = f"series_{idx}{ext}"
            filepath = os.path.join(session_dir, filename)
            with open(filepath, "wb") as buffer:
                shutil.copyfileobj(vfile.file, buffer)
            filepaths.append(filepath)
            
        if not filepaths:
            raise HTTPException(status_code=400, detail="No video files uploaded.")
            
        res_data = perform_video_series_stitching(session_dir, filepaths)
        return {
            "success": True,
            "session_id": session_id,
            "video_filename": res_data["video_filename"],
            "preview_filename": res_data["preview_filename"],
            "duration": res_data["duration"],
            "video_waveform": res_data["video_waveform"]
        }
    except Exception as e:
        print(f"Error uploading and stitching series: {e}")
        return JSONResponse(status_code=500, content={"detail": str(e)})

@app.post("/api/stitch/video_series")
def stitch_video_series(data: dict):
    """
    Stitches an ordered series of video clips into two master video files:
    1. Full resolution master source video (source_video.mp4)
    2. 480p low resolution preview video (preview_video.mp4)
    """
    try:
        session_id = data.get("session_id")
        clip_order = data.get("clip_order", [])
        
        if not session_id or not clip_order:
            raise HTTPException(status_code=400, detail="Missing session_id or clip_order.")
            
        session_dir = os.path.join(UPLOAD_DIR, session_id)
        filepaths = [os.path.join(session_dir, fn) for fn in clip_order if os.path.exists(os.path.join(session_dir, fn))]
        
        if not filepaths:
            raise HTTPException(status_code=400, detail="No valid clip files found.")
            
        res_data = perform_video_series_stitching(session_dir, filepaths)
        return {
            "success": True,
            "session_id": session_id,
            "video_filename": res_data["video_filename"],
            "preview_filename": res_data["preview_filename"],
            "duration": res_data["duration"],
            "video_waveform": res_data["video_waveform"]
        }
    except Exception as e:
        print(f"Error stitching video series: {e}")
        return JSONResponse(status_code=500, content={"detail": str(e)})

@app.post("/api/upload/audio_preview")
def upload_audio_preview(
    session_id: str = Form(...),
    audio: UploadFile = File(...)
):
    """
    Accepts background music MP3 upload, saves file, runs instant beat-tracking
    and waveform extraction via librosa, returning waveform peaks and beats.
    """
    try:
        session_dir = os.path.join(UPLOAD_DIR, session_id)
        os.makedirs(session_dir, exist_ok=True)
        
        audio_ext = os.path.splitext(audio.filename)[1] or ".mp3"
        audio_filename = f"source_audio{audio_ext}"
        audio_path = os.path.join(session_dir, audio_filename)
        
        with open(audio_path, "wb") as buffer:
            shutil.copyfileobj(audio.file, buffer)
            
        from core.audio import analyze_audio_beats
        audio_info = analyze_audio_beats(audio_path, min_interval=1.0)
        
        return {
            "success": True,
            "session_id": session_id,
            "audio_filename": audio_filename,
            "audio_url": f"/uploads/{session_id}/{audio_filename}",
            "tempo": audio_info.get("tempo", 120.0),
            "beats": audio_info.get("beats", []),
            "duration": audio_info.get("duration", 0.0),
            "waveform": audio_info.get("waveform", [])
        }
    except Exception as e:
        print(f"Error processing audio preview upload: {e}")
        return JSONResponse(status_code=500, content={"detail": str(e)})

@app.post("/api/analyze")
def analyze_media(
    session_id: str = Form(...),
    video: UploadFile = File(...),
    audio: UploadFile = File(...),
    moments_json: UploadFile = File(None),
    gemini_key: str = Form(None),
    api_delay: float = Form(5.0),
    gemini_model: str = Form("auto")
):
    """
    Accepts MP4 and MP3 files (and optional moments JSON), runs beat tracking 
    and clip parsing, updating the progress store incrementally.
    """
    cleanup_old_sessions()
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    os.makedirs(session_dir, exist_ok=True)
    
    # Initialize Progress Checklist
    progress_store[session_id] = {
        "percentage": 5,
        "status": "Uploading media files...",
        "checklist": {
            "upload": "active",
            "transcode": "pending",
            "audio": "pending",
            "cuts": "pending",
            "quality": "pending",
            "ai": "pending"
        }
    }
    
    # Save video file
    video_ext = os.path.splitext(video.filename)[1] or ".mp4"
    video_filename = f"source_video{video_ext}"
    video_path = os.path.join(session_dir, video_filename)
    with open(video_path, "wb") as buffer:
        shutil.copyfileobj(video.file, buffer)
        
    # Save audio file
    audio_ext = os.path.splitext(audio.filename)[1] or ".mp3"
    audio_filename = f"source_audio{audio_ext}"
    audio_path = os.path.join(session_dir, audio_filename)
    with open(audio_path, "wb") as buffer:
        shutil.copyfileobj(audio.file, buffer)

    # Retrieve video duration using ffprobe for accurate progress calculation
    video_duration = 0.0
    try:
        ffprobe_cmd = [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            video_path
        ]
        probe_res = subprocess.run(ffprobe_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if probe_res.returncode == 0:
            video_duration = float(probe_res.stdout.strip())
    except Exception as e:
        print(f"Warning: Could not extract video duration via ffprobe: {e}")

    # Transcode video copy to H.264 / AAC for browser preview compatibility
    # (Fixes issues where browsers can hear but not see HEVC/H.265 files)
    preview_filename = "preview_video.mp4"
    preview_path = os.path.join(session_dir, preview_filename)
    
    progress_store[session_id]["status"] = "Preparing web-compatible video preview (0% done)..."
    progress_store[session_id]["checklist"]["upload"] = "completed"
    progress_store[session_id]["checklist"]["transcode"] = "active"
    progress_store[session_id]["percentage"] = 15
    
    transcode_cmd = [
        "ffmpeg", "-y",
        "-progress", "pipe:1",
        "-i", video_path,
        "-vf", "scale=-2:360",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-preset", "ultrafast",
        "-crf", "28",
        "-c:a", "aac",
        "-b:a", "96k",
        preview_path
    ]
    
    transcode_err_log = os.path.join(session_dir, "ffmpeg_transcode_error.log")
    with open(transcode_err_log, "w") as err_file:
        process = subprocess.Popen(
            transcode_cmd,
            stdout=subprocess.PIPE,
            stderr=err_file,
            text=True,
            bufsize=1
        )
        
        total_us = video_duration * 1_000_000
        
        while True:
            line = process.stdout.readline()
            if not line:
                break
                
            if line.startswith("out_time_us="):
                try:
                    out_time_us = int(line.split("=")[1].strip())
                    out_time_us = max(0, out_time_us)
                    if total_us > 0:
                        pct = min(100.0, (out_time_us / total_us) * 100.0)
                        # Scale 0-100% transcode progress to 15-30% overall progress
                        overall_pct = int(15 + (pct * 0.15))
                        progress_store[session_id]["percentage"] = overall_pct
                        progress_store[session_id]["status"] = f"Preparing web-compatible video preview ({int(pct)}% done)..."
                except Exception as e:
                    print(f"Error parsing transcode progress: {e}")
                    
            if "progress=end" in line:
                break
                
        process.communicate()
        
    if process.returncode != 0:
        err_msg = "Unknown preview transcode error."
        if os.path.exists(transcode_err_log):
            with open(transcode_err_log, "r") as f:
                err_msg = f.read()
        print(f"Warning: Preview transcoding failed: {err_msg}. Using original file for preview.")
        preview_filename = video_filename  # Fallback to original
        
    progress_store[session_id]["percentage"] = 30
    progress_store[session_id]["status"] = "Starting audio beat-tracking..."
    progress_store[session_id]["checklist"]["transcode"] = "completed"
    progress_store[session_id]["checklist"]["audio"] = "active"

    try:
        # Run audio analysis (beat tracking)
        audio_info = analyze_audio_beats(audio_path, min_interval=1.0)
        
        progress_store[session_id]["percentage"] = 40
        progress_store[session_id]["checklist"]["audio"] = "completed"
        
        # If user uploaded a custom moments JSON file, parse it and bypass local video analyzer
        if moments_json is not None:
            progress_store[session_id]["status"] = "Importing pre-analyzed AI moments JSON..."
            progress_store[session_id]["checklist"]["cuts"] = "active"
            progress_store[session_id]["checklist"]["quality"] = "active"
            
            # Read and parse custom JSON content
            json_content = moments_json.file.read()
            moments_data = json.loads(json_content.decode("utf-8"))
            moments = moments_data.get("moments", [])
            
            # Save a copy of the custom JSON in the session directory for download/export
            custom_json_path = os.path.join(session_dir, "moments_gemini.json")
            with open(custom_json_path, "w") as f:
                json.dump(moments_data, f, indent=4)
            # Sort moments chronologically by start_s to guarantee perfect alignment with the timeline
            moments = sorted(moments, key=lambda x: float(x.get("start_s", 0.0)))
            
            clips = []
            for idx, m in enumerate(moments):
                reason_str = m.get("reason", "Imported Clip")
                is_analyzed = True
                if "skipped" in reason_str.lower() or "failed" in reason_str.lower():
                    is_analyzed = False
                    
                key_moment_val = m.get("key_moment")
                if key_moment_val is not None:
                    try:
                        key_moment_val = float(key_moment_val)
                    except (ValueError, TypeError):
                        key_moment_val = None
                        
                clips.append({
                    "id": m.get("id", f"m{idx:03d}"),
                    "start": float(m.get("start_s", 0.0)),
                    "end": float(m.get("end_s", 0.0)),
                    "duration": float(m.get("end_s", 0.0) - m.get("start_s", 0.0)),
                    "score": float(m.get("priority", 0.5)),
                    "description": reason_str,
                    "sharpness": float(m.get("confidence", 1.0)),
                    "stability": 1.0,
                    "colorfulness": 1.0,
                    "cinematic_score": float(m.get("priority", 0.5)),
                    "story_score": float(m.get("priority", 0.5)),
                    "is_gemini_analyzed": is_analyzed,
                    "key_moment": key_moment_val
                })
                
            # Write to standard analysis_report.json
            report_path = os.path.join(session_dir, "analysis_report.json")
            with open(report_path, "w") as f:
                json.dump(clips, f, indent=4)
                
            progress_store[session_id]["percentage"] = 90
            progress_store[session_id]["status"] = "Moments imported. Wrapping up..."
            progress_store[session_id]["checklist"]["cuts"] = "completed"
            progress_store[session_id]["checklist"]["quality"] = "completed"
            progress_store[session_id]["checklist"]["ai"] = "completed"
        else:
            # Run local video analysis
            progress_store[session_id]["status"] = "Detecting video scene cuts..."
            progress_store[session_id]["checklist"]["cuts"] = "active"
            progress_store[session_id]["percentage"] = 50
            
            def analyze_progress_cb(pct, status_text, checklist=None, warning=None):
                if session_id in progress_store:
                    progress_store[session_id]["percentage"] = pct
                    progress_store[session_id]["status"] = status_text

            clips = analyze_video_clips(
                preview_path, 
                gemini_api_key=gemini_key, 
                delay=api_delay, 
                model_name=gemini_model,
                progress_callback=analyze_progress_cb
            )
            
            progress_store[session_id]["percentage"] = 80
            progress_store[session_id]["status"] = "Evaluating visual details and duplicates..."
            progress_store[session_id]["checklist"]["cuts"] = "completed"
            progress_store[session_id]["checklist"]["quality"] = "completed"
            progress_store[session_id]["checklist"]["ai"] = "completed"
            
        progress_store[session_id]["percentage"] = 100
        progress_store[session_id]["status"] = "Analysis completed!"
        
        # Load final report clips from file
        report_path = os.path.join(session_dir, "analysis_report.json")
        with open(report_path, "r") as f:
            final_clips = json.load(f)
            
        return {
            "success": True,
            "session_id": session_id,
            "video_filename": video_filename,
            "preview_filename": preview_filename,
            "audio_filename": audio_filename,
            "tempo": audio_info["tempo"],
            "audio_duration": audio_info["duration"],
            "beats": audio_info["beats"],
            "waveform": audio_info.get("waveform", []),
            "clips": final_clips
        }
    except Exception as e:
        print(f"Error during analysis: {e}")
        progress_store[session_id] = {
            "percentage": 100,
            "status": f"Error: {str(e)}",
            "checklist": {}
        }
        try:
            if os.path.exists(session_dir):
                shutil.rmtree(session_dir)
        except Exception as rm_err:
            print(f"Warning: Failed to clean up session directory: {rm_err}")
        raise HTTPException(status_code=500, detail=str(e))

def run_background_moments_generation(session_id: str, video_path: str, output_json_path: str, gemini_key: str, delay: float = 5.0, model_name: str = "auto", raw_clips: list = None, min_clip_dur: float = 3.0, detect_peak_highlights: bool = True):
    """
    Runner task executing moments extraction on the background thread.
    """
    def progress_cb(pct, status, checklist, warning=None):
        progress_store[session_id] = {
            "percentage": pct,
            "status": status,
            "checklist": checklist
        }
        if warning:
            progress_store[session_id]["warning"] = warning
    try:
        generate_moments_json_file(video_path, output_json_path, gemini_key, progress_cb, delay=delay, model_name=model_name, raw_clips=raw_clips, min_clip_dur=min_clip_dur, detect_peak_highlights=detect_peak_highlights)
    except Exception as e:
        print(f"Error in background moments generation: {e}")
        progress_store[session_id] = {
            "percentage": 100,
            "status": f"AI moments extraction failed: {str(e)}",
            "checklist": {}
        }

@app.post("/api/moments/upload")
def upload_video_for_moments(video: UploadFile = File(...), session_id: str = Form(None)):
    cleanup_old_sessions()
    session_id = session_id or str(uuid.uuid4())
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    os.makedirs(session_dir, exist_ok=True)
    
    video_ext = os.path.splitext(video.filename)[1] or ".mp4"
    video_filename = f"source_video{video_ext}"
    video_path = os.path.join(session_dir, video_filename)
    with open(video_path, "wb") as buffer:
        shutil.copyfileobj(video.file, buffer)
        
    # Generate web-compatible preview video (fixes HEVC/H.265 audio-only playbacks)
    preview_filename = "preview_video.mp4"
    preview_path = os.path.join(session_dir, preview_filename)
    try:
        transcode_cmd = [
            "ffmpeg", "-y",
            "-i", video_path,
            "-vf", "scale=-2:360",
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-preset", "ultrafast",
            "-crf", "28",
            "-c:a", "aac",
            "-b:a", "96k",
            preview_path
        ]
        subprocess.run(transcode_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    except Exception as e:
        print(f"Warning: Failed to generate browser compatible preview for moments checklist: {e}")
        # Fallback copy if transcoding fails
        try:
            shutil.copy2(video_path, preview_path)
        except Exception:
            pass
            
    return {
        "success": True, 
        "session_id": session_id, 
        "video_filename": video_filename, 
        "preview_filename": preview_filename
    }

@app.post("/api/upload/highres")
def upload_highres_video(video: UploadFile = File(...), session_id: str = Form(...)):
    """
    Saves the optional full resolution highres video file to the session folder.
    This file is not transcoded, as it is only used for highres final compiles.
    """
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id is required")
        
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    os.makedirs(session_dir, exist_ok=True)
    
    video_ext = os.path.splitext(video.filename)[1] or ".mp4"
    highres_filename = f"highres_video{video_ext}"
    highres_path = os.path.join(session_dir, highres_filename)
    
    with open(highres_path, "wb") as buffer:
        shutil.copyfileobj(video.file, buffer)
        
    return {"success": True, "highres_filename": highres_filename}

@app.post("/api/moments/split")
def split_video_only(data: dict):
    """
    Runs only the local HSV scene cut detection on the uploaded video
    and returns the list of detected sub-clips before API processing.
    """
    session_id = data.get("session_id")
    min_clip_dur = float(data.get("min_clip_dur", 3.0))
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id is required")
        
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    if not os.path.exists(session_dir):
        raise HTTPException(status_code=400, detail="Session directory not found")
        
    # Find source video
    video_filename = None
    for f in os.listdir(session_dir):
        if f.startswith("source_video."):
            video_filename = f
            break
            
    if not video_filename:
        raise HTTPException(status_code=400, detail="Source video not found in session")
        
    video_path = os.path.join(session_dir, video_filename)
    try:
        from core.video_analyzer import detect_video_scene_cuts
        raw_clips = detect_video_scene_cuts(video_path, min_clip_dur=min_clip_dur)
        return {"success": True, "clips": raw_clips}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Split failed: {str(e)}")

@app.post("/api/moments/generate")
def start_moments_generation(data: dict, background_tasks: BackgroundTasks):
    session_id = data.get("session_id")
    gemini_key = data.get("gemini_key") or os.getenv("GEMINI_API_KEY", "")
    delay = float(data.get("delay", 5.0))
    gemini_model = data.get("gemini_model", "auto")
    raw_clips = data.get("clips", None)
    min_clip_dur = float(data.get("min_clip_dur", 3.0))
    detect_peak_highlights = bool(data.get("detect_peak_highlights", True))
    
    if not session_id:
        raise HTTPException(status_code=400, detail="session_id is required")
        
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    if not os.path.exists(session_dir):
        raise HTTPException(status_code=400, detail="Session directory not found")
        
    # Find source video
    video_filename = "source_video.mp4"
    for f in os.listdir(session_dir):
        if f.startswith("source_video."):
            video_filename = f
            break
            
    video_path = os.path.join(session_dir, video_filename)
    output_json_path = os.path.join(session_dir, "moments_gemini.json")
    
    # Initialize checklist in progress_store
    progress_store[session_id] = {
        "percentage": 5,
        "status": "Initializing AI moments extraction...",
        "checklist": {
            "detect_cuts": "active",
            "slice_video": "pending",
            "gemini_upload": "pending",
            "gemini_describe": "pending"
        }
    }
    
    background_tasks.add_task(
        run_background_moments_generation,
        session_id, video_path, output_json_path, gemini_key, delay, gemini_model, raw_clips, min_clip_dur, detect_peak_highlights
    )
    
    return {"success": True, "message": "Moments extraction started in background."}

@app.get("/api/moments/load/{session_id}")
def load_generated_moments(session_id: str):
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    output_json_path = os.path.join(session_dir, "moments_gemini.json")
    if not os.path.exists(output_json_path):
        raise HTTPException(status_code=404, detail="Generated moments JSON not found")
        
    with open(output_json_path, "r") as f:
        moments_data = json.load(f)
        
    return moments_data

@app.post("/api/generate")
def generate_reel(data: dict):
    """
    Assembles the highlights reel based on chosen strategy and parameters.
    """
    session_id = data.get("session_id")
    video_filename = data.get("video_filename")
    audio_filename = data.get("audio_filename")
    beats = data.get("beats")
    strategy = data.get("strategy", "full")
    fade_duration = float(data.get("fade_duration", 2.0))
    fade_in_duration = float(data.get("fade_in_duration", 0.0))
    manual_exclusions = data.get("manual_exclusions", [])
    manual_inclusions = data.get("manual_inclusions", [])
    clip_order = data.get("clip_order", [])
    key_moments = data.get("key_moments", {})
    clip_edits = data.get("clip_edits", {})
    sound_blend = float(data.get("sound_blend", 50)) / 100.0
    sound_blend = max(0.0, min(1.0, sound_blend))
    
    if not session_id or not video_filename or not audio_filename or not beats:
        raise HTTPException(status_code=400, detail="Missing required parameters.")
        
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    
    # Check if highres compilation is requested or if highres_filename is specified
    is_highres = bool(data.get("is_highres", False)) or ("highres_video" in video_filename)
    
    # If highres is requested but highres_video is not uploaded, use original source_video file
    if is_highres and not os.path.exists(os.path.join(session_dir, video_filename)):
        for f in os.listdir(session_dir):
            if f.startswith("source_video."):
                video_filename = f
                break

    video_path = os.path.join(session_dir, video_filename)
    audio_path = os.path.join(session_dir, audio_filename)
    clips_report_path = os.path.join(session_dir, "analysis_report.json")
    
    suffix = "fullres" if is_highres else "preview"
    output_filename = f"highlights_{strategy}_{suffix}.mp4"
    output_path = os.path.join(session_dir, output_filename)
    
    if not os.path.exists(video_path) or not os.path.exists(audio_path) or not os.path.exists(clips_report_path):
        raise HTTPException(status_code=404, detail="Session files not found. Please re-upload.")
        
    # Reset progress store for Generation checklist (using distinct key to prevent race conditions)
    progress_key = session_id + "_generate"
    progress_store[progress_key] = {
        "percentage": 10,
        "status": "Aligning clips to beat slots...",
        "checklist": {
            "align": "active",
            "ffmpeg": "pending",
            "fade": "pending"
        }
    }
    
    try:
        progress_store[progress_key]["percentage"] = 30
        progress_store[progress_key]["status"] = f"Compiling {'Full Resolution' if is_highres else 'Preview'} highlights reel via FFmpeg..."
        progress_store[progress_key]["checklist"]["align"] = "completed"
        progress_store[progress_key]["checklist"]["ffmpeg"] = "active"
        
        # Define progress callback to scale FFmpeg progress (0-100%) to overall progress (30-90%)
        def ffmpeg_progress_cb(ffmpeg_pct):
            overall_pct = int(30 + (ffmpeg_pct * 0.6))
            progress_store[progress_key]["percentage"] = overall_pct
            progress_store[progress_key]["status"] = f"Compiling {'Full Resolution' if is_highres else 'Preview'} highlights reel via FFmpeg ({int(ffmpeg_pct)}% done)..."

        result = assemble_highlights(
            video_path=video_path,
            audio_path=audio_path,
            beats=beats,
            clips_report_path=clips_report_path,
            strategy=strategy,
            fade_duration=fade_duration,
            fade_in_duration=fade_in_duration,
            output_path=output_path,
            progress_callback=ffmpeg_progress_cb,
            manual_exclusions=manual_exclusions,
            manual_inclusions=manual_inclusions,
            clip_order=clip_order,
            key_moments=key_moments,
            clip_edits=clip_edits,
            sound_blend=sound_blend
        )
        
        progress_store[progress_key]["percentage"] = 90
        progress_store[progress_key]["status"] = "Applying audio & video fade-outs..."
        progress_store[progress_key]["checklist"]["ffmpeg"] = "completed"
        progress_store[progress_key]["checklist"]["fade"] = "active"
        
        # Return web-accessible URLs
        video_url = f"/uploads/{session_id}/{output_filename}"
        
        progress_store[progress_key]["percentage"] = 100
        progress_store[progress_key]["status"] = "Reel compiled successfully!"
        progress_store[progress_key]["checklist"]["fade"] = "completed"
        
        return {
            "success": True,
            "video_url": video_url,
            "duration": result["duration"],
            "fade_duration": result["fade_duration"],
            "timeline": result["timeline"]
        }
    except Exception as e:
        print(f"Error during video generation: {e}")
        progress_store[progress_key] = {
            "percentage": 100,
            "status": f"Compilation Error: {str(e)}",
            "checklist": {}
        }
        raise HTTPException(status_code=500, detail=str(e))

def get_ffmpeg_executable():
    """Locates ffmpeg binary reliably across development and PyInstaller production environments."""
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
        os.path.join(base_dir, "..", "desktop", "resources", "ffmpeg", "ffmpeg.exe"),
        os.path.join(base_dir, "..", "dist", "clipedit_backend", "ffmpeg.exe"),
        "C:\\ffmpeg\\bin\\ffmpeg.exe"
    ])
    
    for c in candidates:
        norm_p = os.path.normpath(c)
        if os.path.exists(norm_p):
            return norm_p
            
    return "ffmpeg"

def has_audio_stream(filepath: str) -> bool:
    """Checks whether a video file contains an audio stream via ffprobe."""
    ffprobe_bin = get_ffprobe_executable()
    try:
        cmd = [
            ffprobe_bin, "-v", "error",
            "-show_entries", "stream=codec_type",
            "-of", "csv=p=0",
            filepath
        ]
        out = subprocess.check_output(cmd, stderr=subprocess.DEVNULL).decode("utf-8")
        return "audio" in out
    except Exception:
        return False

def get_ffprobe_executable():
    """Locates ffprobe binary reliably across development and PyInstaller production environments."""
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
        os.path.join(base_dir, "..", "desktop", "resources", "ffmpeg", "ffprobe.exe"),
        os.path.join(base_dir, "..", "dist", "clipedit_backend", "ffprobe.exe"),
        "C:\\ffmpeg\\bin\\ffprobe.exe"
    ])
    
    for c in candidates:
        norm_p = os.path.normpath(c)
        if os.path.exists(norm_p):
            return norm_p
            
    return "ffprobe"

@app.get("/api/project/resolutions/{session_id}")
def get_session_resolutions(session_id: str):
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    if not os.path.exists(session_dir):
        raise HTTPException(status_code=404, detail="Session directory not found")
        
    def probe_file_details(filename):
        if not filename:
            return None
        filepath = os.path.join(session_dir, filename)
        if not os.path.exists(filepath):
            return None
            
        width, height, fps, bitrate = None, None, 30.0, None
        
        # Primary: Use ffprobe binary via get_ffprobe_executable()
        ffprobe_bin = get_ffprobe_executable()
        try:
            cmd = [
                ffprobe_bin, "-v", "error",
                "-show_entries", "stream=codec_type,width,height,r_frame_rate,bit_rate",
                "-show_entries", "format=bit_rate,duration",
                "-of", "json",
                filepath
            ]
            info = json.loads(subprocess.check_output(cmd, stderr=subprocess.DEVNULL).decode("utf-8"))
            for st in info.get("streams", []):
                if st.get("codec_type") == "video":
                    if st.get("width") and st.get("height"):
                        width = int(st["width"])
                        height = int(st["height"])
                    if st.get("r_frame_rate"):
                        try:
                            num, den = st["r_frame_rate"].split("/")
                            if float(den) > 0:
                                fps = round(float(num) / float(den), 1)
                        except Exception:
                            pass
                    if st.get("bit_rate"):
                        try:
                            bitrate = int(st["bit_rate"])
                        except ValueError:
                            pass
                    break
            if not bitrate:
                fmt_br = info.get("format", {}).get("bit_rate")
                if fmt_br:
                    try:
                        bitrate = int(fmt_br)
                    except ValueError:
                        pass
        except Exception as e:
            print(f"ffprobe resolution probe notice for {filename}: {e}")

        # Secondary: Use OpenCV cv2.VideoCapture fallback if ffprobe didn't extract dimensions
        if not width or not height:
            try:
                import cv2
                cap = cv2.VideoCapture(filepath)
                if cap.isOpened():
                    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
                    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
                    if w > 0 and h > 0:
                        width = w
                        height = h
                    fps_val = cap.get(cv2.CAP_PROP_FPS)
                    if fps_val > 0:
                        fps = round(float(fps_val), 1)
                    frame_count = cap.get(cv2.CAP_PROP_FRAME_COUNT)
                    if fps_val > 0 and frame_count > 0:
                        dur = frame_count / fps_val
                        if dur > 0:
                            file_size_bytes = os.path.getsize(filepath)
                            bitrate = int(((file_size_bytes * 8) / dur) - 192000)
                    cap.release()
            except Exception as cv_err:
                print(f"OpenCV probe notice for {filename}: {cv_err}")

        width = width or 1920
        height = height or 1080
            
        br_str = f"{bitrate // 1000000} Mbps" if (bitrate and bitrate >= 1000000) else (f"{bitrate // 1000} Kbps" if bitrate else "Original Quality")
        return {
            "filename": filename,
            "width": width,
            "height": height,
            "fps": fps,
            "bitrate": br_str,
            "resolution_str": f"{width} x {height}",
            "detail_str": f"{width} x {height} @ {fps}fps ({br_str})"
        }

    highres_file = None
    for f in os.listdir(session_dir):
        if f.startswith("highres_video."):
            highres_file = f
            break
    if not highres_file:
        for f in os.listdir(session_dir):
            if f.startswith("source_video."):
                highres_file = f
                break

    preview_file = "preview_video.mp4" if os.path.exists(os.path.join(session_dir, "preview_video.mp4")) else highres_file

    return {
        "fullres": probe_file_details(highres_file),
        "preview": probe_file_details(preview_file)
    }

@app.post("/api/project/check")
def check_project_files(data: dict):
    session_id = data.get("session_id")
    video_filename = data.get("video_filename")
    audio_filename = data.get("audio_filename")
    
    if not session_id:
        return {"exists": False, "video_exists": False, "audio_exists": False, "preview_exists": False}
        
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    if not os.path.exists(session_dir):
        return {"exists": False, "video_exists": False, "audio_exists": False, "preview_exists": False}
        
    video_exists = os.path.exists(os.path.join(session_dir, video_filename)) if video_filename else False
    audio_exists = os.path.exists(os.path.join(session_dir, audio_filename)) if audio_filename else False
    
    preview_exists = False
    for f in os.listdir(session_dir):
        if f.startswith("preview_"):
            preview_exists = True
            break
            
    return {
        "exists": video_exists and audio_exists,
        "video_exists": video_exists,
        "audio_exists": audio_exists,
        "preview_exists": preview_exists
    }

@app.post("/api/upload/audio_preview")
async def upload_audio_preview(audio: UploadFile = File(...), session_id: str = Form(None)):
    """
    Saves an audio file and returns its beat list & waveform visualization data immediately.
    """
    if not session_id:
        session_id = str(uuid.uuid4())
        
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    os.makedirs(session_dir, exist_ok=True)
    
    audio_filename = f"audio_{uuid.uuid4().hex[:8]}.mp3"
    audio_path = os.path.join(session_dir, audio_filename)
    
    with open(audio_path, "wb") as f:
        shutil.copyfileobj(audio.file, f)
        
    try:
        audio_info = analyze_audio_beats(audio_path, min_interval=1.0)
        return {
            "success": True,
            "session_id": session_id,
            "audio_filename": audio_filename,
            "audio_url": f"/uploads/{session_id}/{audio_filename}",
            "duration": audio_info["duration"],
            "tempo": audio_info["tempo"],
            "beats": audio_info["beats"],
            "waveform": audio_info["waveform"]
        }
    except Exception as e:
        print(f"Error processing audio preview: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/reset/{session_id}")
def reset_session(session_id: str):
    if session_id in progress_store:
        del progress_store[session_id]
    session_dir = os.path.join(UPLOAD_DIR, session_id)
    if os.path.exists(session_dir):
        try:
            shutil.rmtree(session_dir)
        except Exception as e:
            print(f"Warning: Failed to delete session directory: {e}")
    return {"success": True, "message": "Session reset successfully"}

if __name__ == "__main__":
    # Android: bind to 0.0.0.0 so Chrome/Termux localhost works
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port, reload=False)
