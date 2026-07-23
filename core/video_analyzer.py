import cv2
import numpy as np
import os
import json
import time
import requests
import mimetypes
import base64

def upload_file_rest(file_path: str, api_key: str) -> dict:
    file_name = os.path.basename(file_path)
    mime_type, _ = mimetypes.guess_type(file_path)
    mime_type = mime_type or 'video/mp4'
    
    with open(file_path, "rb") as f:
        file_bytes = f.read()
        
    metadata = {"file": {"displayName": file_name}}
    
    init_url = f"https://generativelanguage.googleapis.com/upload/v1beta/files?key={api_key}"
    headers = {
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": str(len(file_bytes)),
        "X-Goog-Upload-Header-Content-Type": mime_type,
        "Content-Type": "application/json"
    }
    
    res = requests.post(init_url, headers=headers, json=metadata)
    if res.status_code != 200:
        raise ValueError(f"Failed to initiate upload: {res.text}")
        
    upload_url = res.headers.get("X-Goog-Upload-URL")
    if not upload_url:
        raise ValueError("Missing X-Goog-Upload-URL header")
        
    upload_headers = {
        "Content-Length": str(len(file_bytes)),
        "X-Goog-Upload-Command": "upload, finalize",
        "X-Goog-Upload-Offset": "0"
    }
    res = requests.put(upload_url, headers=upload_headers, data=file_bytes)
    if res.status_code != 200:
        raise ValueError(f"Failed to upload file content: {res.text}")
        
    file_info = res.json()
    return file_info.get("file")

def get_file_rest(file_name: str, api_key: str) -> dict:
    url = f"https://generativelanguage.googleapis.com/v1beta/{file_name}?key={api_key}"
    res = requests.get(url)
    if res.status_code != 200:
        raise ValueError(f"Failed to check file state: {res.text}")
    return res.json()

def delete_file_rest(file_name: str, api_key: str):
    url = f"https://generativelanguage.googleapis.com/v1beta/{file_name}?key={api_key}"
    res = requests.delete(url)
    if res.status_code != 200:
        print(f"Warning: Failed to delete file {file_name}: {res.text}")

import re

def make_api_post_request_with_retry(url: str, json_payload: dict, retries=3, initial_delay=10.0) -> dict:
    """
    Executes a POST request to the Gemini API, automatically retrying on 429 rate limit
    errors using exponential backoff.
    """
    delay = initial_delay
    for attempt in range(retries + 1):
        res = requests.post(url, json=json_payload)
        if res.status_code == 200:
            return res.json()
        elif res.status_code == 429:
            if attempt == retries:
                raise ValueError(f"Gemini API rate limit exceeded (429). Failed after {retries} retries.")
            print(f"Warning: Gemini API returned 429 (Rate Limit). Retrying in {delay}s (Attempt {attempt+1}/{retries})...")
            time.sleep(delay)
            delay *= 2  # Exponential backoff
        else:
            # Check if details indicate quota exhaustion
            try:
                err_data = res.json()
                msg = err_data.get("error", {}).get("message", "")
                if "quota" in msg.lower() or "limit" in msg.lower() or "exhausted" in msg.lower():
                    if attempt == retries:
                        raise ValueError(f"Gemini API rate limit exceeded. Failed after {retries} retries: {msg}")
                    print(f"Warning: Gemini API quota exhausted error. Retrying in {delay}s (Attempt {attempt+1}/{retries})...")
                    time.sleep(delay)
                    delay *= 2
                    continue
            except Exception:
                pass
            raise ValueError(f"Gemini API request failed (Status {res.status_code}): {res.text}")
    raise ValueError(f"Gemini API rate limit exceeded. Failed after {retries} retries.")

def parse_json_robust(text: str) -> dict:
    """
    Cleans raw response text and parses it into JSON, extracting JSON objects
    using regular expressions if necessary.
    """
    text_clean = text.strip()
    if text_clean.startswith("```"):
        lines = text_clean.split("\n")
        if lines[0].startswith("```json") or lines[0].startswith("```"):
            text_clean = "\n".join(lines[1:-1]).strip()
            
    try:
        return json.loads(text_clean)
    except json.JSONDecodeError as e:
        # Search for first occurrences of { ... } in case of wrapping explanations
        match = re.search(r"\{.*\}", text_clean, re.DOTALL)
        if match:
            try:
                return json.loads(match.group(0))
            except json.JSONDecodeError:
                pass
        raise e

