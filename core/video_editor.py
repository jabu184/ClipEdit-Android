import os
import subprocess
import json
import numpy as np
import cv2
import shutil
import sys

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

def assemble_highlights(
    video_path: str,
    audio_path: str,
    beats: list,
    clips_report_path: str,
    strategy: str = "full",
    premium_threshold: float = 0.7,
    fade_duration: float = 2.0,
    fade_in_duration: float = 0.0,
    output_path: str = None,
    progress_callback = None,
    manual_exclusions: list = None,
    manual_inclusions: list = None,
    clip_order: list = None,
    key_moments: dict = None,
    clip_edits: dict = None,
    sound_blend: float = 0.5
) -> dict:
    """
    Assembles selected video clips to line up cuts with audio beats using complex FFmpeg filtergraph.
    """
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Source video file not found: {video_path}")
    if not os.path.exists(audio_path):
        raise FileNotFoundError(f"Source audio file not found: {audio_path}")
    if not os.path.exists(clips_report_path):
        raise FileNotFoundError(f"Clips report file not found: {clips_report_path}")
        
    ffprobe_bin = get_ffprobe_executable()
    video_dur = float("inf")
    try:
        probe_cmd = [
            ffprobe_bin, "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", 
            video_path
        ]
        video_dur = float(subprocess.check_output(probe_cmd, stderr=subprocess.DEVNULL).decode("utf-8").strip())
    except Exception as e:
        print(f"Warning: Failed to probe video duration: {e}. Defaulting to infinity.")
        video_dur = float("inf")
        
    width = None
    height = None
    video_bitrate = None
    
    # Primary: Try FFprobe binary via get_ffprobe_executable()
    try:
        probe_res_cmd = [
            ffprobe_bin, "-v", "error",
            "-show_entries", "stream=codec_type,width,height,bit_rate",
            "-show_entries", "format=bit_rate",
            "-of", "json",
            video_path
        ]
        res_bytes = subprocess.check_output(probe_res_cmd, stderr=subprocess.DEVNULL)
        res_info = json.loads(res_bytes.decode("utf-8"))
        for st in res_info.get("streams", []):
            if st.get("codec_type") == "video":
                if st.get("width") and st.get("height"):
                    width = int(st["width"])
                    height = int(st["height"])
                if st.get("bit_rate"):
                    try:
                        video_bitrate = int(st["bit_rate"])
                    except ValueError:
                        pass
                break
                
        if not video_bitrate:
            fmt_br = res_info.get("format", {}).get("bit_rate")
            if fmt_br:
                try:
                    video_bitrate = int(fmt_br)
                except ValueError:
                    pass
    except Exception as e:
        print(f"ffprobe resolution probe notice: {e}")

    # Secondary: Fall back to OpenCV if ffprobe didn't return width & height
    if not width or not height:
        try:
            cap = cv2.VideoCapture(video_path)
            if cap.isOpened():
                w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
                h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
                if w > 0 and h > 0:
                    width = w
                    height = h
                fps_val = cap.get(cv2.CAP_PROP_FPS)
                frame_count = cap.get(cv2.CAP_PROP_FRAME_COUNT)
                if fps_val > 0 and frame_count > 0:
                    dur = frame_count / fps_val
                    if dur > 0 and os.path.exists(video_path):
                        file_size_bytes = os.path.getsize(video_path)
                        calc_br = int(((file_size_bytes * 8) / dur) - 192000)
                        if calc_br > 1000000:
                            video_bitrate = calc_br
                cap.release()
        except Exception as cv_err:
            print(f"OpenCV resolution probe notice for {video_path}: {cv_err}")

    width = width or 1920
    height = height or 1080
        
    print(f"Probed source video '{os.path.basename(video_path)}': {width}x{height} at {video_bitrate or 'CRF-18'} bps")
        
    try:
        audio_probe_cmd = [
            "ffprobe", "-v", "error",
            "-select_streams", "a:0",
            "-show_entries", "stream=codec_type",
            "-of", "csv=p=0",
            video_path
        ]
        output = subprocess.check_output(audio_probe_cmd).decode("utf-8").strip()
        has_audio = (output == "audio")
    except Exception:
        has_audio = False
    print(f"Probed source video audio presence: {has_audio}")
        
    with open(clips_report_path, "r") as f:
        all_clips = json.load(f)
        
    if clip_edits:
        clip_edits_str = {str(k): v for k, v in clip_edits.items()}
        for c in all_clips:
            cid = str(c.get("id"))
            if cid in clip_edits_str:
                edits = clip_edits_str[cid]
                if "volume" in edits:
                    c["volume"] = edits["volume"]
                if "custom_speed" in edits:
                    c["custom_speed"] = edits["custom_speed"]
                if "resize" in edits:
                    c["resize"] = edits["resize"]
                if "rotation" in edits:
                    c["rotation"] = edits["rotation"]
        
    if key_moments:
        km_map = {str(k): float(v) for k, v in key_moments.items()}
        for c in all_clips:
            cid = str(c.get("id"))
            if cid in km_map:
                c["key_moment"] = km_map[cid]
        
    # Filter and clamp clips to the actual video duration
    valid_clips = []
    for c in all_clips:
        if c["start"] < video_dur:
            if c["end"] > video_dur:
                c["end"] = video_dur
                c["duration"] = c["end"] - c["start"]
            valid_clips.append(c)
    all_clips = valid_clips
        
    if not all_clips:
        raise ValueError("No clips found in the analysis report that fit within the video duration.")
        
    # Apply manual exclusions and inclusions overrides (convert to string sets for type-safe comparisons)
    if manual_exclusions:
        exclusions_str = {str(x) for x in manual_exclusions}
        all_clips = [c for c in all_clips if str(c.get("id")) not in exclusions_str]
        
    if manual_inclusions:
        inclusions_str = {str(x) for x in manual_inclusions}
        for c in all_clips:
            if str(c.get("id")) in inclusions_str:
                # Give forced inclusion clips a massive score to ensure they are selected first
                c["score"] = 999.0
                
    # Filter out duplicate clips and extremely low-quality clips (score < 0.15).
    # Since visual duplicates receive a 0.8 penalty in video_analyzer.py, their score drops below 0.15.
    # Filtering them out prevents visual repetitions and triggers the early cut-short branch when clips run out.
    filtered_clips = [c for c in all_clips if c.get("score", 0.0) >= 0.15]
    if filtered_clips:
        all_clips = filtered_clips
        
    # Ensure beats are sorted and have at least 2 entries
    beats = sorted([float(b) for b in beats])
    if len(beats) < 2:
        raise ValueError("At least two beat positions are required to make cuts.")
        
    # Calculate beat slots
    slots = []
    for i in range(len(beats) - 1):
        slots.append({
            "start": beats[i],
            "end": beats[i+1],
            "duration": beats[i+1] - beats[i]
        })
        
    print(f"Total beat slots available: {len(slots)}")
    
    # Select clips for each slot based on the strategy, maintaining chronological order
    selected_clips = []
    
    if strategy == "premium":
        # Filter premium clips
        premium_candidates = [c for c in all_clips if c.get("score", 0.0) >= premium_threshold]
        # If no clips meet the threshold, fall back to top 30% of clips
        if not premium_candidates:
            print(f"No clips met the premium threshold ({premium_threshold}). Falling back to top-scoring clips.")
            all_clips.sort(key=lambda x: x.get("score", 0.0), reverse=True)
            cutoff = max(1, int(len(all_clips) * 0.3))
            premium_candidates = all_clips[:cutoff]
            
        print(f"Number of premium candidate clips: {len(premium_candidates)}")
        
        # Select the top premium candidates (highest scores first)
        premium_candidates.sort(key=lambda x: x.get("score", 0.0), reverse=True)
        num_to_select = min(len(slots), len(premium_candidates))
        chosen_candidates = premium_candidates[:num_to_select]
        
        # Sort chosen candidates by original start time (default) or custom clip_order
        if clip_order:
            order_map = {str(cid): index for index, cid in enumerate(clip_order)}
            chosen_candidates.sort(key=lambda x: order_map.get(str(x.get("id")), 999))
        else:
            chosen_candidates.sort(key=lambda x: x["start"])
        
        # Assign sequentially to slots
        for idx in range(num_to_select):
            selected_clips.append({
                "slot": slots[idx],
                "clip": chosen_candidates[idx]
            })
    else:
        if len(slots) <= len(all_clips):
            all_clips.sort(key=lambda x: x.get("score", 0.0), reverse=True)
            chosen_candidates = all_clips[:len(slots)]
            
            if clip_order:
                order_map = {str(cid): index for index, cid in enumerate(clip_order)}
                chosen_candidates.sort(key=lambda x: order_map.get(str(x.get("id")), 999))
            else:
                chosen_candidates.sort(key=lambda x: x["start"])
            
            for idx, slot in enumerate(slots):
                selected_clips.append({
                    "slot": slot,
                    "clip": chosen_candidates[idx]
                })
        else:
            if clip_order:
                order_map = {str(cid): index for index, cid in enumerate(clip_order)}
                chosen_candidates = sorted(all_clips, key=lambda x: order_map.get(str(x.get("id")), 999))
            else:
                chosen_candidates = sorted(all_clips, key=lambda x: x["start"])
            
            for idx in range(len(chosen_candidates)):
                selected_clips.append({
                    "slot": slots[idx],
                    "clip": chosen_candidates[idx]
                })
            
    if not selected_clips:
        raise ValueError("Could not select any clips to edit.")

    # Calculate actual video duration (each slot output duration is locked to slot_dur!)
    actual_video_duration = sum(item["slot"]["duration"] for item in selected_clips)

    actual_fade_duration = min(fade_duration, actual_video_duration / 2.0)
    fade_start = max(0.0, actual_video_duration - actual_fade_duration)
    
    # Build the FFmpeg complex filtergraph
    filter_chains = []
    concat_inputs_v = []
    concat_inputs_a = []
    
    def get_atempo_filter(speed):
        chains = []
        temp = speed
        while temp > 2.0:
            chains.append("atempo=2.0")
            temp /= 2.0
        while temp < 0.5:
            chains.append("atempo=0.5")
            temp /= 0.5
        if temp != 1.0:
            chains.append(f"atempo={temp:.4f}")
        return ",".join(chains) if chains else "anull"

    current_time = 0.0
    for idx, item in enumerate(selected_clips):
        slot_dur = item["slot"]["duration"]
        clip = item["clip"]
        clip_dur = clip["duration"]
        
        custom_speed = clip.get("custom_speed", None)
        if custom_speed is not None:
            speed_factor = float(custom_speed)
        else:
            speed_factor = 1.0
            
        speed_factor = max(0.1, min(10.0, speed_factor))
        source_trim_dur = slot_dur * speed_factor
        
        if clip.get("key_moment") is not None:
            km = clip["key_moment"]
            trim_start = km - (source_trim_dur / 2.0)
            trim_end = km + (source_trim_dur / 2.0)
            
            clip_start = clip["start"]
            clip_end = clip["end"]
            if trim_start < clip_start:
                trim_start = clip_start
                trim_end = clip_start + source_trim_dur
            if trim_end > clip_end:
                trim_end = clip_end
                trim_start = max(clip_start, clip_end - source_trim_dur)
        else:
            trim_start = clip["start"]
            trim_end = clip["start"] + source_trim_dur
            
        if trim_end > video_dur:
            diff = trim_end - video_dur
            trim_end = video_dur
            trim_start = max(0.0, trim_start - diff)
        if trim_start < 0.0:
            trim_start = 0.0
            
        out_label = f"[v_out_{idx}]"
        a_out_label = f"[a_out_{idx}]"
        concat_inputs_v.append(out_label)
        concat_inputs_a.append(a_out_label)
        
        resize_pct = clip.get("resize", 100)
        if resize_pct is None:
            resize_pct = 100
        factor = float(resize_pct) / 100.0
        
        scale_w = int(width * factor)
        scale_h = int(height * factor)
        
        rotation = int(clip.get("rotation", 0))
        rot_filter = ""
        if rotation == 90:
            rot_filter = "transpose=1,"
        elif rotation == 180:
            rot_filter = "hflip,vflip,"
        elif rotation == 270:
            rot_filter = "transpose=2,"
            
        slow_mo_filter = ""
        if speed_factor < 0.99:
            slow_mo_filter = "minterpolate=fps=60:mi_mode=blend,"

        chain = (
            f"[0:v]trim=start={trim_start:.3f}:end={trim_end:.3f},"
            f"setpts=(PTS-STARTPTS)/{speed_factor:.4f},"
            f"{slow_mo_filter}"
            f"{rot_filter}"
            f"scale={scale_w}:{scale_h}:force_original_aspect_ratio=decrease,"
            f"crop=w='min(iw,{width})':h='min(ih,{height})',"
            f"pad=w={width}:h={height}:x='(ow-iw)/2':y='(oh-ih)/2',setsar=1{out_label}"
        )
        filter_chains.append(chain)
        
        vol_pct = clip.get("volume", 100)
        if vol_pct is None:
            vol_pct = 100
        vol = float(vol_pct) / 100.0
        
        master_music_vol = sound_blend
        master_video_vol = 1.0 - sound_blend
        vol_clip_effective = vol * master_video_vol
        
        actual_seg_dur = slot_dur
        clip_fade_dur = min(0.35, actual_seg_dur / 3.0)
        out_st = max(0.0, actual_seg_dur - clip_fade_dur)
        
        if has_audio and vol_clip_effective > 0.001:
            atempo_filter = get_atempo_filter(speed_factor)
            if atempo_filter:
                atempo_filter = f"{atempo_filter},"
            audio_chain = (
                f"[0:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"atrim=start={trim_start:.3f}:end={trim_end:.3f},"
                f"asetpts=PTS-STARTPTS,"
                f"{atempo_filter}"
                f"volume={vol_clip_effective:.3f},"
                f"afade=t=in:st=0:d={clip_fade_dur:.3f}:curve=exp,"
                f"afade=t=out:st={out_st:.3f}:d={clip_fade_dur:.3f}:curve=exp[a_out_temp_{idx}];"
                f"[a_out_temp_{idx}]atrim=end={actual_seg_dur:.3f},asetpts=PTS-STARTPTS{a_out_label}"
            )
        else:
            audio_chain = (
                f"anullsrc=r=44100:cl=stereo,atrim=end={actual_seg_dur:.3f},"
                f"asetpts=PTS-STARTPTS{a_out_label}"
            )
        filter_chains.append(audio_chain)
        
        # Complementary Background Music segment with clean level ducking
        if master_music_vol <= 0.001:
            bg_audio_chain = (
                f"anullsrc=r=44100:cl=stereo,atrim=end={actual_seg_dur:.3f},"
                f"asetpts=PTS-STARTPTS[a_bg_seg_{idx}]"
            )
        else:
            v_music = master_music_vol * max(0.0, 1.0 - vol_clip_effective)
            bg_seg_start = current_time
            bg_seg_end = current_time + actual_seg_dur
            bg_audio_chain = (
                f"[1:a]aformat=sample_rates=44100:channel_layouts=stereo,"
                f"atrim=start={bg_seg_start:.3f}:end={bg_seg_end:.3f},asetpts=PTS-STARTPTS,"
                f"volume={v_music:.3f}[a_bg_seg_{idx}]"
            )
        filter_chains.append(bg_audio_chain)
        
        current_time += actual_seg_dur

    num_segments = len(selected_clips)
    interleaved_inputs = []
    bg_inputs = []
    for idx in range(num_segments):
        interleaved_inputs.append(f"[v_out_{idx}]")
        interleaved_inputs.append(f"[a_out_{idx}]")
        bg_inputs.append(f"[a_bg_seg_{idx}]")
        
    concat_chain = "".join(interleaved_inputs) + f"concat=n={num_segments}:v=1:a=1[v_concat][a_concat]"
    filter_chains.append(concat_chain)
    
    bg_concat_chain = "".join(bg_inputs) + f"concat=n={num_segments}:v=0:a=1[a_bg_concat]"
    filter_chains.append(bg_concat_chain)
    
    actual_fade_duration = min(fade_duration, actual_video_duration / 2.0)
    fade_start = max(0.0, actual_video_duration - actual_fade_duration)
    
    video_fade_chain = (
        f"[v_concat]tpad=stop_mode=add:stop_duration={actual_fade_duration + 1.0:.3f}:color=black,"
        f"trim=end={actual_video_duration:.3f},setpts=PTS-STARTPTS,"
        f"fade=t=in:st=0:d={fade_in_duration:.3f},"
        f"fade=t=out:st={fade_start:.3f}:d={actual_fade_duration:.3f}[v_final]"
    )
    filter_chains.append(video_fade_chain)
    
    audio_bg_chain = (
        f"[a_bg_concat]afade=t=in:st=0:d={fade_in_duration:.3f},"
        f"afade=t=out:st={fade_start:.3f}:d={actual_fade_duration:.3f}[a_bg_faded]"
    )
    filter_chains.append(audio_bg_chain)
    
    audio_clips_fade_chain = (
        f"[a_concat]afade=t=in:st=0:d={fade_in_duration:.3f},"
        f"afade=t=out:st={fade_start:.3f}:d={actual_fade_duration:.3f}[a_clips_faded]"
    )
    filter_chains.append(audio_clips_fade_chain)
    
    if master_music_vol <= 0.001:
        audio_mix_chain = "[a_clips_faded]anull[a_final]"
    elif master_video_vol <= 0.001:
        audio_mix_chain = "[a_bg_faded]anull[a_final]"
    else:
        audio_mix_chain = (
            f"[a_bg_faded][a_clips_faded]amix=inputs=2:duration=first:normalize=0[a_final]"
        )
    filter_chains.append(audio_mix_chain)
    
    filter_complex = "; ".join(filter_chains)
    
    if not output_path:
        dir_name = os.path.dirname(video_path)
        output_path = os.path.join(dir_name, f"highlights_{strategy}.mp4")
    else:
        dir_name = os.path.dirname(output_path)
        
    print(f"Generating highlights video: {output_path}...")
    
    # Write complex filtergraph to script file to avoid Windows command line length limit ([WinError 206])
    filter_script_path = os.path.join(dir_name, f"filter_script_{strategy}.txt")
    with open(filter_script_path, "w", encoding="utf-8") as fscript:
        fscript.write(filter_complex)
    
    # Run FFmpeg command with real-time progress monitoring via script file
    cmd = [
        "ffmpeg", "-y",
        "-progress", "pipe:1",
        "-i", video_path,
        "-i", audio_path,
        "-filter_complex_script", filter_script_path,
        "-map", "[v_final]",
        "-map", "[a_final]",
        "-c:v", "libx264",
        "-pix_fmt", "yuv420p",
        "-preset", "medium",
    ]
    if video_bitrate:
        cmd += [
            "-b:v", f"{video_bitrate}",
            "-maxrate", f"{int(video_bitrate * 1.5)}",
            "-bufsize", f"{int(video_bitrate * 2.0)}"
        ]
    else:
        cmd += ["-crf", "18"]
        
    cmd += [
        "-c:a", "aac",
        "-b:a", "192k",
        output_path
    ]
    
    print("Compiling highlights reel via FFmpeg...")
    
    # Log FFmpeg standard error output to a local file to avoid deadlocks
    # and provide full log visibility in case of failures.
    session_dir = os.path.dirname(output_path) if output_path else "."
    err_log_path = os.path.join(session_dir, "ffmpeg_compile_error.log")
    
    with open(err_log_path, "w") as err_file:
        process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=err_file,
            text=True,
            bufsize=1
        )
        
        total_us = actual_video_duration * 1_000_000
        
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
                        if progress_callback:
                            progress_callback(pct)
                except Exception as e:
                    print(f"Error parsing progress: {e}")
                    
            if "progress=end" in line:
                break
                
        # Wait for the subprocess to complete
        process.communicate()
        
    if process.returncode != 0:
        # Read the error log content
        err_msg = "Unknown FFmpeg compile error."
        if os.path.exists(err_log_path):
            with open(err_log_path, "r") as f:
                err_msg = f.read()
        raise RuntimeError(f"FFmpeg failed with return code {process.returncode}: {err_msg}")
        
    print("Highlights video generated successfully!")
    
    # Generate timeline information for the frontend
    timeline = []
    current_time = 0.0
    for idx, item in enumerate(selected_clips):
        slot_dur = item["slot"]["duration"]
        clip = item["clip"]
        clip_dur = clip["duration"]
        
        # Calculate actual segment duration matching the capped speed factor
        if clip_dur >= slot_dur:
            speed_factor = 1.0
            actual_seg_dur = slot_dur
        else:
            speed_factor = clip_dur / slot_dur
            speed_factor = max(0.2, min(5.0, speed_factor))
            actual_seg_dur = clip_dur / speed_factor
            
        timeline.append({
            "timeline_start": current_time,
            "timeline_end": current_time + actual_seg_dur,
            "duration": actual_seg_dur,
            "clip_id": clip["id"],
            "clip_start": clip["start"],
            "clip_end": clip["end"],
            "score": clip["score"],
            "description": clip.get("description", "Visual Clip"),
            "sharpness": clip.get("sharpness", 0.5),
            "stability": clip.get("stability", 0.5),
            "colorfulness": clip.get("colorfulness", 0.5),
            "cinematic_score": clip.get("cinematic_score", 0.5),
            "story_score": clip.get("story_score", 0.5),
            "is_gemini_analyzed": clip.get("is_gemini_analyzed", False),
        })
        current_time += actual_seg_dur
        
    return {
        "output_path": output_path,
        "duration": actual_video_duration,
        "fade_duration": actual_fade_duration,
        "timeline": timeline
    }

if __name__ == "__main__":
    # Test runner
    import sys
    if len(sys.argv) > 4:
        # Args: video_path audio_path beats_json clips_json strategy
        v_path = sys.argv[1]
        a_path = sys.argv[2]
        with open(sys.argv[3], "r") as f:
            beats_data = json.load(f)
        strat = sys.argv[5] if len(sys.argv) > 5 else "full"
        res = assemble_highlights(v_path, a_path, beats_data, sys.argv[4], strategy=strat)
        print("Saved output to:", res["output_path"])
