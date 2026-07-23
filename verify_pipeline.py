import os
import subprocess
import json
import shutil

# Import core pipeline components
from core.audio import analyze_audio_beats
from core.video_analyzer import analyze_video_clips
from core.video_editor import assemble_highlights

def create_mock_media():
    """
    Creates mock video and audio files using FFmpeg.
    The video has 3 distinct color sections (red, green, blue) of 5 seconds each,
    resulting in scene transitions at exactly 5.0s and 10.0s.
    The audio is a 15-second sound wave.
    """
    print("\n--- Generating Mock Media Files ---")
    
    # Create temporary individual videos
    cmds = [
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "color=color=red:duration=5:size=640x360:rate=30", "-c:v", "libx264", "red.mp4"],
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "color=color=green:duration=5:size=640x360:rate=30", "-c:v", "libx264", "green.mp4"],
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "color=color=blue:duration=5:size=640x360:rate=30", "-c:v", "libx264", "blue.mp4"],
        # Concatenate them
        ["ffmpeg", "-y", "-i", "red.mp4", "-i", "green.mp4", "-i", "blue.mp4", 
         "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]", "-map", "[v]", 
         "-c:v", "libx264", "mock_video.mp4"],
        # Create a mock 15s MP3 audio track
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=15", "-c:a", "libmp3lame", "mock_audio.mp3"]
    ]
    
    for cmd in cmds:
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if res.returncode != 0:
            raise RuntimeError(f"FFmpeg generation failed: {res.stderr}")
            
    # Clean up intermediate red/green/blue files
    for f in ["red.mp4", "green.mp4", "blue.mp4"]:
        if os.path.exists(f):
            os.remove(f)
            
    print("Mock media generated: 'mock_video.mp4' (15s) and 'mock_audio.mp3' (15s).")

def run_tests():
    print("\n--- Running Pipeline Verification Tests ---")
    
    # 1. Test Audio Beat Tracker
    print("\n1. Testing Audio Beat Tracking...")
    audio_info = analyze_audio_beats("mock_audio.mp3", min_interval=1.0)
    print("Audio beats returned:")
    print(f"  Duration: {audio_info['duration']:.2f}s")
    print(f"  Tempo: {audio_info['tempo']:.2f} BPM")
    print(f"  Beats Count: {len(audio_info['beats'])}")
    print(f"  Beats: {audio_info['beats']}")
    
    assert audio_info["duration"] == 15.0, "Audio duration must be 15s"
    assert len(audio_info["beats"]) >= 2, "Beat tracker should return at least start and end cuts"
    assert all(b >= 0.0 for b in audio_info["beats"]), "All beat times must be non-negative"
    
    # 2. Test Video Scene Cuts & Aesthetic Analysis
    print("\n2. Testing Video Scene Cut Detection and Quality analysis...")
    clips = analyze_video_clips("mock_video.mp4")
    
    # Read the output report to confirm it exists and contains correct format
    report_path = "analysis_report.json"
    assert os.path.exists(report_path), "Visual analysis report JSON was not created"
    
    with open(report_path, "r") as f:
        clips_data = json.load(f)
        
    print(f"Analyzed Clips Count: {len(clips_data)}")
    for clip in clips_data:
        print(f"  Clip {clip['id']}: start={clip['start']:.1f}s, end={clip['end']:.1f}s, score={clip['score']:.2f}, blur={clip['sharpness']:.2f}, color={clip['colorfulness']:.2f}")
        
    # We expect 3 clips (0.0-5.0, 5.0-10.0, 10.0-15.0) or close to it due to red, green, blue color differences
    assert len(clips_data) >= 3, "HSV Scene detection should identify at least the 3 primary color segments"
    
    # Check shape of keys
    keys = ["id", "start", "end", "duration", "sharpness", "stability", "colorfulness", "score"]
    for k in keys:
        assert k in clips_data[0], f"Clip dictionary is missing key: {k}"

    # 3. Test Video Highlights Assembler (Full Match Strategy)
    print("\n3. Testing Highlights Video Compilation (Full Strategy)...")
    res_full = assemble_highlights(
        video_path="mock_video.mp4",
        audio_path="mock_audio.mp3",
        beats=audio_info["beats"],
        clips_report_path=report_path,
        strategy="full",
        fade_duration=2.0,
        output_path="highlights_full.mp4"
    )
    
    assert os.path.exists("highlights_full.mp4"), "Full strategy highlights reel video was not generated"
    print(f"Full Strategy Reel generated: duration = {res_full['duration']:.2f}s")
    
    # 4. Test Video Highlights Assembler (Premium Strategy)
    print("\n4. Testing Highlights Video Compilation (Premium Strategy)...")
    res_prem = assemble_highlights(
        video_path="mock_video.mp4",
        audio_path="mock_audio.mp3",
        beats=audio_info["beats"],
        clips_report_path=report_path,
        strategy="premium",
        fade_duration=2.0,
        output_path="highlights_premium.mp4"
    )
    
    assert os.path.exists("highlights_premium.mp4"), "Premium strategy highlights reel video was not generated"
    print(f"Premium Strategy Reel generated: duration = {res_prem['duration']:.2f}s")
    
    print("\n--- Pipeline Verification SUCCESS! All tests passed. ---")

def cleanup():
    print("\n--- Cleaning up test files ---")
    files_to_remove = [
        "mock_video.mp4", 
        "mock_audio.mp3", 
        "analysis_report.json", 
        "highlights_full.mp4", 
        "highlights_premium.mp4"
    ]
    for f in files_to_remove:
        if os.path.exists(f):
            os.remove(f)
            print(f"Removed: {f}")

if __name__ == "__main__":
    try:
        create_mock_media()
        run_tests()
    except Exception as e:
        print(f"\nTEST RUNNER FAILED: {e}")
        import traceback
        traceback.print_exc()
    finally:
        cleanup()