def generate_content_rest(model_name: str, file_uri: str, mime_type: str, prompt: str, api_key: str) -> str:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
    
    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "fileData": {
                            "mimeType": mime_type,
                            "fileUri": file_uri
                        }
                    },
                    {
                        "text": prompt
                    }
                ]
            }
        ],
        "generationConfig": {
            "responseMimeType": "application/json"
        }
    }
    
    res_data = make_api_post_request_with_retry(url, payload)
    try:
        text_content = res_data["candidates"][0]["content"]["parts"][0]["text"]
        return text_content
    except KeyError:
        raise ValueError(f"Unexpected response structure: {res_data}")

def generate_content_image_rest(model_name: str, img_bytes: bytes, mime_type: str, prompt: str, api_key: str) -> str:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
    
    img_b64 = base64.b64encode(img_bytes).decode('utf-8')
    
    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "inlineData": {
                            "mimeType": mime_type,
                            "data": img_b64
                        }
                    },
                    {
                        "text": prompt
                    }
                ]
            }
        ],
        "generationConfig": {
            "responseMimeType": "application/json"
        }
    }
    
    res_data = make_api_post_request_with_retry(url, payload)
    try:
        text_content = res_data["candidates"][0]["content"]["parts"][0]["text"]
        return text_content
    except KeyError:
        raise ValueError(f"Unexpected response structure: {res_data}")

def detect_best_model(api_key: str) -> str:
    """
    Queries the models service to find the best available Gemini model.
    Prioritizes gemini-3.5-flash, gemini-3.1-flash-lite.
    """
    try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models?key={api_key}"
        res = requests.get(url, timeout=3.0)
        if res.status_code == 200:
            models_data = res.json()
            models_list = models_data.get("models", [])
            model_names = [m.get("name", "").replace("models/", "") for m in models_list]
            
            # Prioritized order of candidates (only these work on this key)
            candidates = [
                "gemini-3.5-flash",
                "gemini-3.1-flash-lite"
            ]
            
            for candidate in candidates:
                if candidate in model_names:
                    print(f"Detected working candidate model: {candidate}")
                    return candidate
            
            # Fallback check by prefix
            for prefix in ["gemini-3.5", "gemini-3.1"]:
                for name in model_names:
                    if name.startswith(prefix) and "flash" in name:
                        print(f"Detected matching prefix model: {name}")
                        return name
                        
            # Absolute fallback to first working candidate found
            for name in model_names:
                if "gemini-3.5-flash" in name or "gemini-3.1-flash-lite" in name:
                    return name
        else:
            print(f"Warning: Failed to fetch models list (status {res.status_code}): {res.text}")
    except Exception as e:
        print(f"Warning: Error during model detection: {e}")
        
    return "gemini-3.5-flash"

def compute_dhash(image, hash_size=8):
    """
    Computes a Difference Hash (dHash) for an image.
    Used for detecting duplicate or highly similar video clips.
    """
    # Resize and convert to grayscale
    resized = cv2.resize(image, (hash_size + 1, hash_size))
    gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
    # Compare adjacent pixels
    diff = gray[:, 1:] > gray[:, :-1]
    return diff

def hamming_distance(hash1, hash2):
    """
    Calculates the Hamming distance between two boolean dHash matrices.
    """
    return np.count_nonzero(hash1 != hash2)

def analyze_video_clips(video_path: str, gemini_api_key: str = None, delay: float = 5.0, model_name: str = "auto", progress_callback = None) -> list:
    """
    Performs scene cut detection, local quality analysis, and optional
    multimodal Gemini AI analysis to generate a scored clip database.
    """
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Video file not found: {video_path}")

    # Open video file
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise ValueError(f"Failed to open video file: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    duration = total_frames / fps if fps > 0 else 1.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    
    print(f"Analyzing Video: {width}x{height} @ {fps:.2f}fps, Duration: {duration:.2f}s, Total Frames: {total_frames}")

    # Step 1: Scene Cut Detection via HSV Histogram Differences
    print("Step 1: Detecting scene cuts...")
    frame_diffs = []
    prev_hist = None
    frame_idx = 0
    step = max(1, int(fps / 10))  # Downsample to ~10 frames per second for speed
    frame_indices = []

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
            
        if frame_idx % step == 0:
            # Resize frame to speed up histogram calculation
            small_frame = cv2.resize(frame, (320, 180))
            hsv = cv2.cvtColor(small_frame, cv2.COLOR_BGR2HSV)
            
            # Compute 2D Hue-Saturation Histogram
            hist = cv2.calcHist([hsv], [0, 1], None, [8, 8], [0, 180, 0, 256])
            cv2.normalize(hist, hist)
            hist = hist.flatten()
            
            if prev_hist is not None:
                # Compare correlation
                score = cv2.compareHist(prev_hist, hist, cv2.HISTCMP_CORREL)
                diff = 1.0 - score
                frame_diffs.append((frame_idx, diff))
            
            prev_hist = hist
            frame_indices.append(frame_idx)

            if progress_callback and total_frames > 0 and (frame_idx % (step * 20) == 0):
                proc_sec = frame_idx / fps
                pct = 50 + int((frame_idx / total_frames) * 20)
                try:
                    progress_callback(pct, f"Detecting scene cuts: processed {proc_sec:.1f}s of {duration:.1f}s total...")
                except TypeError:
                    progress_callback(pct, f"Detecting scene cuts: processed {proc_sec:.1f}s of {duration:.1f}s total...")
            
        frame_idx += 1

    # Extract scene cuts based on difference spikes
    scene_cuts = [0.0]  # Start time in seconds
    if len(frame_diffs) > 0:
        diff_vals = [d for _, d in frame_diffs]
        mean_diff = np.mean(diff_vals)
        std_diff = np.std(diff_vals)
        
        # Threshold: mean + 2.5 * std dev, minimum 0.25 difference
        threshold = max(0.25, mean_diff + 2.5 * std_diff)
        
        print(f"Scene detection threshold: {threshold:.3f} (mean diff: {mean_diff:.3f})")
        
        for i, (f_idx, diff) in enumerate(frame_diffs):
            # Check for local peak
            is_peak = True
            if i > 0 and diff < frame_diffs[i-1][1]:
                is_peak = False
            if i < len(frame_diffs) - 1 and diff < frame_diffs[i+1][1]:
                is_peak = False
                
            if diff > threshold and is_peak:
                cut_time = f_idx / fps
                # Enforce a minimum clip duration of 1.0 second during initial cut detection
                if cut_time - scene_cuts[-1] >= 1.0:
                    scene_cuts.append(cut_time)

    # Append end of video
    if duration - scene_cuts[-1] >= 1.0:
        scene_cuts.append(duration)
    else:
        scene_cuts[-1] = duration

    # Create Clip intervals
    clips = []
    for idx in range(len(scene_cuts) - 1):
        clips.append({
            "id": idx,
            "start": float(scene_cuts[idx]),
            "end": float(scene_cuts[idx+1]),
            "duration": float(scene_cuts[idx+1] - scene_cuts[idx])
        })
        
    print(f"Detected {len(clips)} raw clips.")

    # Step 2: Quality & Aesthetic Analysis for each clip
    print("Step 2: Performing clip aesthetic analysis...")
    
    # Initialize Gemini API REST connection if key is provided (unless Local Only mode is selected)
    use_gemini = False
    working_model_name = "gemini-1.5-flash" if model_name == "auto" else model_name
    
    if model_name in ["local_only", "local"]:
        use_gemini = False
        print("Local-Only mode selected. Bypassing Gemini API and using 100% offline local analysis.")
    elif gemini_api_key:
        try:
            if model_name == "auto":
                # Dynamically auto-detect best available Flash model for this API key
                working_model_name = detect_best_model(gemini_api_key)
            # Test the selected model's availability
            test_url = f"https://generativelanguage.googleapis.com/v1beta/models/{working_model_name}?key={gemini_api_key}"
            res = requests.get(test_url)
            if res.status_code == 200:
                use_gemini = True
                print(f"Gemini API configured successfully. Using model '{working_model_name}' via REST.")
            else:
                raise ValueError(f"Invalid API key or model '{working_model_name}' is unavailable. Status {res.status_code}: {res.text}")
        except Exception as e:
            raise ValueError(f"Failed to validate Gemini API credentials: {str(e)}")

    analyzed_clips = []
    
    for clip in clips:
        start_frame = int(clip["start"] * fps)
        end_frame = int(clip["end"] * fps)
        clip_len_frames = end_frame - start_frame
        
        # Subsample 5 frames across the clip for local measurements
        sample_indices = np.linspace(start_frame, end_frame - 1, 5, dtype=int)
        
        blurs = []
        colorfulness_scores = []
        hashes = []
        prev_gray_small = None
        motion_shifts = []
        middle_frame_img = None
        
        for s_idx in sample_indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, s_idx)
            ret, frame = cap.read()
            if not ret:
                continue
                
            # Grayscale for blur & motion analysis
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            
            # 1. Blur detection (Laplacian variance)
            blur_val = cv2.Laplacian(gray, cv2.CV_64F).var()
            blurs.append(blur_val)
            
            # 2. Colorfulness detection
            R = frame[:, :, 2].astype(float)
            G = frame[:, :, 1].astype(float)
            B = frame[:, :, 0].astype(float)
            rg = R - G
            yb = 0.5 * (R + G) - B
            c_score = np.sqrt(np.std(rg)**2 + np.std(yb)**2) + 0.3 * np.sqrt(np.mean(rg)**2 + np.mean(yb)**2)
            colorfulness_scores.append(c_score)
            
            # Save middle frame for duplicate detection and Gemini API
            if s_idx == sample_indices[2]:
                middle_frame_img = frame.copy()
                clip_hash = compute_dhash(frame)
                hashes.append(clip_hash)
                
            # 3. Stability check via phase correlation on downsampled grayscale frames
            gray_small = cv2.resize(gray, (160, 90))
            if prev_gray_small is not None:
                # Calculate movement shift
                shift, response = cv2.phaseCorrelate(
                    prev_gray_small.astype(np.float32), 
                    gray_small.astype(np.float32)
                )
                dx, dy = shift
                motion_shifts.append(np.sqrt(dx**2 + dy**2))
            prev_gray_small = gray_small

        # Calculate mean scores
        avg_blur = np.mean(blurs) if blurs else 0.0
        avg_color = np.mean(colorfulness_scores) if colorfulness_scores else 0.0
        
        # Stability index (lower standard dev of motion shift means more stable camera)
        # If there's no motion tracking data, stability is perfect (1.0)
        stability_score = 1.0
        if len(motion_shifts) > 0:
            std_motion = np.std(motion_shifts)
            # Normalize std deviation of motion (shakiness) to a stability index (0.0 to 1.0)
            # Typically std_motion > 4 indicates extreme shakiness
            stability_score = max(0.0, 1.0 - (std_motion / 4.0))

        # Normalize metrics to 0.0 - 1.0 range
        sharpness_norm = min(1.0, avg_blur / 150.0)      # 150+ variance is very sharp
        colorfulness_norm = min(1.0, avg_color / 80.0)   # 80+ color metric is highly vibrant
        
        # Store local analysis results
        clip["sharpness"] = float(sharpness_norm)
        clip["stability"] = float(stability_score)
        clip["colorfulness"] = float(colorfulness_norm)
        clip["hash"] = hashes[0].tolist() if hashes else None
        
        # Initialize default AI/semantic scores
        clip["description"] = "Visual Clip"
        clip["cinematic_score"] = 0.5
        clip["story_score"] = 0.5
        clip["is_gemini_analyzed"] = False

        # Run Gemini AI Multimodal Analysis if key is available
        if use_gemini and middle_frame_img is not None:
            try:
                # Encode middle frame as JPEG bytes
                success, encoded_img = cv2.imencode('.jpg', middle_frame_img)
                if success:
                    img_data = encoded_img.tobytes()
                    
                    prompt = (
                        "Analyze this representative frame from a video clip. Evaluate its cinematic value and storytelling interest.\n\n"
                        "Editorial intent:\n"
                        "Pick moments that maximize artistic impact and story value:\n"
                        "- strong composition, subject isolation, symmetry, or striking framing\n"
                        "- expressive motion, emotional gestures, meaningful actions\n"
                        "- scene changes that improve pacing/contrast\n"
                        "- moments that feel cinematic, iconic, or emotionally resonant\n\n"
                        "Scoring guidance:\n"
                        "- priority/aesthetic score = editorial importance for final cut selection\n"
                        "  - 0.90-1.00: hero moments, essential highlights\n"
                        "  - 0.75-0.89: strong moments, likely include\n"
                        "  - 0.55-0.74: useful support moments\n"
                        "  - 0.30-0.54: optional filler/bridge moments\n\n"
                        "Return ONLY a valid JSON object matching this schema, without any markdown formatting, backticks, or surrounding text:\n"
                        '{"description": "A concise 1-sentence description of what the clip depicts", '
                        '"cinematic_score": <float between 0.0 and 1.0 rating lighting, composition, and aesthetic appeal>, '
                        '"story_score": <float between 0.0 and 1.0 rating narrative interest or storytelling value>}'
                    )
                    
                    # Request JSON from Gemini REST
                    res_text = generate_content_image_rest(working_model_name, img_data, 'image/jpeg', prompt, gemini_api_key)
                    
                    # Parse JSON response robustly
                    gemini_data = parse_json_robust(res_text)
                    clip["description"] = gemini_data.get("description", "Visual Clip")
                    clip["cinematic_score"] = float(gemini_data.get("cinematic_score", 0.5))
                    clip["story_score"] = float(gemini_data.get("story_score", 0.5))
                    clip["is_gemini_analyzed"] = True
                    print(f"Clip {clip['id']}: AI Description: '{clip['description']}' | Cinematic: {clip['cinematic_score']:.2f} | Story: {clip['story_score']:.2f}")
                    
                    # Prevent hitting Gemini API rate limits (respecting custom delay setting)
                    time.sleep(delay)
            except Exception as e:
                err_str = str(e)
                # Crop key details of the error message for description
                reason_msg = f"Gemini analysis skipped: {err_str}"
                if len(reason_msg) > 100:
                    reason_msg = reason_msg[:97] + "..."
                clip["description"] = reason_msg
                print(f"Warning: Gemini API call failed for clip {clip['id']}: {err_str}. Using local metrics only.")

        analyzed_clips.append(clip)

    cap.release()

    # Step 3: Repeat/Duplicate Detection and Scoring
    print("Step 3: Finding and penalizing duplicate/repeated clips...")
    repeat_penalties = [0.0] * len(analyzed_clips)
    
    for i in range(len(analyzed_clips)):
        hash1 = analyzed_clips[i]["hash"]
        if hash1 is None:
            continue
        hash1 = np.array(hash1)
        
        for j in range(i + 1, len(analyzed_clips)):
            hash2 = analyzed_clips[j]["hash"]
            if hash2 is None:
                continue
            hash2 = np.array(hash2)
            
            # Compute Hamming distance
            dist = hamming_distance(hash1, hash2)
            # Distance < 10 (out of 64) is considered highly similar/repeated
            if dist < 10:
                print(f"Detected duplicate clips: Clip {j} matches Clip {i} (Hamming Distance: {dist})")
                # Apply a severe penalty to the later clip
                repeat_penalties[j] = 0.8

    # Step 4: Calculate final composite scores
    print("Step 4: Calculating final composite scores...")
    for idx, clip in enumerate(analyzed_clips):
        # Calculate a base local score
        # Sharpness is critical, stability is crucial to avoid headaches, colorfulness is positive
        local_score = 0.4 * clip["sharpness"] + 0.4 * clip["stability"] + 0.2 * clip["colorfulness"]
        
        # Calculate base AI/semantic score
        ai_score = 0.5 * clip["cinematic_score"] + 0.5 * clip["story_score"]
        
        # Composite score
        if clip["is_gemini_analyzed"]:
            # Blend local checks with Gemini narrative insights
            composite = 0.4 * local_score + 0.6 * ai_score
        else:
            composite = local_score
            
        # Deduct repeat penalty
        composite = max(0.0, composite - repeat_penalties[idx])
        clip["score"] = float(round(composite, 3))
        
        # Remove hash from JSON output to save space
        if "hash" in clip:
            del clip["hash"]

    # Sort clips by score descending
    analyzed_clips.sort(key=lambda x: x["score"], reverse=True)
    
    # Save reports
    report_path = os.path.join(os.path.dirname(video_path), "analysis_report.json")
    with open(report_path, "w") as f:
        json.dump(analyzed_clips, f, indent=4)
        
    print(f"Analysis completed successfully. Scored JSON saved to: {report_path}")
    return analyzed_clips

def detect_video_scene_cuts(video_path: str, min_clip_dur: float = 3.0) -> list:
    """
    Detects scene cuts in a video file and returns a list of raw clips.
    """
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Video file not found: {video_path}")
        
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise ValueError(f"Failed to open video file: {video_path}")
        
    fps = cap.get(cv2.CAP_PROP_FPS)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    duration = total_frames / fps
    cap.release()
    
    cap = cv2.VideoCapture(video_path)
    prev_hist = None
    frame_diffs = []
    frame_idx = 0
    step = max(1, int(fps / 10))
    
    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break
        if frame_idx % step == 0:
            small_frame = cv2.resize(frame, (320, 180))
            hsv = cv2.cvtColor(small_frame, cv2.COLOR_BGR2HSV)
            hist = cv2.calcHist([hsv], [0, 1], None, [8, 8], [0, 180, 0, 256])
            cv2.normalize(hist, hist)
            hist = hist.flatten()
            if prev_hist is not None:
                score = cv2.compareHist(prev_hist, hist, cv2.HISTCMP_CORREL)
                diff = 1.0 - score
                frame_diffs.append((frame_idx, diff))
            prev_hist = hist
        frame_idx += 1
    cap.release()
    
    scene_cuts = [0.0]
    if len(frame_diffs) > 0:
        diff_vals = [d for _, d in frame_diffs]
        mean_diff = np.mean(diff_vals)
        std_diff = np.std(diff_vals)
        threshold = max(0.25, mean_diff + 2.5 * std_diff)
        
        for i, (f_idx, diff) in enumerate(frame_diffs):
            is_peak = True
            if i > 0 and diff < frame_diffs[i-1][1]:
                is_peak = False
            if i < len(frame_diffs) - 1 and diff < frame_diffs[i+1][1]:
                is_peak = False
            if diff > threshold and is_peak:
                cut_time = f_idx / fps
                if cut_time - scene_cuts[-1] >= min_clip_dur:
                    scene_cuts.append(cut_time)
                    
    if duration - scene_cuts[-1] >= min_clip_dur:
        scene_cuts.append(duration)
    else:
        scene_cuts[-1] = duration
        
    raw_clips = []
    for idx in range(len(scene_cuts) - 1):
        raw_clips.append({
            "id": f"m{idx+1:03d}",
            "start": float(scene_cuts[idx]),
            "end": float(scene_cuts[idx+1]),
            "duration": float(scene_cuts[idx+1] - scene_cuts[idx])
        })
    return raw_clips

def generate_moments_json_file(video_path: str, output_json_path: str, gemini_key: str, progress_callback=None, delay: float = 5.0, model_name: str = "auto", raw_clips: list = None, min_clip_dur: float = 3.0, detect_peak_highlights: bool = True) -> dict:
    """
    Slices a video into a series of short clips and analyzes them using Gemini 1.5/2.5/3.5 Flash
    to construct a moments JSON database file.
    """
    import subprocess
    import shutil
    
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Video file not found: {video_path}")
        
    if progress_callback:
        if raw_clips:
            progress_callback(15, "Using pre-selected splits. Querying Gemini model registry...", {
                "detect_cuts": "completed"
            })
        else:
            progress_callback(10, "Detecting scene cuts...", {"detect_cuts": "active"})
        
    if not raw_clips:
        print("Bypassing manual splits: running local HSV cut detection...")
        raw_clips = detect_video_scene_cuts(video_path, min_clip_dur=min_clip_dur)
    else:
        print(f"Using {len(raw_clips)} pre-selected sub-clips for Gemini analysis.")
        
    print(f"Preparing {len(raw_clips)} clip intervals for Gemini analysis.")
    
    if not raw_clips:
        raise ValueError("No clip intervals selected or generated from the video.")
        
    moments = []
    total_clips = len(raw_clips)

    if model_name in ["local_only", "local"]:
        print("Local-Only mode selected for moments generation. Bypassing Gemini API and creating offline report.")
        if progress_callback:
            progress_callback(50, "Generating local moments report offline...", {
                "detect_cuts": "completed",
                "slice_video": "completed",
                "gemini_upload": "completed",
                "gemini_describe": "completed"
            })
            
        for i, clip in enumerate(raw_clips):
            m_obj = {
                "id": clip.get("id", f"m{i:03d}"),
                "start_s": float(clip.get("start", 0.0)),
                "end_s": float(clip.get("end", 0.0)),
                "priority": 0.6,
                "reason": "Local offline clip (Gemini API bypassed)",
                "confidence": 1.0,
                "key_moment": float((clip.get("start", 0.0) + clip.get("end", 0.0)) / 2.0) if detect_peak_highlights else None
            }
            moments.append(m_obj)
            
        moments_data = {
            "title": "Local Moments Report",
            "moments": moments
        }
        with open(output_json_path, "w", encoding="utf-8") as f:
            json.dump(moments_data, f, indent=4)
            
        if progress_callback:
            progress_callback(100, "Local offline moments extraction completed!", {
                "detect_cuts": "completed",
                "slice_video": "completed",
                "gemini_upload": "completed",
                "gemini_describe": "completed"
            })
        return output_json_path
        
    # Configure Gemini API model via REST
    working_model_name = "gemini-1.5-flash" if model_name == "auto" else model_name
    if model_name == "auto":
        working_model_name = detect_best_model(gemini_key)
    
    temp_dir = os.path.join(os.path.dirname(video_path), "temp_clips")
    os.makedirs(temp_dir, exist_ok=True)
    
    if progress_callback:
        progress_callback(30, f"Slicing and uploading {total_clips} video segments...", {"slice_video": "active"})
        
    for i, clip in enumerate(raw_clips):
        # Quick check for cancellation before starting slice/upload
        if progress_callback:
            try:
                # Trigger checking of the cancelled flag in progress_cb
                progress_callback(
                    int(30 + (i / total_clips) * 60), 
                    f"Processing segment {i+1}/{total_clips} (#{clip['id']})...",
                    {"gemini_upload": "active", "gemini_describe": "pending"}
                )
            except ValueError as val_err:
                if str(val_err) == "Task cancelled by user.":
                    print("Moments generation aborted: cancellation requested by user.")
                    raise val_err
                raise
                
        start = clip["start"]
        dur = clip["duration"]
        clip_id = clip["id"]
        
        # Slice video segment using FFmpeg (downscale to 320x180 for fast processing and upload)
        clip_path = os.path.join(temp_dir, f"{clip_id}.mp4")
        slice_cmd = [
            "ffmpeg", "-y",
            "-ss", f"{start:.3f}",
            "-t", f"{dur:.3f}",
            "-i", video_path,
            "-vf", "scale=320:180",
            "-c:v", "libx264",
            "-preset", "superfast",
            "-crf", "30",
            "-c:a", "aac",
            "-b:a", "64k",
            clip_path
        ]
        
        print(f"Slicing segment {clip_id} ({start:.1f}s - {start+dur:.1f}s)...")
        subprocess.run(slice_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        
        if not os.path.exists(clip_path) or os.path.getsize(clip_path) == 0:
            print(f"Warning: Sliced clip {clip_id} is empty or failed to generate. Skipping.")
            continue
            
        # Upload clip to Gemini File API
        print(f"Uploading segment {clip_id} to Gemini API...")
        if progress_callback:
            progress_callback(
                int(30 + (i / total_clips) * 60), 
                f"Processing segment {i+1}/{total_clips} (#{clip_id})...",
                {"gemini_upload": "active", "gemini_describe": "pending"}
            )
            
        try:
            file_meta = upload_file_rest(clip_path, gemini_key)
            file_name = file_meta["name"]
            file_uri = file_meta["uri"]
            
            # Wait for file processing state
            while True:
                status_data = get_file_rest(file_name, gemini_key)
                state = status_data.get("state", "ACTIVE")
                if state == "ACTIVE":
                    break
                elif state == "FAILED":
                    raise ValueError("Gemini file state processing failed.")
                time.sleep(1)
                
            if progress_callback:
                progress_callback(
                    int(30 + ((i + 0.5) / total_clips) * 60), 
                    f"Analyzing segment {i+1}/{total_clips} (#{clip_id}) with Gemini Flash...",
                    {"gemini_upload": "completed", "gemini_describe": "active"}
                )
                
            if detect_peak_highlights:
                prompt = (
                    "Analyze this video clip segment. Evaluate its cinematic value and narrative interest.\n\n"
                    "Editorial intent:\n"
                    "Pick moments that maximize artistic impact and story value:\n"
                    "- strong composition, subject isolation, symmetry, or striking framing\n"
                    "- expressive motion, emotional gestures, meaningful actions\n"
                    "- scene changes that improve pacing/contrast\n"
                    "- moments that feel cinematic, iconic, or emotionally resonant\n\n"
                    "Scoring guidance:\n"
                    "- priority = editorial importance for final cut selection\n"
                    "  - 0.90-1.00: hero moments, essential highlights\n"
                    "  - 0.75-0.89: strong moments, likely include\n"
                    "  - 0.55-0.74: useful support moments\n"
                    "  - 0.30-0.54: optional filler/bridge moments\n"
                    "- confidence = certainty in detection/classification quality\n"
                    "  - do not set all values high; use realistic spread\n\n"
                    "Highlight identification:\n"
                    "- Identify the single best peak action/highlight timestamp in seconds relative to the start of this clip.\n"
                    "  (Set best_moment_offset_s to a float timestamp in seconds, e.g. 1.25, or null if no single peak moment).\n\n"
                    "Return ONLY a valid JSON object matching this schema, without any markdown formatting, backticks, or surrounding text:\n"
                    '{"description": "A concise description of the clip\'s visual content.", '
                    '"priority": <float between 0.0 and 1.0 rating narrative interest/visual appeal>, '
                    '"confidence": <float between 0.0 and 1.0 representing your confidence>, '
                    '"labels": ["label1", "label2"], '
                    '"best_moment_offset_s": <float seconds relative to clip start, or null>}'
                )
            else:
                prompt = (
                    "Analyze this video clip segment. Evaluate its cinematic value and narrative interest.\n\n"
                    "Editorial intent:\n"
                    "Pick moments that maximize artistic impact and story value:\n"
                    "- strong composition, subject isolation, symmetry, or striking framing\n"
                    "- expressive motion, emotional gestures, meaningful actions\n"
                    "- scene changes that improve pacing/contrast\n"
                    "- moments that feel cinematic, iconic, or emotionally resonant\n\n"
                    "Scoring guidance:\n"
                    "- priority = editorial importance for final cut selection\n"
                    "  - 0.90-1.00: hero moments, essential highlights\n"
                    "  - 0.75-0.89: strong moments, likely include\n"
                    "  - 0.55-0.74: useful support moments\n"
                    "  - 0.30-0.54: optional filler/bridge moments\n"
                    "- confidence = certainty in detection/classification quality\n"
                    "  - do not set all values high; use realistic spread\n\n"
                    "Return ONLY a valid JSON object matching this schema, without any markdown formatting, backticks, or surrounding text:\n"
                    '{"description": "A concise description of the clip\'s visual content.", '
                    '"priority": <float between 0.0 and 1.0 rating narrative interest/visual appeal>, '
                    '"confidence": <float between 0.0 and 1.0 representing your confidence>, '
                    '"labels": ["label1", "label2"]}'
                )
            
            res_text = generate_content_rest(working_model_name, file_uri, 'video/mp4', prompt, gemini_key)
            
            # Parse JSON response robustly
            gemini_data = parse_json_robust(res_text)
            
            moment_item = {
                "id": clip_id,
                "start_s": start,
                "end_s": start + dur,
                "priority": float(gemini_data.get("priority", 0.5)),
                "confidence": float(gemini_data.get("confidence", 0.9)),
                "labels": list(gemini_data.get("labels", ["action"])),
                "reason": gemini_data.get("description", "AI Segment Analysis")
            }
            
            if detect_peak_highlights and gemini_data.get("best_moment_offset_s") is not None:
                try:
                    offset = float(gemini_data.get("best_moment_offset_s"))
                    if 0.0 <= offset <= dur:
                        moment_item["key_moment"] = round(start + offset, 3)
                except (ValueError, TypeError):
                    pass
                    
            moments.append(moment_item)
            
            print(f"Successfully processed clip {clip_id}: {gemini_data.get('description')}")
            
            # Delete file from Gemini
            delete_file_rest(file_name, gemini_key)
        except Exception as e:
            err_str = str(e)
            print(f"Warning: Failed to process clip {clip_id} on Gemini API: {err_str}")
            
            # Send API failure warning details back to the client progress UI
            if progress_callback:
                try:
                    progress_callback(
                        int(30 + (i / total_clips) * 60), 
                        f"Warning: Gemini API error on #{clip_id} (falling back locally)",
                        {"gemini_upload": "completed", "gemini_describe": "pending"},
                        warning=f"Clip #{clip_id} failed: {err_str}"
                    )
                except TypeError:
                    progress_callback(
                        int(30 + (i / total_clips) * 60), 
                        f"Warning: Gemini API error on #{clip_id}",
                        {"gemini_upload": "completed", "gemini_describe": "pending"}
                    )
            
            # FALLBACK IN CASE OF API ERROR: still append the clip so the timeline doesn't break!
            reason_msg = f"Gemini analysis skipped: {err_str}"
            if len(reason_msg) > 100:
                reason_msg = reason_msg[:97] + "..."
            moments.append({
                "id": clip_id,
                "start_s": start,
                "end_s": start + dur,
                "priority": 0.5,
                "confidence": 0.5,
                "labels": ["scene"],
                "reason": reason_msg
            })
            
        # Clean up temporary clip file
        try:
            os.remove(clip_path)
        except Exception:
            pass
            
        # Sleep to comply with API RPM limit (respecting custom delay setting)
        time.sleep(delay)
        
    # Clean up temp clips directory
    try:
        shutil.rmtree(temp_dir)
    except Exception:
        pass
        
    # Construct final moments JSON
    moments_json = {
        "version": "1.0",
        "metadata": {
            "source_video": os.path.basename(video_path),
            "source_audio": "music.mp3",
            "created_at_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "ai_model": model_name,
            "timebase": "seconds",
            "notes": "Generated automatically via ClipEdit 2.0 Gemini Scene Analysis pipeline."
        },
        "moments": moments,
        "constraints": {
            "target_duration_mode": "track",
            "beat_sync": "balanced",
            "duration_tolerance_s": 1.0,
            "min_clip_duration_s": 0.5,
            "max_clip_duration_s": 8.0
        }
    }
    
    with open(output_json_path, "w") as f:
        json.dump(moments_json, f, indent=4)
        
    if progress_callback:
        progress_callback(100, "AI moments extraction completed!", {
            "detect_cuts": "completed",
            "slice_video": "completed",
            "gemini_upload": "completed",
            "gemini_describe": "completed"
        })
        
    return moments_json

if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:
        # Load API key from env if available
        api_key = os.environ.get("GEMINI_API_KEY")
        analyze_video_clips(sys.argv[1], gemini_api_key=api_key)
